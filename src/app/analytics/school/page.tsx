import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getActiveSchool, formatSchoolSubtitle } from "@/lib/school/active";
import { requireSchoolAccess } from "@/lib/school";
import { hasSchoolPermission } from "@/lib/school/role-matrix";
import { getDict } from "@/lib/i18n/server";
import { listSchoolRecords } from "@/lib/performance/repo";
import { schoolPerformanceSummary } from "@/lib/performance/school-summary";
import { NoSchool } from "@/components/school/no-school";
import { PrintReportButton } from "@/components/school/print-report-button";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Успеваемость школы", robots: { index: false, follow: false } };

const T = {
  ru: {
    kicker: "Администрация · Умная аналитика", title: "Успеваемость школы",
    lead: "Только сводные показатели по классам и предметам — без ФИО учеников. Данные загружают учителя школы.",
    denied: "Нет доступа: сводка доступна заместителю директора, директору и администратору школы.",
    empty: "Учителя школы ещё не загрузили результаты.", teachers: "Учителей с данными", classes: "Классов", subjects: "Предметов", records: "Записей",
    matrix: "Класс × предмет", matrixHint: "Средний % освоения; ниже — доля качества (≥70%) и доля учеников с пробелами (<50%).",
    cls: "Класс", quality: "качество", gaps: "пробелы", n: "записей",
    hard: "Самые трудные темы по школе", declining: "Классы со снижением", noDecline: "Устойчивого снижения не видно.",
    weeks: "нед.", perWeek: "п.п./нед.", below: "с пробелом", students: "учеников", print: "Печать",
  },
  kk: {
    kicker: "Әкімшілік · Ақылды талдау", title: "Мектеп үлгерімі",
    lead: "Тек сынып пен пән бойынша жиынтық көрсеткіштер — оқушылардың аты-жөнінсіз. Деректерді мектеп мұғалімдері жүктейді.",
    denied: "Қолжетімділік жоқ: жиынтық директордың орынбасарына, директорға және мектеп әкімшісіне ашық.",
    empty: "Мектеп мұғалімдері әлі нәтиже жүктемеген.", teachers: "Деректері бар мұғалім", classes: "Сынып", subjects: "Пән", records: "Жазба",
    matrix: "Сынып × пән", matrixHint: "Орташа меңгеру %; төменде — сапа үлесі (≥70%) және олқылығы бар оқушылар үлесі (<50%).",
    cls: "Сынып", quality: "сапа", gaps: "олқылық", n: "жазба",
    hard: "Мектеп бойынша ең қиын тақырыптар", declining: "Нәтижесі төмендеген сыныптар", noDecline: "Тұрақты төмендеу байқалмайды.",
    weeks: "апта", perWeek: "т.б./апта", below: "олқылықпен", students: "оқушы", print: "Басып шығару",
  },
} as const;

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v)}%`);

function tone(v: number | null): string {
  if (v === null) return "";
  if (v < 50) return "bg-rose-50 dark:bg-rose-950/40";
  if (v < 70) return "bg-amber-50 dark:bg-amber-950/40";
  return "bg-emerald-50 dark:bg-emerald-950/40";
}

function Denied({ text, title }: { text: string; title: string }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 md:px-6">
      <h1 className="editorial-display text-3xl">{title}</h1>
      <p className="mt-3 text-sm text-muted-foreground" role="status">{text}</p>
    </main>
  );
}

export default async function SchoolPerformancePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/analytics/school");
  const school = await getActiveSchool(user.id);
  if (!school) return <NoSchool />;
  const { locale } = await getDict();
  const t = T[locale];
  const schoolId = school._id!.toString();

  // Право «school:reports:read»: по матрице ролей — заместитель, директор, администратор (или выданное явно).
  const member = await requireSchoolAccess(user.id, schoolId).catch(() => null);
  if (!member || !hasSchoolPermission(member.role, member.granted_permissions, "school:reports:read")) {
    return <Denied title={t.title} text={t.denied} />;
  }

  const s = schoolPerformanceSummary(await listSchoolRecords(schoolId));
  const cell = new Map(s.cells.map((c) => [`${c.className}\u0000${c.subject}`, c]));
  const maxDrop = Math.max(1, ...s.declining.map((d) => Math.abs(d.deltaPct)));

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 md:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div>
          <p className="editorial-kicker">{t.kicker}</p>
          <h1 className="editorial-display mt-1 text-3xl">{t.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{formatSchoolSubtitle(school)}</p>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{t.lead}</p>
        </div>
        <PrintReportButton label={t.print} />
      </header>

      {s.records === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">{t.empty}</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[[t.teachers, s.teachers], [t.classes, s.classes.length], [t.subjects, s.subjects.length], [t.records, s.records]].map(([label, value]) => (
              <div key={String(label)} className="rounded-2xl border border-border bg-surface p-4">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          <section className="rounded-2xl border border-border bg-surface p-5" aria-labelledby="matrix-h">
            <h2 id="matrix-h" className="text-lg font-semibold">{t.matrix}</h2>
            <p className="text-xs text-muted-foreground">{t.matrixHint}</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="border-b border-border p-2 text-left">{t.cls}</th>
                    {s.subjects.map((subj) => <th key={subj} scope="col" className="border-b border-border p-2 text-left font-semibold">{subj}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {s.classes.map((cls) => (
                    <tr key={cls}>
                      <th scope="row" className="border-b border-border p-2 text-left font-semibold">{cls}</th>
                      {s.subjects.map((subj) => {
                        const c = cell.get(`${cls}\u0000${subj}`);
                        return (
                          <td key={subj} className={`border-b border-border p-2 align-top tabular-nums ${tone(c?.avgPct ?? null)}`}>
                            {c ? (
                              <>
                                <div className="text-base font-semibold">{pct(c.avgPct)}</div>
                                <div className="text-xs text-muted-foreground">{t.quality} {pct(c.qualityShare)} · {t.gaps} {pct(c.gapShare)}</div>
                                <div className="text-xs text-muted-foreground">{c.records} {t.n}</div>
                              </>
                            ) : <span className="text-muted-foreground">—</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="grid gap-6 md:grid-cols-2">
            <section className="rounded-2xl border border-border bg-surface p-5" aria-labelledby="hard-h">
              <h2 id="hard-h" className="text-lg font-semibold">{t.hard}</h2>
              {s.subjects.map((subj) => (
                <div key={subj} className="mt-4">
                  <h3 className="text-sm font-semibold">{subj}</h3>
                  <ul className="mt-2 space-y-2">
                    {s.hardTopics.filter((h) => h.subject === subj).map((h) => (
                      <li key={h.topic} className="text-sm">
                        <div className="flex justify-between gap-3">
                          <span>{h.topic}</span>
                          <span className="shrink-0 tabular-nums text-muted-foreground">{pct(h.avgPct)} · {pct(h.shareBelowGap)} {t.below} · {h.students} {t.students}</span>
                        </div>
                        <div className="mt-1 h-2 rounded-full bg-muted" aria-hidden="true">
                          <div className="h-2 rounded-full bg-violet-400" style={{ width: `${Math.max(2, Math.min(100, h.avgPct))}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>

            <section className="rounded-2xl border border-border bg-surface p-5" aria-labelledby="decl-h">
              <h2 id="decl-h" className="text-lg font-semibold">{t.declining}</h2>
              {s.declining.length ? (
                <ul className="mt-3 space-y-2">
                  {s.declining.map((d) => (
                    <li key={d.className} className="text-sm">
                      <div className="flex justify-between gap-3">
                        <span className="font-semibold">{d.className}</span>
                        <span className="tabular-nums text-muted-foreground">{d.deltaPct} п.п. · {d.slopePerWeek} {t.perWeek} · {d.weeks} {t.weeks}</span>
                      </div>
                      <div className="mt-1 h-2 rounded-full bg-muted" aria-hidden="true">
                        <div className="h-2 rounded-full bg-rose-400" style={{ width: `${(Math.abs(d.deltaPct) / maxDrop) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">{t.noDecline}</p>
              )}
            </section>
          </div>
        </>
      )}
    </main>
  );
}
