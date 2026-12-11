import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getActiveSchool, formatSchoolSubtitle } from "@/lib/school/active";
import { getQualityMetrics } from "@/lib/school-analytics";
import { getSchoolStudents, requireSchoolAccess } from "@/lib/school";
import { getReadableClassScope } from "@/lib/school-permissions";
import { resolveSchoolPeriod } from "@/lib/school/period";
import { SchoolPeriodFilter } from "@/components/school/period-filter";
import { getDict } from "@/lib/i18n/server";
import Link from "next/link";
import { BarChart3, BookMarked } from "lucide-react";
import { NoSchool } from "@/components/school/no-school";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { GradeRecorder } from "@/components/school/grade-recorder";

export const dynamic = "force-dynamic";

/**
 * Успеваемость школы в пределах доступных классов. Полный журнал живёт в
 * /gradebook, разбор по темам и ученикам — в /analytics: здесь только сводка и ввод оценок.
 */
export default async function QualityPage({
  searchParams,
}: {
  searchParams: Promise<{ quarter?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/school/quality");

  const [{ locale }, school] = await Promise.all([
    getDict(),
    getActiveSchool(user.id).catch(() => null),
  ]);

  if (!school?._id) return <NoSchool />;
  const schoolId = school._id.toString();
  const isKk = locale === "kk";
  // Оценки хранятся с номером четверти, поэтому здесь фильтр только по четверти.
  const period = resolveSchoolPeriod({ quarter: (await searchParams).quarter });
  const member = await requireSchoolAccess(user.id, schoolId);
  const classNames = await getReadableClassScope(member, schoolId);
  const [subjects, roster] = await Promise.all([
    getQualityMetrics(schoolId, period.quarter ?? undefined, classNames),
    getSchoolStudents(schoolId, undefined, false, classNames),
  ]);
  const linkClass = "inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold hover:border-primary/40 hover:text-primary";

  const overall = subjects.length
    ? Math.round((subjects.reduce((s, r) => s + r.average_score, 0) / subjects.length) * 100)
    : null;

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 md:px-6">
      <header>
        <p className="editorial-kicker">{isKk ? "Мектеп" : "Школа"}</p>
        <h1 className="editorial-display mt-1 text-3xl">{isKk ? "Үлгерім" : "Успеваемость"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{formatSchoolSubtitle(school)}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/gradebook" className={linkClass}>
            <BookMarked aria-hidden="true" className="size-4" /> {isKk ? "Электрондық журналды ашу" : "Открыть Электронный журнал"}
          </Link>
          <Link href="/analytics" className={linkClass}>
            <BarChart3 aria-hidden="true" className="size-4" /> {isKk ? "Тақырыптар мен оқушылар бойынша талдау" : "Разбор по темам и ученикам"}
          </Link>
        </div>
      </header>

      <section className="space-y-4">
        <GradeRecorder
          isKk={isKk}
          schoolId={schoolId}
          students={roster.flatMap((student) =>
            student._id
              ? [{ id: student._id.toString(), name: student.full_name, className: student.class_name }]
              : [],
          )}
        />

        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            {isKk
              ? `Бағалар: ${period.quarter}-тоқсан${classNames ? " · тек сізге бекітілген сыныптар" : ""}`
              : `Оценки: ${period.quarter} четверть${classNames ? " · только закреплённые за вами классы" : ""}`}
          </p>
          <SchoolPeriodFilter period={period} isKk={isKk} allowRange={false} />
        </div>

        {subjects.length === 0 && (
          <Card className="border-dashed">
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              {isKk ? "Таңдалған тоқсанда бағалар жоқ." : "За выбранную четверть оценок нет."}
            </CardContent>
          </Card>
        )}

        {subjects.length > 0 && (
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>
                  {isKk ? "Орташа нәтиже (ең жоғары балдан %)" : "Средний результат (% от максимального балла)"}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex items-center gap-4">
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-primary/15">
                  <div
                    className={`h-full rounded-full ${(overall ?? 0) < 60 ? "bg-warning" : "bg-primary"}`}
                    style={{ width: `${overall ?? 0}%` }}
                  />
                </div>
                <span className="text-2xl font-bold">{overall}%</span>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  {locale === "kk" ? "Пәндер бойынша" : "По предметам"}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {subjects.map((s) => {
                  const p = Math.round(s.average_score * 100);
                  return (
                    <div key={s._id} className="flex items-center gap-3 text-sm">
                      <span className="w-32 shrink-0 truncate">{s._id}</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-primary/10">
                        <div
                          className={`h-full rounded-full ${p < 60 ? "bg-warning" : "bg-primary"}`}
                          style={{ width: `${p}%` }}
                        />
                      </div>
                      <span className="w-12 shrink-0 text-right text-xs tabular-nums">{p}%</span>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        )}
      </section>
    </main>
  );
}
