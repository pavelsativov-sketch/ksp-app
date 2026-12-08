"use client";

import { useState } from "react";
import { Ban, CheckCircle2, ShieldAlert, ShieldPlus, Unlock, UserMinus } from "lucide-react";
import type { SafetyBlockItem, SafetyIncidentItem } from "@/components/school/safety-panel";

export interface PlatformModeratorItem {
  id: string;
  email: string;
  fullName: string | null;
}

export function ModerationClient({
  actorRole,
  initialIncidents,
  initialBlocks,
  initialModerators = [],
}: {
  actorRole: "platform_moderator" | "platform_admin";
  initialIncidents: SafetyIncidentItem[];
  initialBlocks: SafetyBlockItem[];
  initialModerators?: PlatformModeratorItem[];
}) {
  const [incidents, setIncidents] = useState(initialIncidents);
  const [blocks, setBlocks] = useState(initialBlocks);
  const [moderators, setModerators] = useState(initialModerators);
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "reviewed" | "unblocked">("all");
  const [newModId, setNewModId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visibleIncidents =
    statusFilter === "all" ? incidents : incidents.filter((inc) => inc.status === statusFilter);

  async function runModAction(payload: Record<string, unknown>, busyKey: string, onSuccess: (data: Record<string, unknown>) => void) {
    setBusy(busyKey);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/moderation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok || !data.ok) {
        setError(typeof data.error === "string" ? data.error : "Не удалось выполнить действие модерации");
        return;
      }
      onSuccess(data);
      setNotice("Действие модерации выполнено и записано в аудит.");
    } catch {
      setError("Ошибка сети.");
    } finally {
      setBusy(null);
    }
  }

  async function toggleModerator(targetUserId: string, enabled: boolean) {
    setBusy(`mod:${targetUserId}`);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/moderators", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: targetUserId.trim(), enabled }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Не удалось обновить роль модератора");
        return;
      }
      if (enabled) {
        setNewModId("");
        const listRes = await fetch("/api/admin/moderators", { cache: "no-store" });
        if (listRes.ok) {
          const listData = (await listRes.json()) as { moderators?: PlatformModeratorItem[] };
          if (listData.moderators) setModerators(listData.moderators);
        }
      } else {
        setModerators((prev) => prev.filter((m) => m.id !== targetUserId));
      }
      setNotice(enabled ? "Модератор Платформы назначен." : "Права Модератора Платформы отозваны.");
    } catch {
      setError("Ошибка сети.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {notice && (
        <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-800 dark:text-emerald-200">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          {error}
        </p>
      )}

      {/* Активные блокировки */}
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-amber-500" />
          <h2 className="text-base font-semibold text-foreground">Активные блокировки AI ({blocks.length})</h2>
        </div>
        {blocks.length === 0 ? (
          <p className="text-sm text-muted-foreground">Активных блокировок нет.</p>
        ) : (
          <ul className="space-y-2.5">
            {blocks.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3 text-sm">
                <div>
                  <div className="font-medium">
                    User: <span className="font-mono text-xs">{b.user_id}</span> · {b.role}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Причина: {b.reason_category} · балл {b.score} · до {new Date(b.blocked_until).toLocaleString("ru-RU")}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy === `unblock:${b.user_id}`}
                  onClick={() =>
                    void runModAction(
                      { action: "unblock", target_user_id: b.user_id, note: "Снято модератором платформы" },
                      `unblock:${b.user_id}`,
                      () => {
                        setBlocks((prev) => prev.filter((item) => item.user_id !== b.user_id));
                        setIncidents((prev) =>
                          prev.map((inc) => (inc.user_id === b.user_id && inc.status === "open" ? { ...inc, status: "unblocked" } : inc)),
                        );
                      },
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  Разблокировать AI
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Очередь инцидентов */}
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-foreground">Инциденты безопасности AI ({visibleIncidents.length})</h2>
          <div className="flex gap-1.5 text-xs">
            {(["all", "open", "reviewed", "unblocked"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  statusFilter === tab ? "bg-primary text-primary-foreground" : "border border-border bg-background text-muted-foreground hover:bg-muted"
                }`}
              >
                {tab === "all" ? "Все" : tab === "open" ? "Открытые" : tab === "reviewed" ? "Разобранные" : "Разблокированные"}
              </button>
            ))}
          </div>
        </div>
        {visibleIncidents.length === 0 ? (
          <p className="text-sm text-muted-foreground">Инцидентов по выбранному фильтру нет.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase text-muted-foreground">
                  <th className="py-2 pr-3">Время</th>
                  <th className="py-2 pr-3">Роль</th>
                  <th className="py-2 pr-3">Категория</th>
                  <th className="py-2 pr-3">Балл</th>
                  <th className="py-2 pr-3">Действие</th>
                  <th className="py-2 pr-3">Статус</th>
                  <th className="py-2 pr-3">Фрагмент</th>
                  <th className="py-2">Управление</th>
                </tr>
              </thead>
              <tbody>
                {visibleIncidents.map((inc) => (
                  <tr key={inc.id} className="border-b border-border/50 align-top">
                    <td className="py-2.5 pr-3 whitespace-nowrap text-xs text-muted-foreground">
                      {new Date(inc.created_at).toLocaleString("ru-RU")}
                    </td>
                    <td className="py-2.5 pr-3 font-medium">{inc.role}</td>
                    <td className="py-2.5 pr-3">{inc.category}</td>
                    <td className="py-2.5 pr-3 font-mono">{inc.score}</td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      {inc.action_taken === "temp_block"
                        ? `Блок ${inc.block_duration_minutes} мин`
                        : inc.action_taken === "output_filtered"
                          ? "Фильтр ответа"
                          : "Предупреждение"}
                    </td>
                    <td className="py-2.5 pr-3 text-xs font-medium">{inc.status}</td>
                    <td className="py-2.5 pr-3 text-xs text-muted-foreground max-w-xs truncate">{inc.snippet_redacted}</td>
                    <td className="py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        {inc.status === "open" && (
                          <button
                            type="button"
                            disabled={busy === `resolve:${inc.id}`}
                            onClick={() =>
                              void runModAction(
                                { action: "resolve", incident_id: inc.id, note: "Проверено модератором" },
                                `resolve:${inc.id}`,
                                () => {
                                  setIncidents((prev) =>
                                    prev.map((item) => (item.id === inc.id ? { ...item, status: "reviewed" } : item)),
                                  );
                                },
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs font-medium hover:bg-muted disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                            Разобрано
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy === `block:${inc.user_id}`}
                          onClick={() =>
                            void runModAction(
                              { action: "manual_block", target_user_id: inc.user_id, duration_minutes: 120, note: "Ручная блокировка модератором (2ч)" },
                              `block:${inc.user_id}`,
                              (data) => {
                                const until = typeof data.blockedUntil === "string" ? data.blockedUntil : new Date(Date.now() + 120 * 60_000).toISOString();
                                setBlocks((prev) => [
                                  { id: `manual-${inc.user_id}`, user_id: inc.user_id, role: inc.role, reason_category: inc.category, score: 8, blocked_until: until },
                                  ...prev.filter((b) => b.user_id !== inc.user_id),
                                ]);
                              },
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-500/20 dark:text-amber-200 disabled:opacity-50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Блок 2ч
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Назначение Модераторов Платформы — только для platform_admin */}
      {actorRole === "platform_admin" && (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <ShieldPlus className="h-5 w-5 text-primary" />
            <h2 className="text-base font-semibold text-foreground">Модераторы Платформы ({moderators.length})</h2>
          </div>
          <form
            className="mb-4 flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (newModId.trim()) void toggleModerator(newModId.trim(), true);
            }}
          >
            <input
              type="text"
              value={newModId}
              onChange={(e) => setNewModId(e.target.value)}
              placeholder="Mongo ObjectId пользователя (24 hex-символа)"
              className="min-h-10 flex-1 rounded-lg border border-input bg-background px-3 font-mono text-sm"
            />
            <button
              type="submit"
              disabled={!newModId.trim() || busy === `mod:${newModId.trim()}`}
              className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
            >
              Назначить модератором
            </button>
          </form>
          {moderators.length === 0 ? (
            <p className="text-sm text-muted-foreground">В базе пока нет назначенных модераторов (активны только ID из переменных окружения).</p>
          ) : (
            <ul className="space-y-2">
              {moderators.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm">
                  <div>
                    <span className="font-medium">{m.fullName || m.email}</span>
                    <span className="ml-2 font-mono text-xs text-muted-foreground">{m.id}</span>
                  </div>
                  <button
                    type="button"
                    disabled={busy === `mod:${m.id}`}
                    onClick={() => void toggleModerator(m.id, false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-destructive/40 px-2.5 py-1 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                    Снять права
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
