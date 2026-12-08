"use client";

import { useState } from "react";
import { CheckCircle2, ShieldAlert, Unlock } from "lucide-react";

export interface SafetyIncidentItem {
  id: string;
  user_id: string;
  role: string;
  endpoint: string;
  category: string;
  severity: string;
  score: number;
  factors: Array<{ factor: string; points: number; reason: string }>;
  action_taken: string;
  block_duration_minutes: number;
  status: string;
  snippet_redacted: string;
  created_at: string;
}

export interface SafetyBlockItem {
  id: string;
  user_id: string;
  role: string;
  reason_category: string;
  score: number;
  blocked_until: string;
}

export function SchoolSafetyPanel({
  schoolId,
  initialIncidents,
  initialBlocks,
  canManageBlocks = false,
  locale = "ru",
}: {
  schoolId: string;
  initialIncidents: SafetyIncidentItem[];
  initialBlocks: SafetyBlockItem[];
  canManageBlocks?: boolean;
  locale?: "ru" | "kk";
}) {
  const isKk = locale === "kk";
  const [incidents, setIncidents] = useState(initialIncidents);
  const [blocks, setBlocks] = useState(initialBlocks);
  const [busy, setBusy] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function runAction(payload: Record<string, unknown>, busyKey: string, onSuccess: () => void) {
    setBusy(busyKey);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/school/${encodeURIComponent(schoolId)}/safety`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; ok?: boolean };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error ?? (isKk ? "Әрекетті орындау мүмкін болмады" : "Не удалось выполнить действие"));
        return;
      }
      onSuccess();
      setStatusMsg(isKk ? "Өзгеріс сақталды" : "Изменение сохранено");
    } catch {
      setErrorMsg(isKk ? "Желі қатесі" : "Ошибка сети");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {statusMsg && (
        <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-800 dark:text-emerald-200">
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          {errorMsg}
        </p>
      )}

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-amber-500" />
          <h2 className="text-base font-semibold text-foreground">
            {isKk ? `Белсенді AI-бұғаттаулар (${blocks.length})` : `Активные блокировки AI (${blocks.length})`}
          </h2>
        </div>
        {blocks.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {isKk ? "Қазір бұғатталған қатысушылар жоқ." : "Сейчас заблокированных участников нет."}
          </p>
        ) : (
          <ul className="space-y-2.5">
            {blocks.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3 text-sm">
                <div>
                  <div className="font-medium text-foreground">
                    ID: <span className="font-mono text-xs">{b.user_id}</span> · {b.role}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {b.reason_category} · {isKk ? "балл" : "балл"} {b.score} · {isKk ? "дейін" : "до"}{" "}
                    {new Date(b.blocked_until).toLocaleString(isKk ? "kk-KZ" : "ru-RU")}
                  </div>
                </div>
                {canManageBlocks ? (
                  <button
                    type="button"
                    disabled={busy === `unblock:${b.user_id}`}
                    onClick={() =>
                      void runAction(
                        { action: "unblock", target_user_id: b.user_id, note: "Разблокировано руководством школы" },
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
                    {isKk ? "Бұғаттан шығару" : "Разблокировать AI"}
                  </button>
                ) : (
                  <span className="rounded-lg border border-border px-2.5 py-1 text-xs text-muted-foreground">
                    {isKk ? "Бұғатты тек басшы (директор) аша алады" : "Снятие блокировки доступно руководителю (директору)"}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="mb-4 text-base font-semibold text-foreground">
          {isKk ? "AI қауіпсіздік инциденттері журналы" : "Журнал инцидентов безопасности AI"}
        </h2>
        {incidents.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {isKk ? "Инциденттер тіркелмеген." : "Инциденты пока не зафиксированы."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase text-muted-foreground">
                  <th className="py-2 pr-3">{isKk ? "Уақыты" : "Время"}</th>
                  <th className="py-2 pr-3">{isKk ? "Рөл" : "Роль"}</th>
                  <th className="py-2 pr-3">{isKk ? "Санат" : "Категория"}</th>
                  <th className="py-2 pr-3">{isKk ? "Балл" : "Балл"}</th>
                  <th className="py-2 pr-3">{isKk ? "Факторлар" : "Факторы"}</th>
                  <th className="py-2 pr-3">{isKk ? "Мәртебе" : "Статус"}</th>
                  <th className="py-2 pr-3">{isKk ? "Үзінді" : "Фрагмент"}</th>
                  <th className="py-2">{isKk ? "Әрекет" : "Действие"}</th>
                </tr>
              </thead>
              <tbody>
                {incidents.map((inc) => (
                  <tr key={inc.id} className="border-b border-border/50 align-top">
                    <td className="py-2.5 pr-3 whitespace-nowrap text-xs text-muted-foreground">
                      {new Date(inc.created_at).toLocaleString(isKk ? "kk-KZ" : "ru-RU")}
                    </td>
                    <td className="py-2.5 pr-3 font-medium">{inc.role}</td>
                    <td className="py-2.5 pr-3">{inc.category}</td>
                    <td className="py-2.5 pr-3 font-mono">{inc.score}</td>
                    <td className="py-2.5 pr-3 text-xs text-muted-foreground">
                      {inc.factors.map((f) => `${f.factor}(+${f.points})`).join(", ") || "—"}
                    </td>
                    <td className="py-2.5 pr-3 text-xs font-medium">{inc.status}</td>
                    <td className="py-2.5 pr-3 max-w-xs truncate text-xs text-muted-foreground">{inc.snippet_redacted}</td>
                    <td className="py-2.5">
                      {inc.status === "open" ? (
                        <button
                          type="button"
                          disabled={busy === `resolve:${inc.id}`}
                          onClick={() =>
                            void runAction(
                              { action: "resolve", incident_id: inc.id, note: "Проверено руководством школы" },
                              `resolve:${inc.id}`,
                              () => {
                                setIncidents((prev) =>
                                  prev.map((item) => (item.id === inc.id ? { ...item, status: "reviewed" } : item)),
                                );
                              },
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                          {isKk ? "Қаралды" : "Разобрано"}
                        </button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
