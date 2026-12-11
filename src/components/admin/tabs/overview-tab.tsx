"use client";

import { Button } from "@/components/ui/button";
import { Activity, AlertCircle, BarChart3, BookOpen, Bot, Inbox, School, Users } from "lucide-react";
import type { AdminOverview, DailyPoint } from "@/lib/admin/users";
import type { AdminControlCenterExtras } from "@/lib/admin/control-center";
import type { ModerationQueueItem } from "@/lib/moderation";
import type { AdminFeedbackRow } from "@/components/admin/feedback-inbox";
import { fmtNum, type DashboardData } from "./shared";
import type { AdminTabId } from "../admin-shell";

function DailyTrendChart({ daily }: { daily: DailyPoint[] }) {
  const width = 760;
  const height = 210;
  const pad = 28;
  const series = [
    { key: "users" as const, label: "Новые учителя", color: "#6366f1" },
    { key: "plans" as const, label: "Создано уроков (КСП)", color: "#10b981" },
    { key: "generations" as const, label: "AI-генерации", color: "#f59e0b" },
  ];
  const max = Math.max(1, ...daily.flatMap((d) => series.map((s) => d[s.key])));
  const x = (i: number) => pad + (i * (width - pad * 2)) / Math.max(1, daily.length - 1);
  const y = (v: number) => height - pad - (v / max) * (height - pad * 2);

  return (
    <div className="space-y-3">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full overflow-visible"
        role="img"
        aria-label="Динамика платформы за 30 дней"
      >
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line
              x1={pad}
              x2={width - pad}
              y1={y(max * t)}
              y2={y(max * t)}
              stroke="var(--border)"
              strokeDasharray={t ? "4 4" : undefined}
            />
            <text x={2} y={y(max * t) + 4} fontSize="11" fill="var(--muted-foreground)">
              {Math.round(max * t)}
            </text>
          </g>
        ))}
        {series.map((s) => (
          <polyline
            key={s.key}
            fill="none"
            stroke={s.color}
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={daily.map((d, i) => `${x(i)},${y(d[s.key])}`).join(" ")}
          />
        ))}
        {daily.map((d, i) => (
          <rect
            key={d.day}
            x={x(i) - 6}
            y={pad}
            width={12}
            height={height - pad * 2}
            fill="transparent"
          >
            <title>{`${d.day}: учителей +${d.users}, уроков +${d.plans}, AI-генераций ${d.generations}`}</title>
          </rect>
        ))}
      </svg>
      <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-muted-foreground">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
        <span className="ml-auto tabular-nums">
          {daily[0]?.day} — {daily[daily.length - 1]?.day}
        </span>
      </div>
    </div>
  );
}

export function OverviewTab({
  data,
  overview,
  extras,
  queue,
  feedbackRows,
  newFeedbackCount,
  aiSuccessRate,
  switchTab,
}: {
  data: DashboardData;
  overview: AdminOverview | null;
  extras: AdminControlCenterExtras;
  queue: ModerationQueueItem[];
  feedbackRows: AdminFeedbackRow[];
  newFeedbackCount: number;
  aiSuccessRate: number;
  switchTab: (next: AdminTabId) => void;
}) {
  return (
    <div className="space-y-6">
      {(newFeedbackCount > 0 || queue.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          <div className="flex items-center gap-2.5 font-medium">
            <AlertCircle className="size-5 shrink-0 text-amber-600" />
            <span>
              Требуют внимания:{" "}
              {newFeedbackCount > 0 && <b>{newFeedbackCount} новых заявок/обращений</b>}
              {newFeedbackCount > 0 && queue.length > 0 && " и "}
              {queue.length > 0 && <b>{queue.length} жалоб в модерации</b>}
            </span>
          </div>
          <div className="flex gap-2">
            {newFeedbackCount > 0 && (
              <Button size="sm" onClick={() => switchTab("inbox")}>
                Открыть заявки ({newFeedbackCount})
              </Button>
            )}
            {queue.length > 0 && (
              <Button size="sm" variant="outline" onClick={() => switchTab("content")}>
                Модерация ({queue.length})
              </Button>
            )}
          </div>
        </div>
      )}

      {/* 8 чистых сводных KPI карточек без дублей */}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Всего учителей</span>
            <Users className="size-4 text-primary" />
          </div>
          <div className="mt-2 text-3xl font-bold tabular-nums">
            {fmtNum(data.stats.totalUsers)}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            +{fmtNum(overview?.newUsers7 ?? 0)} за 7 дн. · активных:{" "}
            {fmtNum(overview?.activeUsers7 ?? 0)}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>AI-генерации ({data.stats.month})</span>
            <Bot className="size-4 text-primary" />
          </div>
          <div className="mt-2 text-3xl font-bold tabular-nums">
            {fmtNum(data.stats.generations)}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            КСП за месяц · иллюстраций: {fmtNum(data.stats.images)}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Создано уроков (КСП)</span>
            <BookOpen className="size-4 text-primary" />
          </div>
          <div className="mt-2 text-3xl font-bold tabular-nums">
            {fmtNum(extras.counts.totalPlans)}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            В этом месяце: {fmtNum(data.stats.generations)} · публичных:{" "}
            {fmtNum(extras.counts.publicPlans)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => switchTab("inbox")}
          className="rounded-2xl border border-border bg-surface p-4 text-left shadow-sm transition-colors hover:border-primary/50"
        >
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Заявки и обращения</span>
            <Inbox className="size-4 text-primary" />
          </div>
          <div className="mt-2 text-3xl font-bold tabular-nums">
            {fmtNum(newFeedbackCount)}{" "}
            <span className="text-base font-normal text-muted-foreground">новых</span>
          </div>
          <p className="mt-1 text-xs text-primary underline">
            Всего в базе: {fmtNum(feedbackRows.length)} → открыть
          </p>
        </button>

        <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Запросы к ИИ ({data.stats.month})</span>
            <Activity className="size-4 text-primary" />
          </div>
          <div className="mt-2 text-3xl font-bold tabular-nums">
            {fmtNum(data.stats.requests)}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Успешно {aiSuccessRate}% · ср. ответ {(data.stats.avgDuration / 1000).toFixed(1)} с
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>СОР/СОЧ и документы завуча</span>
            <BarChart3 className="size-4 text-primary" />
          </div>
          <div className="mt-2 text-3xl font-bold tabular-nums">
            {fmtNum(extras.counts.sorSochCount + extras.counts.schoolDocsCount)}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            СОР/СОЧ: {fmtNum(extras.counts.sorSochCount)} · ИОМ/ВШК/хар-ки:{" "}
            {fmtNum(extras.counts.schoolDocsCount)}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Ученики и выданные ДЗ</span>
            <Users className="size-4 text-primary" />
          </div>
          <div className="mt-2 text-3xl font-bold tabular-nums">
            {fmtNum(extras.counts.journalStudentsCount)}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            В электронных журналах · выдач ДЗ: {fmtNum(extras.counts.assignmentsCount)}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Школы</span>
            <School className="size-4 text-primary" />
          </div>
          <div className="mt-2 text-3xl font-bold tabular-nums">
            {fmtNum(extras.schools.length)}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Подключено к платформе
          </p>
        </div>
      </div>

      {/* График активности за 30 дней */}
      {overview && (
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">Динамика за последние 30 дней</h2>
              <p className="text-xs text-muted-foreground">
                Регистрации педагогов, новые КСП и вызовы генерации по дням
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => switchTab("ai")}>
                <Bot className="size-4" /> Проверить ИИ-ключи
              </Button>
            </div>
          </div>
          <DailyTrendChart daily={overview.daily} />
        </div>
      )}
    </div>
  );
}
