"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Loader2, RefreshCw, ShieldAlert, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { EmergencyControlsState, EmergencySwitchKey, SecurityEventView } from "@/lib/security/emergency";

const SWITCH_ITEMS: Array<{ key: EmergencySwitchKey; title: string; desc: string }> = [
  {
    key: "aiAnalytics",
    title: "AI-аналитика успеваемости",
    desc: "Отключает обращения к внешним LLM из аналитики (автоматически включает безопасный детерминированный fallback).",
  },
  {
    key: "performanceImport",
    title: "Импорт оценок (Excel / офлайн / API v1)",
    desc: "Блокирует новые загрузки оценок и приём данных по API-ключам журналов.",
  },
  {
    key: "performanceExport",
    title: "Экспорт отчётов и данных профиля",
    desc: "Приостанавливает выгрузку Excel/CSV/PDF-отчётов и выгрузку данных аккаунта.",
  },
  {
    key: "studentLinks",
    title: "Личные ссылки учеников (/my/…)",
    desc: "Приостанавливает открытие и выпуск личных ссылок успеваемости по всей платформе.",
  },
];

const EVENT_LABELS: Record<string, string> = {
  auth_login_failed: "Неудачный вход",
  auth_sessions_revoked: "Сброс сессий пользователя",
  api_key_created: "Создан API-ключ",
  api_key_revoked: "Отозван API-ключ",
  api_key_invalid: "Неверный API-ключ (401)",
  student_link_created: "Выпущена ссылка ученика",
  student_link_revoked: "Отозвана ссылка ученика",
  student_link_pin_failed: "Неверный PIN-код ссылки",
  student_links_mass_revoked: "Массовое закрытие ссылок",
  performance_import: "Импорт оценок",
  performance_export: "Выгрузка отчёта",
  profile_export: "Выгрузка данных профиля",
  practice_assigned: "Выдача доп. заданий (подтверждена)",
  emergency_switch_changed: "Изменён аварийный рубильник",
  account_deleted: "Удаление аккаунта (каскадно)",
  ai_output_blocked: "Заблокирован небезопасный ответ ИИ",
};

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("ru-RU", {
      timeZone: "Asia/Almaty",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function EmergencySecurityPanel() {
  const [controls, setControls] = useState<EmergencyControlsState | null>(null);
  const [events, setEvents] = useState<SecurityEventView[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<
    | { kind: "toggle"; key: EmergencySwitchKey; nextValue: boolean; title: string }
    | { kind: "revoke_all_links" }
    | null
  >(null);
  const [reason, setReason] = useState("");

  const fetchPayload = useCallback(async () => {
    const res = await fetch("/api/admin/security/emergency", { cache: "no-store" });
    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      data?: { controls: EmergencyControlsState; events: SecurityEventView[] };
      error?: string;
    } | null;
    if (!res.ok || !json?.ok || !json.data) throw new Error(json?.error ?? "Не удалось загрузить панель безопасности");
    return json.data;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchPayload();
      setControls(data.controls);
      setEvents(data.events);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }, [fetchPayload]);

  useEffect(() => {
    let alive = true;
    fetchPayload()
      .then((data) => {
        if (!alive) return;
        setControls(data.controls);
        setEvents(data.events);
        setError(null);
      })
      .catch((e) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : "Ошибка загрузки");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [fetchPayload]);

  async function applyAction() {
    if (!pendingAction || busy) return;
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      setError("Укажите причину (минимум 3 символа).");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const body =
        pendingAction.kind === "toggle"
          ? { action: "update_controls", controls: { [pendingAction.key]: pendingAction.nextValue }, reason: cleanReason }
          : { action: "revoke_all_student_links", reason: cleanReason };
      const res = await fetch("/api/admin/security/emergency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; data?: { revokedCount?: number }; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error ?? "Операция отклонена");
      setNotice(
        pendingAction.kind === "revoke_all_links"
          ? `Закрыто активных ссылок учеников: ${json.data?.revokedCount ?? 0}.`
          : "Аварийный режим обновлён и записан в журнал.",
      );
      setPendingAction(null);
      setReason("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось выполнить операцию");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-4 rounded-2xl border border-rose-500/35 bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <ShieldAlert className="size-5" aria-hidden="true" />
              <h3 className="text-lg font-bold">Аварийное реагирование (Kill Switches)</h3>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Мгновенная блокировка уязвимых контуров при подозрении на утечку (Шаг 4 регламента инцидентов). Все действия пишутся в журнал без ПДн.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
              <RefreshCw className={`mr-1.5 size-3.5 ${loading ? "animate-spin" : ""}`} /> Обновить
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => {
                setReason("");
                setPendingAction({ kind: "revoke_all_links" });
              }}
            >
              <Unlink className="mr-1.5 size-3.5" /> Закрыть все ссылки учеников
            </Button>
          </div>
        </div>

        {notice && (
          <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
            {error}
          </p>
        )}

        {loading && !controls ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Загрузка состояния контуров…
          </p>
        ) : controls ? (
          <div className="grid gap-3 md:grid-cols-2">
            {SWITCH_ITEMS.map((item) => {
              const disabledNow = controls[item.key];
              const envForced = controls.envForced[item.key];
              return (
                <div
                  key={item.key}
                  className={`flex flex-col justify-between gap-3 rounded-xl border p-4 ${
                    disabledNow ? "border-rose-500/50 bg-rose-500/5" : "border-border bg-background"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{item.title}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          disabledNow
                            ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {disabledNow ? "ОТКЛЮЧЕНО" : "РАБОТАЕТ"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{item.desc}</p>
                    {envForced && (
                      <p className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        <AlertTriangle className="size-3" /> Зафиксировано переменной окружения (env)
                      </p>
                    )}
                  </div>
                  <div>
                    <Button
                      type="button"
                      size="sm"
                      variant={disabledNow ? "outline" : "destructive"}
                      disabled={envForced}
                      onClick={() => {
                        setReason("");
                        setPendingAction({
                          kind: "toggle",
                          key: item.key,
                          nextValue: !disabledNow,
                          title: item.title,
                        });
                      }}
                    >
                      {disabledNow ? "Включить обратно" : "Экстренно отключить"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

        {controls?.updatedAt && (
          <p className="text-[11px] text-muted-foreground">
            Последнее изменение: {fmtTime(controls.updatedAt)} · Причина: {controls.reason || "—"}
          </p>
        )}
      </div>

      <div className="space-y-3 rounded-2xl border border-border bg-surface p-5">
        <div>
          <h3 className="text-lg font-bold">Журнал событий безопасности (без ПДн)</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Неудачные входы, неверные API-ключи, выпуски/отзывы ключей и ссылок, массовые выгрузки, блокировки ответов ИИ и аварийные действия.
          </p>
        </div>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40 uppercase text-muted-foreground">
                <th className="p-2.5">Время (Алматы)</th>
                <th className="p-2.5">Уровень</th>
                <th className="p-2.5">Событие</th>
                <th className="p-2.5">Маршрут</th>
                <th className="p-2.5">Детали (без ПДн)</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev) => (
                <tr key={ev.id} className="border-b border-border last:border-0">
                  <td className="whitespace-nowrap p-2.5 text-muted-foreground">{fmtTime(ev.createdAt)}</td>
                  <td className="p-2.5">
                    <span
                      className={`rounded px-1.5 py-0.5 font-semibold ${
                        ev.severity === "critical"
                          ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          : ev.severity === "warn"
                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {ev.severity}
                    </span>
                  </td>
                  <td className="p-2.5 font-medium">{EVENT_LABELS[ev.eventType] ?? ev.eventType}</td>
                  <td className="p-2.5 font-mono text-muted-foreground">{ev.endpoint ?? "—"}</td>
                  <td className="max-w-xs truncate p-2.5 font-mono text-muted-foreground" title={JSON.stringify(ev.meta)}>
                    {Object.keys(ev.meta).length ? JSON.stringify(ev.meta) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && events.length === 0 && (
            <p className="p-5 text-center text-xs text-muted-foreground">Событий безопасности пока нет.</p>
          )}
        </div>
      </div>

      <Dialog open={!!pendingAction} onOpenChange={(open) => { if (!open && !busy) setPendingAction(null); }}>
        <DialogContent className="max-w-md">
          <DialogTitle>Подтвердите аварийное действие</DialogTitle>
          <DialogDescription>
            {pendingAction?.kind === "revoke_all_links"
              ? "Все активные личные ссылки учеников (/my/…) по всей платформе перестанут открываться немедленно."
              : pendingAction
                ? `${pendingAction.title}: ${pendingAction.nextValue ? "экстренно отключить" : "включить обратно"}.`
                : ""}
          </DialogDescription>
          <label className="block space-y-1 text-xs font-medium">
            <span className="text-muted-foreground">Причина для журнала аудита</span>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Напр.: подозрение на утечку ключа / плановая проверка"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={busy}>Отмена</Button>
            </DialogClose>
            <Button type="button" variant="destructive" disabled={busy} onClick={() => void applyAction()}>
              {busy ? "Применяем…" : "Подтвердить"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
