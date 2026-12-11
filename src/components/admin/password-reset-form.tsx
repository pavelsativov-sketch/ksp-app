"use client";

import { useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { createPasswordResetLinkAction } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";

export function AdminPasswordResetForm() {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<{ email: string; resetUrl: string; expiresAt: string } | null>(null);

  return (
    <div className="space-y-4 rounded-xl border border-border p-5">
      <h3 className="text-lg font-semibold">Одноразовая ссылка сброса пароля</h3>
      <p className="text-sm text-muted-foreground">
        Создаёт защищённую одноразовую ссылку (действует 2 часа) для отправки учителю в WhatsApp, Telegram или по почте.
      </p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy.current) return;
          const form = new FormData(event.currentTarget);
          busy.current = true;
          setPending(true);
          setError("");
          setResult(null);
          try {
            const res = await createPasswordResetLinkAction({ email: form.get("email") });
            if (res.ok) {
              setResult({ email: res.email, resetUrl: res.resetUrl, expiresAt: res.expiresAt });
            } else {
              setError(res.error);
            }
          } catch {
            setError("Не удалось создать ссылку сброса.");
          } finally {
            busy.current = false;
            setPending(false);
          }
        }}
      >
        <label className="grid gap-1 text-sm">
          Email пользователя
          <input
            name="email"
            type="email"
            required
            maxLength={200}
            disabled={pending}
            placeholder="teacher@school.kz"
            className="w-72 max-w-full rounded-md border border-border bg-background p-2"
          />
        </label>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Генерация…" : "Создать ссылку сброса"}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {result && (
        <div className="space-y-2 rounded-md border border-border bg-muted p-3 text-xs">
          <p className="font-medium">
            Ссылка для {result.email} (до {new Date(result.expiresAt).toLocaleTimeString("ru-RU")}):
          </p>
          <input
            readOnly
            value={result.resetUrl}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded border border-border bg-background p-2 font-mono text-xs"
          />
          <Button
            type="button"
            size="sm"
            onClick={() => {
              void navigator.clipboard.writeText(result.resetUrl);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copied ? "Скопировано!" : "Скопировать ссылку"}
          </Button>
        </div>
      )}
    </div>
  );
}
