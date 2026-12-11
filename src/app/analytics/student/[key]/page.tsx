import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n/server";
import { listRecords } from "@/lib/performance/repo";
import { filterRecords, studentProfile, trendOf, type RootCause } from "@/lib/performance/engine";
import { getThresholds } from "@/lib/performance/settings";
import { resolveStudentRef, studentRefOf } from "@/lib/performance/student-ref";
import { loadErrorPatterns } from "@/lib/performance/error-patterns";
import { StudentRecommendations } from "@/components/performance/student-recommendations";
import { repeatedText } from "@/components/performance/error-patterns";
import { StudentLinkButton } from "@/components/performance/student-link-button";
import { ExportButtons } from "@/components/performance/export-buttons";
import { LineChart, trendSummary } from "@/components/performance/line-chart";
import { EvidenceList } from "@/components/performance/evidence-list";
import { LEVEL_BAR, LEVEL_CLASS, LevelLegend, Section, fmt, fmtPct, levelLabel } from "@/components/performance/perf-ui";

export const dynamic = "force-dynamic";

type Search = { class?: string | string[]; subject?: string | string[] };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function rootCauseText(c: RootCause, isKk: boolean): string {
  const r = fmt(c.correlation);
  return isKk
    ? `${c.topic} ${fmt(c.topicPct)}% — «${c.cause}» тақырыбымен (${fmt(c.causePct)}%) байланысты болуы мүмкін: сынып бойынша бұл тақырыптарды меңгеру өзара байланысты (r=${r}, n=${c.n}). Алдымен түбірлі тақырыпты қайталаңыз.`
    : `${c.topic} ${fmt(c.topicPct)}% — возможно, связано с темой «${c.cause}» ${fmt(c.causePct)}%: по классу освоение этих тем связано (r=${r}, n=${c.n}). Начните с повторения корневой темы.`;
}

/** Страница ученика: только записи текущего учителя (listRecords ограничен владельцем). */
export default async function AnalyticsStudentPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<Search> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/analytics");
  // Сегмент — непрозрачный id (student-ref.ts). Старые ссылки с ФИО в URL перенаправляем на id.
  const { key: rawKey } = await params;
  const sp = await searchParams;
  const { locale } = await getDict();
  const isKk = locale === "kk";

  const wantClass = one(sp.class);
  const wantSubject = one(sp.subject);
  let pool = wantClass ? await listRecords(user.id, { className: wantClass }) : [];
  let found = resolveStudentRef(user.id, pool, rawKey);
  if (!found) {
    pool = await listRecords(user.id);
    found = resolveStudentRef(user.id, pool, rawKey);
  }
  if (!found) {
    let legacyKey = rawKey;
    try {
      legacyKey = decodeURIComponent(rawKey);
    } catch {
      notFound();
    }
    const legacy = pool.find((r) => r.studentKey === legacyKey && (!wantClass || r.className === wantClass)) ?? pool.find((r) => r.studentKey === legacyKey);
    if (!legacy) notFound();
    const q = new URLSearchParams({ class: legacy.className, ...(wantSubject ? { subject: wantSubject } : {}) });
    redirect(`/analytics/student/${studentRefOf(user.id, legacy.className, legacy.studentKey)}?${q.toString()}`);
  }
  const key = found.studentKey;
  const className = found.className;
  const ref = rawKey;
  const own = pool.filter((r) => r.className === className && r.studentKey === key);
  const subject = own.some((r) => r.subject === wantSubject) ? wantSubject : own[0]?.subject;
  const records = filterRecords(pool, { className, subject });
  const th = await getThresholds(user.id);
  const profile = studentProfile(records, key, th);
  if (!profile || !className || !subject) notFound();

  const classTrend = trendOf(records.filter((r) => r.kind !== "attendance"), th);
  const patterns = await loadErrorPatterns(user.id, className, subject, new Set(records.map((r) => r.studentKey)));
  const repeated = patterns.repeated.find((r) => r.studentKey === key);
  const backHref = `/analytics?${new URLSearchParams({ class: className, subject }).toString()}`;
  const a = profile.attendance;

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 md:px-6">
      <Link href={backHref} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> {isKk ? "Сынып панеліне" : "К панели класса"}
      </Link>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="editorial-kicker">{className} · {subject}</p>
          <h1 className="editorial-display mt-1 text-3xl">{profile.studentName}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isKk ? "Жалпы меңгеру" : "Общее освоение"}:{" "}
            <strong>{fmtPct(profile.overall)}</strong>
            {" · "}
            {isKk ? `${profile.topics.length} тақырып, ${profile.weakTopics.length} олқылық` : `${profile.topics.length} тем, пробелов: ${profile.weakTopics.length}`}
          </p>
        </div>
      </header>
      {/* Кнопки вне <header>: общий стиль шапки (app-shell.module.css) красит span в белый. */}
      <div className="flex flex-wrap items-start gap-2">
        <StudentLinkButton className={className} studentKey={key} studentName={profile.studentName} />
        <ExportButtons className={className} subject={subject} studentRef={ref} />
      </div>

      <Section title={isKk ? "Динамика: оқушы мен сынып" : "Динамика: ученик и класс"} hint={trendSummary(profile.trend.points, profile.trend.slopePerWeek, isKk)}>
        <LineChart
          isKk={isKk}
          levels={th}
          ariaLabel={`${profile.studentName}: ${trendSummary(profile.trend.points, profile.trend.slopePerWeek, isKk)}; ${isKk ? "сынып" : "класс"}: ${trendSummary(classTrend.points, classTrend.slopePerWeek, isKk)}`}
          series={[
            { label: profile.studentName, points: profile.trend.points, primary: true },
            { label: isKk ? "Сынып орташасы" : "Среднее по классу", points: classTrend.points },
          ]}
        />
      </Section>

      {repeated && (
        <p className="rounded-lg border border-danger/30 bg-danger-soft/40 px-3 py-2 text-sm">
          <strong>{isKk ? "Онлайн-ҮТ-да қайта қателеседі: " : "Ошибается повторно в онлайн-ДЗ: "}</strong>
          {repeatedText(repeated, isKk)}
        </p>
      )}

      {profile.rootCauses.length > 0 && (
        <Section
          title={isKk ? "Мәселенің түбірі болуы мүмкін" : "Возможный корень проблемы"}
          hint={isKk ? "деректердегі заңдылық, себеп туралы тұжырым емес — мұғалім тексереді" : "закономерность в данных, а не утверждение о причине — проверяет учитель"}
        >
          <ul className="space-y-2">
            {profile.rootCauses.map((c) => (
              <li key={c.topic} className="rounded-lg border border-warning/40 bg-warning-soft/50 px-3 py-2 text-sm">{rootCauseText(c, isKk)}</li>
            ))}
          </ul>
        </Section>
      )}

      <Section
        title={isKk ? "Тақырыптар: оқушы мен сынып" : "Темы: ученик и класс"}
        hint={isKk ? "жолақ — оқушы, тік сызық — сынып орташасы; «Неге?» — бастапқы бағалар" : "полоса — ученик, вертикальная черта — среднее класса; «Почему?» — исходные оценки"}
        action={<LevelLegend isKk={isKk} levels={th} />}
      >
        <ul className="space-y-2">
          {profile.topics.map((t) => {
            const classAvg = profile.classTopicAvg[t.topic];
            return (
              <li key={t.topic} className="rounded-lg border border-line px-3 py-2">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                  <span className="min-w-0 font-medium">{t.topic}</span>
                  <span className="tabular-nums">
                    <span className={`rounded px-1.5 font-semibold ${LEVEL_CLASS[t.level]}`}>{fmtPct(t.pct)}</span>
                    {classAvg !== undefined && <span className="ml-2 text-xs text-muted-foreground">{isKk ? "сынып" : "класс"} {fmtPct(classAvg)}</span>}
                  </span>
                </div>
                <div className="relative mt-1.5 h-2 rounded-full bg-muted" role="img" aria-label={`${t.topic}: ${fmt(t.pct)}%, ${levelLabel(t.level, isKk, th)}${classAvg !== undefined ? `; ${isKk ? "сынып" : "класс"} ${fmt(classAvg)}%` : ""}`}>
                  <div className={`h-full rounded-full ${LEVEL_BAR[t.level]}`} style={{ width: `${Math.max(2, t.pct)}%` }} />
                  {classAvg !== undefined && <div className="absolute -inset-y-1 w-0.5 rounded bg-foreground" style={{ left: `${classAvg}%` }} />}
                </div>
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs text-primary">
                    {isKk ? `Неге? (${t.count} баға)` : `Почему? (${t.count} оцен.)`}
                  </summary>
                  <div className="mt-2"><EvidenceList evidence={t.evidence} isKk={isKk} levels={th} /></div>
                </details>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title={isKk ? "Қатысу" : "Посещаемость"}>
        {a.marks ? (
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
            {[
              [isKk ? "Белгілер" : "Отметок", a.marks],
              [isKk ? "Себепсіз" : "Без уваж. причины", a.absent],
              [isKk ? "Ауру" : "Болезнь", a.sick],
              [isKk ? "Дәлелді" : "Уважительная", a.excused],
              [isKk ? "Кешігу" : "Опоздания", a.late],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-muted px-3 py-2">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">{isKk ? "Қатысу белгілері жүктелмеген." : "Отметки посещаемости не загружены."}</p>
        )}
      </Section>

      <StudentRecommendations className={className} subject={subject} studentKey={key} />

      <p className="rounded-lg border border-dashed border-border px-4 py-3 text-xs text-muted-foreground">
        {isKk
          ? "ЖИ баға қоймайды және оқушыға белгі таппайды — тек фактілер мен мұғалімге кеңестер."
          : "ИИ не ставит оценки и не навешивает ярлыков — только факты и подсказки учителю."}
      </p>
    </main>
  );
}
