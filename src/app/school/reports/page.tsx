import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getActiveSchool, formatSchoolSubtitle } from "@/lib/school/active";
import { requireSchoolAccess } from "@/lib/school";
import { hasSchoolPermission } from "@/lib/school/role-matrix";
import { resolveSchoolPeriod } from "@/lib/school/period";
import { getSchoolReport, type SchoolReport } from "@/lib/school-report";
import { getDict } from "@/lib/i18n/server";
import { schoolReportCopy } from "@/lib/school-report-copy";
import { formatReportTimestamp } from "@/lib/school-report-export";
import { MIN_CELL_STUDENTS } from "@/lib/performance/school-summary";
import { NoSchool } from "@/components/school/no-school";
import { PrintReportButton } from "@/components/school/print-report-button";
import { SchoolPeriodFilter } from "@/components/school/period-filter";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Отчёт школы", robots: { index: false, follow: false } };

type Copy = (typeof schoolReportCopy)["ru"];
type Params = { quarter?: string; from?: string; to?: string; class?: string; subject?: string };

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const pct100 = (v: number | null) => (v === null ? "—" : `${Math.round(v)}%`);
const card = "rounded-2xl border border-border bg-surface p-5";

function tone(v: number | null): string {
  if (v === null) return "";
  if (v < 50) return "bg-rose-50 dark:bg-rose-950/40";
  if (v < 70) return "bg-amber-50 dark:bg-amber-950/40";
  return "bg-emerald-50 dark:bg-emerald-950/40";
}

/**
 * Единый «Отчёт школы» (бывшие /school/reports и /analytics/school):
 * журнал школы и результаты из аналитики учителей с общими фильтрами.
 */
export default async function SchoolReportsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/school/reports");
  const school = await getActiveSchool(user.id);
  if (!school?._id) return <NoSchool />;

  const [{ locale }, params] = await Promise.all([getDict(), searchParams]);
  const copy = schoolReportCopy[locale];
  const isKk = locale === "kk";
  const schoolId = school._id.toString();
  const member = await requireSchoolAccess(user.id, schoolId).catch(() => null);
  if (!member || !hasSchoolPermission(member.role, member.granted_permissions, "school:reports:read")) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-12 md:px-6">
        <h1 className="editorial-display text-3xl">{copy.reportsTitle}</h1>
        <p className="mt-3 text-sm text-muted-foreground" role="status">{copy.restricted}</p>
      </main>
    );
  }
  const canExport = hasSchoolPermission(member.role, member.granted_permissions, "school:reports:export");
  const period = resolveSchoolPeriod(params);
  const { report, filter } = await getSchoolReport(schoolId, period, { className: params.class, subject: params.subject });
  const timeZone = "Asia/Almaty";
  const periodLabel = period.quarter ? `${period.quarter} ${isKk ? "тоқсан" : "четверть"} (${period.from} — ${period.to})` : `${period.from} — ${period.to}`;
  const filterLabel = [filter.className, filter.subject].filter(Boolean).join(" · ") || copy.noFilters;
  const csv = new URLSearchParams({ format: "csv", timezone: timeZone, from: filter.from, to: filter.to });
  if (filter.className) csv.set("class", filter.className);
  if (filter.subject) csv.set("subject", filter.subject);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 md:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div className="min-w-0">
          <p className="editorial-kicker">{copy.reportsKicker}</p>
          <h1 className="editorial-display mt-1 text-3xl">{copy.reportsTitle}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{formatSchoolSubtitle(school)}</p>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{copy.reportsLead}</p>
        </div>
        {canExport && (
          <div className="no-print flex flex-wrap gap-2">
            <a className="inline-flex min-h-11 items-center gap-2 rounded-control border border-border bg-surface px-4 text-sm font-semibold hover:bg-muted" href={`/api/school/${schoolId}/reports?${csv}`}>
              <Download aria-hidden="true" className="size-4" />{copy.csvDownload}
            </a>
            <PrintReportButton label={copy.print} />
          </div>
        )}
      </header>

      <section className="no-print space-y-2">
        <SchoolPeriodFilter
          period={period}
          isKk={isKk}
          classes={report.options.classes}
          subjects={report.options.subjects}
          className={filter.className}
          subject={filter.subject}
        />
      </section>
      <div className="text-xs text-muted-foreground">
        <p>{copy.period}: {periodLabel} · {copy.filters}: {filterLabel}</p>
        <p>{copy.exportedAt}: {formatReportTimestamp(new Date(), locale, timeZone)} · {copy.timeZone}: {timeZone}</p>
        <p>{copy.disclosure} {copy.smallGroupNote}</p>
      </div>

      {!report.hasData ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center">
          <p className="font-semibold">{copy.noReportData}</p>
          <p className="mt-2 text-sm text-muted-foreground">{copy.noReportDataHint}</p>
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={copy.summaryAria}>
            {[
              [copy.students, String(report.students)],
              [copy.teachers, String(report.teachers)],
              [copy.attendanceRate, report.attendanceRate === null ? copy.noData : pct(report.attendanceRate)],
              [copy.curriculumProgress, report.curriculumProgress === null ? copy.noData : pct(report.curriculumProgress)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-2xl border border-border bg-surface p-4">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <JournalSection report={report} copy={copy} />
          <PerformanceSection report={report} copy={copy} />
        </>
      )}
    </main>
  );
}

function Bar({ value, className = "bg-primary" }: { value: number; className?: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-primary/10" aria-hidden="true">
      <div className={`h-full rounded-full ${className}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

/** Журнал школы: посещаемость, качество по предметам, КТП. */
function JournalSection({ report, copy }: { report: SchoolReport; copy: Copy }) {
  return (
    <section className="grid gap-4 lg:grid-cols-3">
      <div className={card}>
        <h2 className="text-base font-semibold">{copy.attendanceSection}</h2>
        <p className="text-xs text-muted-foreground">{copy.attendanceNote}</p>
        <div className="mt-3 space-y-3">
          {report.attendance.length ? report.attendance.map((row) => (
            <div key={row.className} className="grid grid-cols-[3.5rem_1fr_3rem] items-center gap-3 text-sm">
              <span className="truncate">{row.className}</span>
              <Bar value={row.rate * 100} className={row.rate < 0.85 ? "bg-rose-400" : "bg-primary"} />
              <span className="text-right tabular-nums">{pct(row.rate)}</span>
            </div>
          )) : <p className="text-sm text-muted-foreground">{copy.attendanceEmpty}</p>}
        </div>
      </div>

      <div className={card}>
        <h2 className="text-base font-semibold">{copy.qualitySection}</h2>
        <p className="text-xs text-muted-foreground">{copy.qualityNote}</p>
        <div className="mt-3 space-y-3">
          {report.quality.length ? report.quality.map((row) => (
            <div key={row.subject} className="space-y-1 text-sm">
              <div className="flex justify-between gap-3">
                <span className="min-w-0 truncate">{row.subject || copy.noSubject}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {row.qualityShare === null ? copy.lowData : `${pct(row.qualityShare)} · ${pct(row.avgRatio)}`}
                </span>
              </div>
              {row.qualityShare !== null && <Bar value={row.qualityShare * 100} />}
            </div>
          )) : <p className="text-sm text-muted-foreground">{copy.qualityEmpty}</p>}
        </div>
      </div>

      <div className={card}>
        <h2 className="text-base font-semibold">{copy.curriculumSection}</h2>
        <p className="text-xs text-muted-foreground">{copy.curriculumNote}</p>
        <div className="mt-3 space-y-2">
          {report.curriculum.length ? report.curriculum.map((item) => {
            const completed = item.lessons.filter((lesson) => lesson.status === "completed").length;
            return (
              <div key={item._id?.toString() ?? `${item.subject}-${item.class_name}`} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                <span className="min-w-0 truncate">{item.subject} · {item.class_name}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{completed}/{item.lessons.length}</span>
              </div>
            );
          }) : <p className="text-sm text-muted-foreground">{copy.curriculumEmpty}</p>}
        </div>
      </div>
    </section>
  );
}

/** Результаты из «Аналитики успеваемости» учителей: матрица, трудные темы, снижение. */
function PerformanceSection({ report, copy }: { report: SchoolReport; copy: Copy }) {
  const s = report.performance;
  const cell = new Map(s.cells.map((c) => [`${c.className}\u0000${c.subject}`, c]));
  const maxDrop = Math.max(1, ...s.declining.map((d) => Math.abs(d.deltaPct)));
  return (
    <section className="space-y-4" aria-labelledby="perf-h">
      <div>
        <h2 id="perf-h" className="text-lg font-semibold">{copy.perfSection}</h2>
        <p className="text-sm text-muted-foreground">{copy.perfLead}{s.records > 0 ? ` ${copy.teachersWithData}: ${s.teachers}.` : ""}</p>
      </div>
      {s.records === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{copy.perfEmpty}</p>
      ) : (
        <>
          <div className={card}>
            <h3 className="font-semibold">{copy.matrix}</h3>
            <p className="text-xs text-muted-foreground">{copy.matrixHint}</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="border-b border-border p-2 text-left">{copy.class}</th>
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
                            {c?.lowData ? (
                              <span className="text-xs text-muted-foreground" title={`< ${MIN_CELL_STUDENTS} ${copy.studentsShort}`}>{copy.lowData}</span>
                            ) : c ? (
                              <>
                                <div className="text-base font-semibold">{pct100(c.avgPct)}</div>
                                <div className="text-xs text-muted-foreground">{copy.qualityShort} {pct100(c.qualityShare)} · {copy.gapsShort} {pct100(c.gapShare)}</div>
                                <div className="text-xs text-muted-foreground">{c.records} {copy.recordsShort}</div>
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
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className={card}>
              <h3 className="font-semibold">{copy.hard}</h3>
              {s.hardTopics.length === 0 && <p className="mt-2 text-sm text-muted-foreground">{copy.lowData}</p>}
              <ul className="mt-2 space-y-3">
                {s.hardTopics.map((h) => (
                  <li key={`${h.subject}-${h.topic}`} className="text-sm">
                    <div className="flex flex-wrap justify-between gap-x-3">
                      <span className="min-w-0">{h.topic} <span className="text-muted-foreground">· {h.subject}</span></span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">{pct100(h.avgPct)} · {pct100(h.shareBelowGap)} {copy.below}</span>
                    </div>
                    <div className="mt-1"><Bar value={h.avgPct} className="bg-violet-400" /></div>
                  </li>
                ))}
              </ul>
            </div>
            <div className={card}>
              <h3 className="font-semibold">{copy.declining}</h3>
              {s.declining.length ? (
                <ul className="mt-2 space-y-3">
                  {s.declining.map((d) => (
                    <li key={d.className} className="text-sm">
                      <div className="flex flex-wrap justify-between gap-x-3">
                        <span className="font-semibold">{d.className}</span>
                        <span className="tabular-nums text-muted-foreground">{d.deltaPct} п.п. · {d.slopePerWeek} {copy.perWeek} · {d.weeks} {copy.weeks}</span>
                      </div>
                      <div className="mt-1"><Bar value={(Math.abs(d.deltaPct) / maxDrop) * 100} className="bg-rose-400" /></div>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-muted-foreground">{copy.noDecline}</p>}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
