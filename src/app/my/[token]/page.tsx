import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { isMongoConfigured } from "@/lib/mongo";
import { checkRateLimitAsync, clientIpFromHeaders } from "@/lib/rate-limit";
import { listRecords } from "@/lib/performance/repo";
import {
  isWellFormedStudentToken,
  PIN_COOKIE_NAME,
  recordLinkOpen,
  resolveLinkWithMeta,
  verifyPinPass,
} from "@/lib/performance/student-links";
import { adviceFor, buildStudentView } from "@/lib/performance/student-view";
import { getThresholds } from "@/lib/performance/settings";
import type { TrendPoint } from "@/lib/performance/engine";
import type { MasteryLevel } from "@/lib/performance/types";
import { isEmergencyDisabled } from "@/lib/security/emergency";
import { StudentLinkPinGate } from "@/components/performance/student-link-pin-gate";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Моя успеваемость",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

/** Публичная страница без входа: доступ только по личному токену, лимит запросов по IP. */
const LOOKUP_LIMIT = 60;
const LOOKUP_WINDOW_MS = 60_000;

const T = {
  ru: {
    kicker: "Моя успеваемость", overall: "Общий уровень", classAvg: "Среднее по классу", gaps: "Мои пробелы",
    noGaps: "Пробелов нет — так держать!", repeat: "Что повторить", trend: "Как менялся мой результат",
    trendHint: "Средний процент по неделям", noTrend: "Пока мало данных для графика.",
    limited: "Слишком много запросов. Попробуйте через минуту.", lang: "Қазақша",
    disabled: "Доступ по личным ссылкам учеников временно приостановлен администратором.",
    privacyTitle: "Личная ссылка с учебными результатами",
    privacyBody: "Не пересылайте эту ссылку посторонним и не публикуйте её в открытых чатах. Если ссылка попала не туда — попросите учителя отозвать её.",
    validUntil: (d: string) => `Ссылка действует до ${d}.`,
    cheerHigh: "Отличная работа! Продолжай в том же духе.", cheerMid: "Хороший результат — осталось подтянуть несколько тем.",
    cheerLow: "Каждая повторённая тема — шаг вперёд. У тебя получится!", declining: "Результаты немного снизились — самое время повторить темы ниже.",
    footer: "Страница показывает только твои результаты. Ссылку выдал учитель.",
    levels: { gap: "пробел", attention: "на грани", ok: "норма", strong: "отлично" },
  },
  kk: {
    kicker: "Менің үлгерімім", overall: "Жалпы деңгей", classAvg: "Сынып бойынша орташа", gaps: "Менің олқылықтарым",
    noGaps: "Олқылық жоқ — осылай жалғастыр!", repeat: "Нені қайталау керек", trend: "Нәтижем қалай өзгерді",
    trendHint: "Апта бойынша орташа пайыз", noTrend: "График үшін дерек әзірге аз.",
    limited: "Сұраныс тым көп. Бір минуттан кейін қайталап көріңіз.", lang: "Русский",
    disabled: "Оқушылардың жеке сілтемелеріне қолжетімділік уақытша тоқтатылды.",
    privacyTitle: "Оқу нәтижелері бар жеке сілтеме",
    privacyBody: "Бұл сілтемені бөтен адамдарға жібермеңіз және ашық чаттарға салмаңыз. Күдік туындаса — мұғалімнен сілтемені қайтарып алуды сұраңыз.",
    validUntil: (d: string) => `Сілтеме ${d} дейін жарамды.`,
    cheerHigh: "Керемет жұмыс! Осылай жалғастыр.", cheerMid: "Жақсы нәтиже — бірнеше тақырыпты пысықтау қалды.",
    cheerLow: "Әр қайталанған тақырып — алға жасалған қадам. Сенің қолыңнан келеді!", declining: "Нәтиже сәл төмендеді — төмендегі тақырыптарды қайталайтын кез.",
    footer: "Бұл бетте тек сенің нәтижелерің көрсетіледі. Сілтемені мұғалім берді.",
    levels: { gap: "олқылық", attention: "шекте", ok: "қалыпты", strong: "өте жақсы" },
  },
} as const;

const BAR: Record<MasteryLevel, string> = {
  gap: "bg-rose-400",
  attention: "bg-amber-400",
  ok: "bg-violet-400",
  strong: "bg-emerald-500",
};

function fmt(pct: number | null): string {
  return pct === null ? "—" : `${Math.round(pct)}%`;
}

function fmtDate(iso: string | null, locale: "ru" | "kk"): string | null {
  if (!iso) return null;
  try {
    return new Intl.DateTimeFormat(locale === "kk" ? "kk-KZ" : "ru-RU", {
      day: "2-digit",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Almaty",
    }).format(new Date(iso));
  } catch {
    return null;
  }
}

function TrendChart({ points, label }: { points: TrendPoint[]; label: string }) {
  const w = 320;
  const h = 110;
  const pad = 12;
  const x = (i: number) => pad + (i * (w - 2 * pad)) / Math.max(1, points.length - 1);
  const y = (pct: number) => h - pad - (Math.max(0, Math.min(100, pct)) * (h - 2 * pad)) / 100;
  const line = points.map((p, i) => `${x(i)},${y(p.pct)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full max-w-md" role="img" aria-label={label}>
      {[0, 50, 100].map((g) => (
        <g key={g}>
          <line x1={pad} x2={w - pad} y1={y(g)} y2={y(g)} className="stroke-border" strokeDasharray="3 4" />
          <text x={0} y={y(g) + 3} className="fill-muted-foreground text-[8px]">{g}</text>
        </g>
      ))}
      <polyline points={line} fill="none" className="stroke-primary" strokeWidth={2.5} strokeLinejoin="round" />
      {points.map((p, i) => (
        <circle key={p.week} cx={x(i)} cy={y(p.pct)} r={3.5} className="fill-primary">
          <title>{`${p.week}: ${Math.round(p.pct)}%`}</title>
        </circle>
      ))}
    </svg>
  );
}

export default async function MyPerformancePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const locale = sp.lang === "kk" ? "kk" : "ru";
  const t = T[locale];
  if (!isWellFormedStudentToken(token) || !isMongoConfigured()) notFound();

  if (await isEmergencyDisabled("studentLinks")) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16">
        <p role="status" className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">
          {t.disabled}
        </p>
      </main>
    );
  }

  const rl = await checkRateLimitAsync(`perf-my:${clientIpFromHeaders(await headers())}`, LOOKUP_LIMIT, LOOKUP_WINDOW_MS);
  if (!rl.ok) {
    return <main className="mx-auto max-w-2xl px-4 py-16"><p role="status" className="text-sm text-muted-foreground">{t.limited}</p></main>;
  }

  const link = await resolveLinkWithMeta(token);
  if (!link) notFound();

  if (link.hasPin) {
    const cookieStore = await cookies();
    const pinCookie = cookieStore.get(PIN_COOKIE_NAME)?.value;
    if (!verifyPinPass(pinCookie, link.tokenHash)) {
      return <StudentLinkPinGate token={token} locale={locale} />;
    }
  }

  const [linkRecords, th] = await Promise.all([listRecords(link.ownerId, { className: link.className }), getThresholds(link.ownerId)]);
  const view = buildStudentView(linkRecords, link.className, link.studentKey, th);
  if (!view) notFound();

  // Фиксируем открытие ссылки (только дата и счётчик, без сохранения IP).
  void recordLinkOpen(link.tokenHash);

  const allWeak = view.subjects.flatMap((s) => s.weak.map((w) => ({ ...w, subject: s.subject })));
  const gaps = allWeak.filter((w) => w.level === "gap");
  const cheer = view.overall === null ? t.cheerMid : view.overall >= 85 ? t.cheerHigh : view.overall >= 60 ? t.cheerMid : t.cheerLow;
  const expiresLabel = fmtDate(link.expiresAt, locale);

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 md:px-6">
      <div
        role="note"
        className="flex items-start gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-foreground"
      >
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <div className="space-y-0.5">
          <p className="font-semibold">{t.privacyTitle}</p>
          <p className="text-muted-foreground">
            {t.privacyBody} {expiresLabel ? t.validUntil(expiresLabel) : ""}
          </p>
        </div>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div>
          <p className="editorial-kicker">{t.kicker}</p>
          <h1 className="editorial-display mt-1 text-3xl">{view.studentName}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{view.className}</p>
        </div>
        <a href={locale === "kk" ? "?" : "?lang=kk"} className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-muted" hrefLang={locale === "kk" ? "ru" : "kk"}>
          {t.lang}
        </a>
      </header>

      <section className="rounded-2xl border border-border bg-surface p-5" aria-labelledby="overall-h">
        <h2 id="overall-h" className="text-sm font-semibold text-muted-foreground">{t.overall}</h2>
        <p className="mt-1 text-5xl font-bold tabular-nums text-primary">{fmt(view.overall)}</p>
        <p className="mt-2 text-sm">{cheer}</p>
        {view.declining && <p className="mt-1 text-sm text-muted-foreground">{t.declining}</p>}
      </section>

      {view.subjects.map((s) => (
        <section key={s.subject} className="rounded-2xl border border-border bg-surface p-5" aria-label={s.subject}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">{s.subject}</h2>
            <p className="text-sm tabular-nums">
              <span className="font-semibold">{fmt(s.overall)}</span>
              <span className="text-muted-foreground"> · {t.classAvg}: {fmt(s.classAvg)}</span>
            </p>
          </div>
          <ul className="mt-4 space-y-2.5">
            {s.topics.map((topic) => (
              <li key={topic.topic} className="text-sm">
                <div className="flex justify-between gap-3">
                  <span>{topic.topic}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{fmt(topic.pct)} · {t.levels[topic.level]}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-muted" aria-hidden="true">
                  <div className={`h-2 rounded-full ${BAR[topic.level]}`} style={{ width: `${Math.max(2, Math.min(100, topic.pct))}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="rounded-2xl border border-border bg-surface p-5" aria-labelledby="gaps-h">
        <h2 id="gaps-h" className="text-lg font-semibold">{t.gaps}</h2>
        {gaps.length ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {gaps.map((g) => (
              <li key={`${g.subject}:${g.topic}`} className="rounded-full bg-rose-50 px-3 py-1 text-sm text-rose-800 dark:bg-rose-950 dark:text-rose-200">
                {g.topic} <span className="tabular-nums">({fmt(g.pct)})</span> · {g.subject}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">{t.noGaps}</p>
        )}
      </section>

      {allWeak.length > 0 && (
        <section className="rounded-2xl border border-border bg-surface p-5" aria-labelledby="repeat-h">
          <h2 id="repeat-h" className="text-lg font-semibold">{t.repeat}</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
            {allWeak.slice(0, 6).map((w) => (
              <li key={`${w.subject}:${w.topic}`}>
                <span className="font-medium">{w.subject}.</span> {adviceFor(w.topic, w.level, locale)}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="rounded-2xl border border-border bg-surface p-5" aria-labelledby="trend-h">
        <h2 id="trend-h" className="text-lg font-semibold">{t.trend}</h2>
        <p className="text-xs text-muted-foreground">{t.trendHint}</p>
        {view.trend.length >= 2 ? <div className="mt-3"><TrendChart points={view.trend} label={t.trend} /></div> : <p className="mt-2 text-sm text-muted-foreground">{t.noTrend}</p>}
      </section>

      <p className="text-center text-xs text-muted-foreground">{t.footer}</p>
    </main>
  );
}
