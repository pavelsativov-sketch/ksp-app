import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, BarChart3, Download, TrendingDown, TrendingUp } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getStudentResults } from "@/lib/gradebook";
import { findStudentPlacement } from "@/lib/performance/repo";
import { studentRefOf } from "@/lib/performance/student-ref";
import { studentKeyOf } from "@/lib/performance/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ParentShareCard } from "@/components/gradebook/parent-share-card";
import { getDict } from "@/lib/i18n/server";
import { formatDateAlmaty } from "@/lib/format-date";

export const dynamic = "force-dynamic";

export default async function StudentGradebookPage({ params }: { params: Promise<{ student: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/gradebook");
  const { student: studentName } = await params;
  // Next 16 уже декодирует params; повторный decodeURIComponent на имени
  // с «%» (напр. «Иванов 50%») кидал бы URIError и ронял страницу.
  // Карточка ученика объединена с «Умной аналитикой»: если он там есть — туда (id вместо ФИО в URL).
  const placement = await findStudentPlacement(user.id, studentKeyOf(studentName)).catch(() => null);
  if (placement) {
    const q = new URLSearchParams({ class: placement.className, subject: placement.subject });
    redirect(`/analytics/student/${studentRefOf(user.id, placement.className, studentKeyOf(studentName))}?${q.toString()}`);
  }
  const { locale, t } = await getDict();
  const g = t.gradebook;
  const student = await getStudentResults(user.id, studentName);
  if (!student) notFound();

  const scoreColor = (percentage: number) => percentage >= 80 ? "bg-emerald-500" : percentage >= 50 ? "bg-warning" : "bg-red-500";
  const scoreTextColor = (percentage: number) => percentage >= 80 ? "text-emerald-700" : percentage >= 50 ? "text-warning" : "text-red-700";
  const maxPercentage = 100;

  return (
    <div className="mx-auto max-w-[1100px] space-y-8 px-4 py-10 md:px-6 md:py-14">
      <header className="space-y-5 border-b border-border pb-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="editorial-kicker">{g.studentResults}</p>
            <h1 className="editorial-display mt-3 break-words text-4xl md:text-5xl">{student.studentName}</h1>
            <p className="mt-3 text-sm text-muted-foreground">{g.totalAssignments}: {student.totalAssignments}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <a href={`/api/gradebook/export?student=${encodeURIComponent(studentName)}`}>
                <Download /> {g.exportCsv}
              </a>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/gradebook"><ArrowLeft /> {g.backToGradebook}</Link>
            </Button>
          </div>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardContent className="p-5">
          <div className="flex items-center gap-3"><div className="rounded-lg bg-primary-soft p-2 text-primary"><BarChart3 /></div><span className="text-sm text-muted-foreground">{g.average}</span></div>
          <p className="mt-4 text-3xl font-extrabold">{student.average}%</p>
        </CardContent></Card>
        <Card><CardContent className="p-5">
          <div className="flex items-center gap-3"><div className="rounded-lg bg-emerald-100 p-2 text-emerald-700"><TrendingUp /></div><span className="text-sm text-muted-foreground">{g.best}</span></div>
          <p className="mt-4 text-3xl font-extrabold text-emerald-700">{student.best}%</p>
        </CardContent></Card>
        <Card><CardContent className="p-5">
          <div className="flex items-center gap-3"><div className="rounded-lg bg-red-100 p-2 text-red-700"><TrendingDown /></div><span className="text-sm text-muted-foreground">{g.worst}</span></div>
          <p className="mt-4 text-3xl font-extrabold text-red-700">{student.worst}%</p>
        </CardContent></Card>
      </div>

      <ParentShareCard
        studentName={student.studentName}
        totalAssignments={student.totalAssignments}
        average={student.average}
        best={student.best}
        worst={student.worst}
        recentTitles={student.assignments.slice(0, 3).map((row) => row.assignmentTitle)}
        locale={locale}
      />

      <Card>
        <CardHeader><CardTitle>{g.scoreHistory}</CardTitle></CardHeader>
        <CardContent className="p-6 pt-0">
          {student.assignments.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">{g.noResults}</p> : (
            <div className="space-y-3">
              {[...student.assignments].reverse().map((row, i) => (
                <div key={`${row.assignmentId}-${i}`} className="flex items-center gap-3">
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{row.assignmentTitle}</p><p className="text-xs text-muted-foreground">{formatDateAlmaty(row.date, locale)}</p></div>
                  <div className="hidden w-56 items-center gap-2 sm:flex"><div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${scoreColor(row.percentage)}`} style={{ width: `${Math.min(100, Math.max(0, (row.percentage / maxPercentage) * 100))}%` }} /></div></div>
                  <span className={`w-12 text-right text-sm font-bold ${scoreTextColor(row.percentage)}`}>{row.percentage}%</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {student.assignments.length > 0 && <div className="max-w-full overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead><tr className="border-b border-border bg-muted/50"><th className="p-3">{g.assignment}</th><th className="p-3">{g.subject}</th><th className="p-3">{g.grade}</th><th className="p-3">{g.score}</th><th className="p-3">{g.percentage}</th><th className="p-3">{g.attempts}</th><th className="p-3">{g.date}</th></tr></thead>
          <tbody>{student.assignments.map((row, i) => <tr key={`${row.assignmentId}-${i}`} className="border-b border-border last:border-0"><td className="p-3 font-medium">{row.assignmentTitle}</td><td className="p-3 text-muted-foreground">{row.subject ?? "—"}</td><td className="p-3 text-muted-foreground">{row.grade ?? "—"}</td><td className="p-3 font-bold">{row.score} / {row.maxScore}</td><td className={`p-3 font-bold ${scoreTextColor(row.percentage)}`}>{row.percentage}%</td><td className="p-3 text-muted-foreground">{row.attempts}</td><td className="p-3 text-muted-foreground">{formatDateAlmaty(row.date, locale)}</td></tr>)}</tbody>
        </table>
      </div>}
    </div>
  );
}
