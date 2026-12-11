import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n/server";
import { listRecords } from "@/lib/performance/repo";
import { attentionList, classSummary, miniGroups, studentProfile, topicRanking, type AttentionReason } from "@/lib/performance/engine";
import type { MasteryLevel, Thresholds } from "@/lib/performance/types";
import { getThresholds } from "@/lib/performance/settings";
import { resolveStudentRef } from "@/lib/performance/student-ref";
import { ReportPrint } from "@/components/performance/report-print";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Отчёт по успеваемости", robots: { index: false, follow: false } };

const querySchema = z.object({
  class: z.string().trim().min(1).max(64),
  subject: z.string().trim().max(120).optional(),
  student: z.string().trim().max(200).optional(),
  print: z.string().optional(),
});

const T = {
  ru: {
    title: "Отчёт по успеваемости", studentTitle: "Отчёт ученика", cls: "Класс", subject: "Предмет", all: "все предметы",
    students: "Учеников", avg: "Средний %", quality: (a: number) => `Качество (≥${a}%)`, gaps: (g: number) => `С пробелами (<${g}%)`, trend: "Динамика, п.п./нед.",
    topics: "Темы: от трудной к лёгкой", topic: "Тема", below: (g: number) => `Ниже ${g}%`, attention: "Требуют внимания (факты)",
    groups: "Мини-группы для доп. занятий", noData: "Нет данных для отчёта. Проверьте класс и предмет.", badParams: "Укажите класс.",
    print: "Печать / PDF", level: "Уровень", absent: "Пропуски", generated: "Сформировано", overall: "Итог", classAvg: "Среднее класса", weak: "Пробелы", none: "нет",
    decline: (d: number, w: number) => `снижение ${d} п.п. за ${w} нед.`, absences: (n: number) => `пропусков без причины: ${n}`,
    levels: { gap: "пробел", attention: "на грани", ok: "норма", strong: "отлично" },
  },
  kk: {
    title: "Үлгерім есебі", studentTitle: "Оқушы есебі", cls: "Сынып", subject: "Пән", all: "барлық пән",
    students: "Оқушы", avg: "Орташа %", quality: (a: number) => `Сапа (≥${a}%)`, gaps: (g: number) => `Олқылықпен (<${g}%)`, trend: "Динамика, т.б./апта",
    topics: "Тақырыптар: қиыннан жеңілге", topic: "Тақырып", below: (g: number) => `${g}%-дан төмен`, attention: "Назар аудару керек (фактілер)",
    groups: "Қосымша сабаққа шағын топтар", noData: "Есепке дерек жоқ. Сынып пен пәнді тексеріңіз.", badParams: "Сыныпты көрсетіңіз.",
    print: "Басып шығару / PDF", level: "Деңгей", absent: "Жіберілген сабақ", generated: "Құрылған", overall: "Қорытынды", classAvg: "Сынып орташасы", weak: "Олқылықтар", none: "жоқ",
    decline: (d: number, w: number) => `${w} аптада ${d} т.б. төмендеу`, absences: (n: number) => `себепсіз жіберілген сабақ: ${n}`,
    levels: { gap: "олқылық", attention: "шекте", ok: "қалыпты", strong: "өте жақсы" },
  },
} as const;

type Copy = (typeof T)[keyof typeof T];
const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${Math.round(v)}%`);
const cellCls = "border-b border-neutral-300 px-2 py-1 text-left align-top";

function reasonText(r: AttentionReason, t: Copy): string {
  if (r.kind === "decline") return t.decline(r.deltaPct, r.weeks);
  if (r.kind === "absences") return t.absences(r.count);
  return `${t.weak}: ${r.topics.map((x) => `${x.topic} (${pct(x.pct)})`).join(", ")}`;
}

function Kpis({ items }: { items: [string, string][] }) {
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 print:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-xl border border-border p-3 print:border-neutral-300">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-xl font-bold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function TopicRows({ rows, t, extraLabel }: { rows: { topic: string; pct: number; level: MasteryLevel; extra: string }[]; t: Copy; extraLabel: string }) {
  return (
    <table className="w-full border-collapse text-sm">
      <thead><tr><th className={cellCls}>{t.topic}</th><th className={cellCls}>%</th><th className={cellCls}>{t.level}</th><th className={cellCls}>{extraLabel}</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.topic} className="break-inside-avoid">
            <td className={cellCls}>{r.topic}</td>
            <td className={`${cellCls} tabular-nums`}>{pct(r.pct)}</td>
            <td className={cellCls}>{t.levels[r.level]}</td>
            <td className={`${cellCls} tabular-nums`}>{r.extra}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function PerformanceReportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/analytics");
  const { locale } = await getDict();
  const t = T[locale];
  const raw = Object.fromEntries(Object.entries(await searchParams).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""));
  const parsed = querySchema.safeParse(raw);
  if (!parsed.success) return <main className="mx-auto max-w-3xl px-4 py-12"><p role="status">{t.badParams}</p></main>;
  const q = parsed.data;

  const [records, th] = await Promise.all([listRecords(user.id, { className: q.class, subject: q.subject }), getThresholds(user.id)]);
  const generated = new Intl.DateTimeFormat(locale === "kk" ? "kk-KZ" : "ru-RU", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Almaty" }).format(new Date());
  // ?student= — непрозрачный id (student-ref.ts); старый формат (ключ-ФИО) ещё принимаем.
  const studentKey = q.student ? (resolveStudentRef(user.id, records, q.student)?.studentKey ?? q.student) : null;
  const profile = studentKey ? studentProfile(records, studentKey, th) : null;
  const empty = !records.length || (q.student && !profile);

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 print:max-w-none print:p-0 print:text-black">
      <style>{"@page { size: A4; margin: 14mm 12mm; } @media print { header nav, footer { display: none !important; } }"}</style>
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="editorial-kicker">Mekty · {t.generated}: {generated}</p>
          <h1 className="editorial-display mt-1 text-3xl">{profile ? `${t.studentTitle}: ${profile.studentName}` : t.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t.cls}: {q.class} · {t.subject}: {q.subject || t.all}</p>
        </div>
        <ReportPrint label={t.print} auto={q.print === "1" && !empty} />
      </header>

      {empty ? (
        <p role="status" className="text-sm text-muted-foreground">{t.noData}</p>
      ) : profile ? (
        <>
          <Kpis items={[
            [t.overall, pct(profile.overall)],
            [t.weak, String(profile.weakTopics.length)],
            [t.trend, String(profile.trend.slopePerWeek)],
            [t.absent, String(profile.attendance.absent)],
          ]} />
          <section className="break-inside-avoid">
            <h2 className="mb-2 text-lg font-semibold">{t.topics}</h2>
            <TopicRows t={t} rows={[...profile.topics].sort((a, b) => a.pct - b.pct).map((x) => ({ topic: x.topic, pct: x.pct, level: x.level, extra: pct(profile.classTopicAvg[x.topic]) }))} extraLabel={t.classAvg} />
          </section>
          {profile.rootCauses.length > 0 && (
            <section className="break-inside-avoid text-sm">
              <h2 className="mb-2 text-lg font-semibold">{t.weak}</h2>
              <ul className="list-disc space-y-1 pl-5">
                {profile.rootCauses.map((c) => <li key={c.topic}>{c.topic} ({pct(c.topicPct)}) ← {c.cause} ({pct(c.causePct)}), r = {c.correlation}, n = {c.n}</li>)}
              </ul>
            </section>
          )}
        </>
      ) : (
        <ClassReport records={records} t={t} th={th} />
      )}
    </main>
  );
}

function ClassReport({ records, t, th }: { records: Parameters<typeof classSummary>[0]; t: Copy; th: Thresholds }) {
  const s = classSummary(records, th);
  const ranking = topicRanking(records, th);
  const attention = attentionList(records, th);
  const groups = miniGroups(records, 2, th);
  return (
    <>
      <Kpis items={[[t.students, String(s.students)], [t.avg, pct(s.avgPct)], [t.quality(th.attention), pct(s.qualityShare)], [t.gaps(th.gap), pct(s.gapShare)]]} />
      <section className="break-inside-avoid">
        <h2 className="mb-2 text-lg font-semibold">{t.topics}</h2>
        <TopicRows t={t} rows={ranking.map((x) => ({ topic: x.topic, pct: x.avgPct, level: x.level, extra: `${x.studentsBelowGap}/${x.studentsTotal}` }))} extraLabel={t.below(th.gap)} />
      </section>
      <section className="break-inside-avoid text-sm">
        <h2 className="mb-2 text-lg font-semibold">{t.attention}</h2>
        {attention.length ? (
          <ul className="space-y-1">
            {attention.map((a) => <li key={a.studentKey}><span className="font-semibold">{a.studentName}</span> — {a.reasons.map((r) => reasonText(r, t)).join("; ")}</li>)}
          </ul>
        ) : <p className="text-muted-foreground">{t.none}</p>}
      </section>
      <section className="break-inside-avoid text-sm">
        <h2 className="mb-2 text-lg font-semibold">{t.groups}</h2>
        {groups.length ? (
          <ul className="space-y-1">
            {groups.map((g) => <li key={g.topic}><span className="font-semibold">{g.topic}</span> ({pct(g.avgPct)}): {g.students.map((st) => st.studentName).join(", ")}</li>)}
          </ul>
        ) : <p className="text-muted-foreground">{t.none}</p>}
      </section>
    </>
  );
}
