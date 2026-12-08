"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Link2, Lock, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import type { StudentLinkStatus } from "@/lib/performance/student-links";

const COPY = {
  ru: {
    requestFailed: "Ошибка запроса",
    failed: "Ошибка",
    confirmRevoke: (name: string) => `Отозвать ссылку ученика ${name}? Старая ссылка перестанет открываться.`,
    copyFailed: "Не удалось скопировать — выделите ссылку и скопируйте вручную.",
    newLink: "Перевыпустить ссылку",
    link: "Ссылка для ученика",
    revoke: "Отозвать ссылку",
    hint: (name: string) => `Отправьте ученику или родителю. По ссылке видны только результаты: ${name}. Ссылка показывается один раз — сохраните её.`,
    copied: "Скопировано",
    copy: "Копировать",
    revoked: "Ссылка отозвана.",
    ttlLabel: "Срок действия",
    days: (n: number) => `${n} дн.`,
    pinLabel: "PIN-код (необязательно, 4–6 цифр)",
    pinPlaceholder: "Напр. 4821",
    genPin: "Сгенерировать",
    activeUntil: (d: string) => `Активна до ${d}`,
    expiredLabel: "Срок истёк — перевыпустите ссылку",
    lastOpened: (d: string, n: number) => `Последнее открытие: ${d} (всего: ${n})`,
    neverOpened: "Ещё не открывалась",
    pinProtected: "Защищена PIN-кодом",
    pinNotice: (pin: string) => `Передайте PIN-код отдельно от ссылки: ${pin}`,
  },
  kk: {
    requestFailed: "Сұрау қатесі",
    failed: "Қате",
    confirmRevoke: (name: string) => `${name} оқушысының сілтемесін қайтарып аласыз ба? Ескі сілтеме енді ашылмайды.`,
    copyFailed: "Көшіру мүмкін болмады — сілтемені белгілеп, қолмен көшіріңіз.",
    newLink: "Сілтемені жаңарту",
    link: "Оқушыға сілтеме",
    revoke: "Сілтемені қайтарып алу",
    hint: (name: string) => `Оқушыға немесе ата-анаға жіберіңіз. Сілтеме бойынша тек мына нәтижелер көрінеді: ${name}. Сілтеме бір рет көрсетіледі — сақтап қойыңыз.`,
    copied: "Көшірілді",
    copy: "Көшіру",
    revoked: "Сілтеме қайтарып алынды.",
    ttlLabel: "Жарамдылық мерзімі",
    days: (n: number) => `${n} күн`,
    pinLabel: "PIN-код (міндетті емес, 4–6 сан)",
    pinPlaceholder: "Мыс. 4821",
    genPin: "Құру",
    activeUntil: (d: string) => `${d} дейін белсенді`,
    expiredLabel: "Мерзімі өткен — жаңа сілтеме шығарыңыз",
    lastOpened: (d: string, n: number) => `Соңғы ашылуы: ${d} (барлығы: ${n})`,
    neverOpened: "Әлі ашылмаған",
    pinProtected: "PIN-кодпен қорғалған",
    pinNotice: (pin: string) => `PIN-кодты сілтемеден бөлек жіберіңіз: ${pin}`,
  },
} as const;

/** Личная ссылка ученика на «Мою успеваемость»: выпуск со сроком и PIN, статус открытий, отзыв. */
export interface StudentLinkButtonProps { className: string; studentKey: string; studentName: string }

type State =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "ready"; url: string; expiresAt: string | null; pin: string | null }
  | { kind: "revoked" }
  | { kind: "error"; message: string };

function fmtShortDate(iso: string | null, isKk: boolean): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat(isKk ? "kk-KZ" : "ru-RU", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Almaty",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function StudentLinkButton({ className, studentKey, studentName }: StudentLinkButtonProps) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [status, setStatus] = useState<StudentLinkStatus | null>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [ttlDays, setTtlDays] = useState<number>(30);
  const [pin, setPin] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const { locale } = useUiLocale();
  const isKk = locale === "kk";
  const c = COPY[isKk ? "kk" : "ru"];

  useEffect(() => {
    let alive = true;
    const qs = new URLSearchParams({ className, studentKey });
    fetch(`/api/performance/student-links?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { status?: StudentLinkStatus | null } | null) => {
        if (alive && d) setStatus(d.status ?? null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [className, studentKey]);

  async function create() {
    const trimmedPin = pin.trim();
    if (trimmedPin && !/^\d{4,6}$/.test(trimmedPin)) {
      setState({ kind: "error", message: c.pinLabel });
      return;
    }
    setState({ kind: "busy" });
    try {
      const res = await fetch("/api/performance/student-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ className, studentKey, ttlDays, pin: trimmedPin || undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        path?: string;
        expiresAt?: string;
        hasPin?: boolean;
        error?: string;
      };
      if (!res.ok || !data.path) throw new Error(data.error || c.requestFailed);
      setState({
        kind: "ready",
        url: `${window.location.origin}${data.path}`,
        expiresAt: data.expiresAt ?? null,
        pin: trimmedPin || null,
      });
      setStatus({
        active: true,
        expired: false,
        createdAt: new Date().toISOString(),
        expiresAt: data.expiresAt ?? null,
        lastUsedAt: null,
        openCount: 0,
        hasPin: Boolean(data.hasPin),
      });
      setShowOptions(false);
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : c.failed });
    }
  }

  async function revoke() {
    if (!window.confirm(c.confirmRevoke(studentName))) return;
    setState({ kind: "busy" });
    try {
      const res = await fetch("/api/performance/student-links", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ className, studentKey }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || c.requestFailed);
      setState({ kind: "revoked" });
      setStatus(null);
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : c.failed });
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setState({ kind: "error", message: c.copyFailed });
    }
  }

  function generateRandomPin() {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    const code = String(1000 + (arr[0]! % 9000));
    setPin(code);
  }

  return (
    <div className="space-y-2 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={() => setShowOptions((v) => !v)} disabled={state.kind === "busy"}>
          <Link2 aria-hidden="true" />
          <span>{status?.active || state.kind === "ready" ? c.newLink : c.link}</span>
        </Button>
        {(status || state.kind === "ready") && (
          <Button type="button" variant="ghost" onClick={revoke} disabled={state.kind === "busy"}>
            <Unlink aria-hidden="true" />
            <span>{c.revoke}</span>
          </Button>
        )}
      </div>

      {status && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>
            {status.expired
              ? c.expiredLabel
              : status.expiresAt
                ? c.activeUntil(fmtShortDate(status.expiresAt, isKk))
                : null}
          </span>
          <span>
            {status.lastUsedAt
              ? c.lastOpened(fmtShortDate(status.lastUsedAt, isKk), status.openCount)
              : c.neverOpened}
          </span>
          {status.hasPin && (
            <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-medium text-foreground">
              <Lock className="size-3" aria-hidden="true" /> {c.pinProtected}
            </span>
          )}
        </div>
      )}

      {showOptions && (
        <div className="space-y-3 rounded-xl border border-border bg-surface p-3 text-sm">
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-xs font-medium">
              <span className="block text-muted-foreground">{c.ttlLabel}</span>
              <select
                value={ttlDays}
                onChange={(e) => setTtlDays(Number(e.target.value))}
                className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm"
              >
                <option value={7}>{c.days(7)}</option>
                <option value={30}>{c.days(30)}</option>
                <option value={90}>{c.days(90)}</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium">
              <span className="block text-muted-foreground">{c.pinLabel}</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder={c.pinPlaceholder}
                  className="w-28 rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-sm"
                />
                <Button type="button" size="sm" variant="ghost" onClick={generateRandomPin}>
                  {c.genPin}
                </Button>
              </div>
            </label>
            <Button type="button" size="sm" onClick={create} disabled={state.kind === "busy"}>
              {status?.active ? c.newLink : c.link}
            </Button>
          </div>
        </div>
      )}

      {state.kind === "ready" && (
        <div className="rounded-xl border border-border bg-surface p-3 text-sm">
          <p className="text-muted-foreground">{c.hint(studentName)}</p>
          <div className="mt-2 flex items-center gap-2">
            <input
              readOnly
              value={state.url}
              aria-label={c.link}
              className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2 py-1.5 font-mono text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button type="button" size="sm" onClick={() => copy(state.url)}>
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              <span>{copied ? c.copied : c.copy}</span>
            </Button>
          </div>
          {state.pin && (
            <p className="mt-2 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium">
              {c.pinNotice(state.pin)}
            </p>
          )}
        </div>
      )}
      {state.kind === "revoked" && <p className="text-sm text-muted-foreground" role="status">{c.revoked}</p>}
      {state.kind === "error" && <p className="text-sm text-danger" role="alert">{state.message}</p>}
    </div>
  );
}
