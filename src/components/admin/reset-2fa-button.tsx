"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import s from "./admin.module.css";

/** «Сбросить 2FA»: пользователь потерял телефон и резервные коды. Действие пишется в журнал. */
export function Reset2faButton({ userId, email }: { userId: string; email: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function apply() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/2fa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reason.trim() ? { reason: reason.trim() } : {}),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; data?: { hadBinding?: boolean } } | null;
      if (res.ok && json?.ok) {
        setStatus({
          ok: true,
          text: json.data?.hadBinding
            ? "2FA сброшена, сессии пользователя закрыты. При входе он заново отсканирует QR-код."
            : "Привязки 2FA не было; сессии пользователя закрыты.",
        });
        router.refresh();
      } else {
        setStatus({ ok: false, text: json?.error ?? "Не удалось сбросить 2FA." });
      }
    } catch {
      setStatus({ ok: false, text: "Ответ не получен. Проверьте журнал перед повтором." });
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }

  return (
    <>
      <Button type="button" variant="destructive" onClick={() => { setStatus(null); setOpen(true); }}>
        <ShieldOff className="size-4" />
        Сбросить 2FA
      </Button>
      <Dialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }}>
        <DialogContent className={s.dialog}>
          <DialogTitle className="text-lg font-bold">Сбросить двухфакторную защиту?</DialogTitle>
          <DialogDescription>
            {email}: привязка аутентификатора и резервные коды будут удалены, все сессии закрыты.
            Сбрасывайте только после проверки личности (звонок, директор школы).
          </DialogDescription>
          <label className={s.field}>
            Причина для журнала
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={300}
              className={`${s.input} w-full`}
              placeholder="Потерян телефон, личность подтверждена по звонку"
            />
          </label>
          <div className={s.actions}>
            <DialogClose asChild><Button variant="outline" disabled={busy}>Отмена</Button></DialogClose>
            <Button variant="destructive" disabled={busy} onClick={() => void apply()}>
              {busy ? "Сбрасываем…" : "Сбросить 2FA"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {status && <p role={status.ok ? "status" : "alert"} className={status.ok ? s.ok : s.error}>{status.text}</p>}
    </>
  );
}
