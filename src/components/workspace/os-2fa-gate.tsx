"use client";

import { useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Lock,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import type { Os2faStatusView } from "@/lib/security/os-totp";

const noopSubscribe = () => () => {};
const getClientOrigin = () => window.location.origin;
const getServerOrigin = () => "";

interface Os2faGateProps {
  initialStatus: Os2faStatusView;
  userEmail: string;
  nextUrl?: string;
}

export function Os2faGate({ initialStatus, userEmail, nextUrl }: Os2faGateProps) {
  const [status, setStatus] = useState<Os2faStatusView>(initialStatus);
  const [code, setCode] = useState("");
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [copiedBackups, setCopiedBackups] = useState(false);
  const currentOrigin = useSyncExternalStore(noopSubscribe, getClientOrigin, getServerOrigin);

  async function handleCopySecret() {
    if (!status.manualSecret) return;
    try {
      await navigator.clipboard.writeText(status.manualSecret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  }

  async function handleCopyBackups() {
    if (!backupCodes?.length) return;
    try {
      await navigator.clipboard.writeText(
        `Mekty OS — резервные коды 2FA (${userEmail})\n${backupCodes.join("\n")}`,
      );
      setCopiedBackups(true);
      setTimeout(() => setCopiedBackups(false), 2500);
    } catch {
      /* clipboard unavailable */
    }
  }

  async function submitCode(rawInput: string, backupMode: boolean) {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      setError(backupMode ? "Введите резервный код" : "Введите 6-значный код из приложения");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/os/2fa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: trimmed, useBackupCode: backupMode }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        newlyEnrolled?: boolean;
        backupCodes?: string[];
        backupCodesRemaining?: number;
        lockedUntil?: string;
      };

      if (!res.ok || !data.ok) {
        setError(data.error ?? "Не удалось подтвердить код");
        if (data.lockedUntil) {
          setStatus((prev) => ({ ...prev, lockedUntil: data.lockedUntil }));
        }
        return;
      }

      if (data.newlyEnrolled && data.backupCodes?.length) {
        setBackupCodes(data.backupCodes);
        setStatus((prev) => ({
          ...prev,
          configured: true,
          unlocked: true,
          backupCodesRemaining: data.backupCodesRemaining ?? data.backupCodes!.length,
        }));
        return;
      }

      if (nextUrl) {
        window.location.assign(nextUrl);
      } else {
        window.location.reload();
      }
    } catch {
      setError("Ошибка сети. Проверьте подключение и повторите.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await submitCode(code, useBackupCode);
  }

  function handleCodeChange(nextVal: string) {
    setCode(nextVal);
    setError(null);
    // Автоотправка, как только введены все 6 цифр TOTP-кода
    if (!useBackupCode && !submitting) {
      const digitsOnly = nextVal.replace(/\D/g, "");
      if (digitsOnly.length === 6) {
        void submitCode(digitsOnly, false);
      }
    }
  }

  // Экран показа одноразовых резервных кодов сразу после первичной привязки 2FA
  if (backupCodes) {
    return (
      <div className="flex min-h-full items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-lg sm:p-8">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-foreground">
                {nextUrl ? "QR-аутентификация (2FA) активирована" : "2FA для ОС активирована"}
              </h1>
              <p className="text-sm text-muted-foreground">Сохраните резервные коды в надёжном месте</p>
            </div>
          </div>

          <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
            Эти коды показываются <strong>только один раз</strong>. Каждый код одноразовый и поможет{" "}
            {nextUrl ? "войти в аккаунт" : "войти в ОС"}, если телефон окажется недоступен.
          </div>

          <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/40 p-4 font-mono text-sm">
            {backupCodes.map((c) => (
              <div key={c} className="rounded-lg bg-background px-3 py-1.5 text-center tracking-wider">
                {c}
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={handleCopyBackups}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-muted"
            >
              {copiedBackups ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
              {copiedBackups ? "Коды скопированы" : "Скопировать все коды"}
            </button>
            <button
              type="button"
              onClick={() => (nextUrl ? window.location.assign(nextUrl) : window.location.reload())}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition hover:opacity-90"
            >
              {nextUrl ? "Я сохранил коды — продолжить" : "Я сохранил коды — открыть ОС"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-os-2fa-gate="true" className="flex min-h-full items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-lg sm:p-8">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/15 text-primary">
            {status.configured ? <Lock className="h-6 w-6" /> : <QrCode className="h-6 w-6" />}
          </div>
          <div>
            <h1 className="text-lg font-semibold text-foreground">
              {status.configured
                ? nextUrl
                  ? "Подтверждение входа по QR-аутентификатору (2FA)"
                  : "Подтверждение входа в ОС (2FA)"
                : nextUrl
                  ? "Первый вход: активация QR-аутентификатора (2FA)"
                  : "Первый вход в ОС: настройка 2FA"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {status.configured
                ? "Введите одноразовый 6-значный код из приложения-аутентификатора"
                : "Отсканируйте индивидуальный QR-код для защиты личных данных"}
            </p>
          </div>
        </div>

        {/* Индикатор защиты от фишинга */}
        {currentOrigin && (
          <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div>
              <div className="font-medium">Проверка адреса от фишинга</div>
              <div className="mt-0.5 text-emerald-800/90 dark:text-emerald-200/80">
                Вы входите на <span className="font-mono font-semibold">{currentOrigin}</span> ({userEmail}). Никому не передавайте QR-код и 6-значные коды.
              </div>
            </div>
          </div>
        )}

        {/* Первичная привязка: индивидуальный QR-код + ручной ключ */}
        {!status.configured && status.qrDataUrl && (
          <div className="mb-5 space-y-4">
            <div className="flex flex-col items-center rounded-xl border border-border bg-background p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={status.qrDataUrl}
                alt="Индивидуальный QR-код для двухфакторной аутентификации Mekty OS"
                width={180}
                height={180}
                className="rounded-lg border border-border bg-white p-1"
              />
              <p className="mt-3 text-center text-xs text-muted-foreground">
                Откройте <strong>Google Authenticator</strong>, <strong>Microsoft Authenticator</strong>,{" "}
                <strong>Authy</strong> или <strong>1Password</strong> и отсканируйте QR-код.
              </p>
            </div>

            {status.manualSecret && (
              <div className="rounded-xl border border-border bg-muted/40 p-3">
                <div className="mb-1 text-xs font-medium text-muted-foreground">
                  Или введите секретный ключ вручную:
                </div>
                <div className="flex items-center justify-between gap-2">
                  <code className="break-all font-mono text-xs text-foreground">
                    {status.manualSecret}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopySecret}
                    aria-label="Скопировать секретный ключ"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium hover:bg-muted"
                  >
                    {copiedSecret ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedSecret ? "Скопировано" : "Копировать"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="os-2fa-code" className="mb-1.5 block text-sm font-medium text-foreground">
              {useBackupCode ? "Резервный код (формат XXXX-XXXX)" : "6-значный код из приложения"}
            </label>
            <input
              id="os-2fa-code"
              type="text"
              inputMode={useBackupCode ? "text" : "numeric"}
              autoComplete="one-time-code"
              autoFocus
              maxLength={useBackupCode ? 16 : 8}
              value={code}
              onChange={(e) => handleCodeChange(e.target.value)}
              placeholder={useBackupCode ? "ABCD-EFGH" : "000 000"}
              disabled={submitting}
              className="w-full rounded-xl border border-border bg-background px-4 py-3 text-center font-mono text-xl tracking-[0.25em] text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" />
            {submitting
              ? "Проверяем..."
              : status.configured
                ? "Подтвердить и открыть ОС"
                : "Активировать 2FA и открыть ОС"}
          </button>

          {status.configured && (
            <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
              <button
                type="button"
                onClick={() => {
                  setUseBackupCode((v) => !v);
                  setCode("");
                  setError(null);
                }}
                className="underline underline-offset-4 hover:text-foreground"
              >
                {useBackupCode ? "Ввести 6-значный код из приложения" : "Использовать резервный код"}
              </button>
              <span>Осталось резервных: {status.backupCodesRemaining}</span>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
