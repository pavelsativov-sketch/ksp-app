"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { BookOpen, Bot, Inbox, LayoutDashboard, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AdminFeedbackRow } from "@/components/admin/feedback-inbox";
import type { AdminOverview } from "@/lib/admin/users";
import type { AdminControlCenterExtras } from "@/lib/admin/control-center";
import type { HiddenPlanItem, ModerationQueueItem } from "@/lib/moderation";
import type { DashboardData } from "./tabs/shared";

// Каждая вкладка — отдельный чанк: в бандл попадает только открытая.
function TabLoading() {
  return <div className="h-64 animate-pulse rounded-2xl border border-border bg-surface" aria-busy="true" />;
}
const OverviewTab = dynamic(() => import("./tabs/overview-tab").then((m) => m.OverviewTab), { loading: TabLoading });
const UsersTab = dynamic(() => import("./tabs/users-tab").then((m) => m.UsersTab), { loading: TabLoading });
const AiTab = dynamic(() => import("./tabs/ai-tab").then((m) => m.AiTab), { loading: TabLoading });
const ContentTab = dynamic(() => import("./tabs/content-tab").then((m) => m.ContentTab), { loading: TabLoading });
const AuditTab = dynamic(() => import("./tabs/audit-tab").then((m) => m.AuditTab), { loading: TabLoading });
const FeedbackInbox = dynamic(() => import("@/components/admin/feedback-inbox").then((m) => m.FeedbackInbox), { loading: TabLoading });

export type AdminTabId =
  | "overview"
  | "inbox"
  | "users"
  | "ai"
  | "content"
  | "audit";

interface AdminShellProps {
  initialTab: AdminTabId;
  data: DashboardData;
  overview: AdminOverview | null;
  feedbackRows: AdminFeedbackRow[];
  queue: ModerationQueueItem[];
  hiddenPlans: HiddenPlanItem[];
  extras: AdminControlCenterExtras;
}

export function AdminShell({
  initialTab,
  data,
  overview,
  feedbackRows,
  queue,
  hiddenPlans,
  extras,
}: AdminShellProps) {
  const [tab, setTab] = useState<AdminTabId>(initialTab);

  const newFeedbackCount = feedbackRows.filter((f) => f.status === "new").length;
  const configuredEnvCount = extras.envStatuses.filter((e) => e.configured).length;
  const aiSuccessRate =
    data.stats.requests > 0
      ? Math.round(((data.stats.requests - data.stats.errors) / data.stats.requests) * 100)
      : 100;

  function switchTab(next: AdminTabId) {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url.toString());
  }

  const navItems: Array<{
    id: AdminTabId;
    label: string;
    sub: string;
    icon: React.ReactNode;
    badge?: number;
    badgeTone?: "amber" | "rose" | "muted";
  }> = [
    {
      id: "overview",
      label: "Дашборд",
      sub: "Сводка и графики",
      icon: <LayoutDashboard className="size-4" />,
    },
    {
      id: "inbox",
      label: "Заявки и поддержка",
      sub: "Школы, поддержка, сброс пароля",
      icon: <Inbox className="size-4" />,
      badge: newFeedbackCount > 0 ? newFeedbackCount : feedbackRows.length,
      badgeTone: newFeedbackCount > 0 ? "amber" : "muted",
    },
    {
      id: "users",
      label: "Пользователи",
      sub: "Поиск, расход, доступ",
      icon: <Users className="size-4" />,
      badge: data.stats.totalUsers,
      badgeTone: "muted",
    },
    {
      id: "ai",
      label: "ИИ и система",
      sub: `${configuredEnvCount}/${extras.envStatuses.length} ключей активны`,
      icon: <Bot className="size-4" />,
    },
    {
      id: "content",
      label: "Уроки и школы",
      sub: "Библиотека и модерация",
      icon: <BookOpen className="size-4" />,
      badge: queue.length > 0 ? queue.length : undefined,
      badgeTone: "rose",
    },
    {
      id: "audit",
      label: "Аудит и трафик",
      sub: "Журнал действий и визиты",
      icon: <ShieldCheck className="size-4" />,
    },
  ];

  return (
    <div className="mx-auto max-w-[1480px] px-4 py-6 md:px-6 lg:py-8">
      {/* Верхняя шапка центра управления */}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-5 py-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
            <ShieldCheck className="size-4" />
            Mekty · Центр управления платформой
          </div>
          <h1 className="editorial-display mt-1 text-2xl sm:text-3xl">Админ-панель</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-semibold text-emerald-700 dark:text-emerald-300">
            <span className="size-2 rounded-full bg-emerald-500" />
            ИИ-успешность: {aiSuccessRate}%
          </span>
          <span className="rounded-full border border-border bg-muted/60 px-3 py-1 font-medium text-muted-foreground">
            Время: Алматы / Астана (UTC+5)
          </span>
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard">На сайт →</Link>
          </Button>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* Боковая навигация */}
        <aside className="space-y-3">
          <nav
            aria-label="Разделы админ-панели"
            className="flex gap-1.5 overflow-x-auto rounded-2xl border border-border bg-surface p-2 lg:flex-col lg:overflow-visible"
          >
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  className={`flex shrink-0 items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-all lg:w-full ${
                    active
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-foreground hover:bg-muted"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={active ? "text-primary-foreground" : "text-primary"}>
                      {item.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">{item.label}</div>
                      <div
                        className={`hidden truncate text-[11px] lg:block ${
                          active ? "text-primary-foreground/80" : "text-muted-foreground"
                        }`}
                      >
                        {item.sub}
                      </div>
                    </div>
                  </div>
                  {item.badge !== undefined && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
                        active
                          ? "bg-white/20 text-white"
                          : item.badgeTone === "amber"
                            ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                            : item.badgeTone === "rose"
                              ? "bg-rose-500/20 text-rose-700 dark:text-rose-300"
                              : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Мини-памятка администратора на десктопе */}
          <div className="hidden rounded-2xl border border-border bg-surface p-4 text-xs text-muted-foreground lg:block space-y-2">
            <div className="font-semibold text-foreground">Быстрая шпаргалка</div>
            <p>• Заявки школ и обращения в поддержку попадают во вкладку <b>«Заявки и поддержка»</b>.</p>
            <p>• Ссылку сброса пароля можно скопировать прямо из строки пользователя или карточки обращения.</p>
            <p>• В разделе <b>«ИИ и система»</b> виден статус всех подключённых API-ключей и скорость каждой модели.</p>
          </div>
        </aside>

        {/* Рабочая область выбранной вкладки */}
        <main className="min-w-0 space-y-6">
          {/* ==================== 1. ДАШБОРД ==================== */}
          {tab === "overview" && (
            <OverviewTab
              data={data}
              overview={overview}
              extras={extras}
              queue={queue}
              feedbackRows={feedbackRows}
              newFeedbackCount={newFeedbackCount}
              aiSuccessRate={aiSuccessRate}
              switchTab={switchTab}
            />
          )}

          {/* ==================== 2. ЗАЯВКИ И ПОДДЕРЖКА ==================== */}
          {tab === "inbox" && (
            <section className="space-y-4">
              <div className="rounded-2xl border border-border bg-surface p-5">
                <h2 className="text-xl font-bold">
                  Заявки на подключение школ и обращения в поддержку
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Из карточки обращения можно сразу скопировать одноразовую ссылку сброса пароля для учителя.
                </p>
              </div>
              <FeedbackInbox initialItems={feedbackRows} />
            </section>
          )}

          {/* ==================== 3. ПОЛЬЗОВАТЕЛИ ==================== */}
          {tab === "users" && <UsersTab data={data} />}

          {/* ==================== 4. ИИ И СИСТЕМА ==================== */}
          {tab === "ai" && <AiTab extras={extras} />}

          {/* ==================== 5. УРОКИ, МОДЕРАЦИЯ И ШКОЛЫ ==================== */}
          {tab === "content" && <ContentTab extras={extras} queue={queue} hiddenPlans={hiddenPlans} />}

          {/* ==================== 6. АУДИТ И ТРАФИК ==================== */}
          {tab === "audit" && <AuditTab extras={extras} />}
        </main>
      </div>
    </div>
  );
}
