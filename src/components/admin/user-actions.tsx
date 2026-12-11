"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import s from "./admin.module.css";

interface Pending { summary: string; url: string; body: Record<string, unknown>; destructive?: boolean }

/** Любое действие сначала показывает диалог подтверждения, затем POST в админ-API. */
function useConfirmedPost() {
  const router = useRouter();
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const apply = async () => {
    if (!pending || busy) return;
    setBusy(true);
    try {
      const response = await fetch(pending.url, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pending.body),
      });
      const json = await response.json().catch(() => null) as { ok?: boolean; error?: string } | null;
      if (response.ok && json?.ok) {
        setStatus({ ok: true, text: "Готово. Изменение записано в журнал." });
        router.refresh();
      } else {
        setStatus({ ok: false, text: json?.error ?? "Не удалось применить изменение." });
      }
    } catch {
      setStatus({ ok: false, text: "Ответ не получен. Обновите страницу и проверьте журнал перед повтором." });
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  const dialog = <Dialog open={!!pending} onOpenChange={(open) => { if (!open && !busy) setPending(null); }}>
    <DialogContent className={s.dialog}>
      <DialogTitle className="text-lg font-bold">Подтвердите действие</DialogTitle>
      <DialogDescription>{pending?.summary}</DialogDescription>
      <div className={s.actions}>
        <DialogClose asChild><Button variant="outline" disabled={busy}>Отмена</Button></DialogClose>
        <Button variant={pending?.destructive ? "destructive" : "default"} disabled={busy} onClick={apply}>{busy ? "Применяем…" : "Применить"}</Button>
      </div>
    </DialogContent>
  </Dialog>;

  const message = status && <p role={status.ok ? "status" : "alert"} className={status.ok ? s.ok : s.error}>{status.text}</p>;
  return { ask: (next: Pending) => { setStatus(null); setPending(next); }, dialog, message };
}

/** Аварийные действия по конкретному пользователю (Шаг 4): сброс сессий, отзыв ключей и ссылок учеников. */
export function UserEmergencyActions({ userId, email }: { userId: string; email: string }) {
  const { ask, dialog, message } = useConfirmedPost();
  const [reason, setReason] = useState("Реагирование на инцидент безопасности");
  const url = "/api/admin/security/emergency";
  const cleanReason = () => (reason.trim().length >= 3 ? reason.trim() : "Реагирование на инцидент безопасности");

  return (
    <div className="space-y-3">
      <label className={s.field}>
        Причина для журнала безопасности
        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={240}
          className={`${s.input} w-full`}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="destructive"
          onClick={() =>
            ask({
              summary: `${email}: принудительно завершить все активные сессии (сброс session_version).`,
              url,
              body: { action: "revoke_sessions", targetUserId: userId, reason: cleanReason() },
              destructive: true,
            })
          }
        >
          Сбросить все сессии
        </Button>
        <Button
          type="button"
          variant="destructive"
          onClick={() =>
            ask({
              summary: `${email}: отозвать все API-ключи внешних электронных журналов.`,
              url,
              body: { action: "revoke_api_keys", targetUserId: userId, reason: cleanReason() },
              destructive: true,
            })
          }
        >
          Отозвать все API-ключи
        </Button>
        <Button
          type="button"
          variant="destructive"
          onClick={() =>
            ask({
              summary: `${email}: мгновенно закрыть все личные ссылки учеников (/my/…).`,
              url,
              body: { action: "revoke_student_links", targetUserId: userId, reason: cleanReason() },
              destructive: true,
            })
          }
        >
          Закрыть все ссылки учеников
        </Button>
      </div>
      {message}
      {dialog}
    </div>
  );
}
