"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";

export function StudentLinkPinGate({ token, locale }: { token: string; locale: "ru" | "kk" }) {
  const isKk = locale === "kk";
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(pin.trim())) {
      setError(isKk ? "4–6 саннан тұратын PIN-код енгізіңіз" : "Введите PIN-код из 4–6 цифр");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/my/${encodeURIComponent(token)}/pin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pin.trim() }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) {
        setError(json?.error ?? (isKk ? "PIN-код қате" : "Неверный PIN-код"));
        return;
      }
      window.location.reload();
    } catch {
      setError(isKk ? "Желі қатесі. Қайталап көріңіз." : "Ошибка сети. Попробуйте ещё раз.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md items-center px-4 py-12">
      <section className="w-full space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-card">
        <div className="flex items-center gap-2 text-primary">
          <Lock className="size-5" aria-hidden="true" />
          <p className="text-xs font-semibold uppercase tracking-wide">
            {isKk ? "Қорғалған жеке бет" : "Защищённая личная страница"}
          </p>
        </div>
        <h1 className="editorial-display text-2xl">
          {isKk ? "PIN-кодты енгізіңіз" : "Введите PIN-код"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {isKk
            ? "Мұғалім оқу нәтижелерін қорғау үшін PIN-код орнатты. Кодты мұғалімнен алыңыз."
            : "Учитель защитил результаты ученика PIN-кодом. Введите код, который передал учитель."}
        </p>
        <form onSubmit={submit} className="space-y-3">
          <input
            type="password"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{4,6}"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="••••"
            aria-label="PIN"
            className="w-full rounded-xl border border-border bg-background px-4 py-3 text-center font-mono text-2xl tracking-[0.4em]"
            disabled={busy}
          />
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? (isKk ? "Тексеру…" : "Проверяем…") : isKk ? "Нәтижелерді ашу" : "Открыть результаты"}
          </Button>
        </form>
      </section>
    </main>
  );
}
