"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AlertTriangle, LogIn } from "lucide-react";
import type { SessionStatusPayload } from "@/app/api/auth/session-status/route";

const IGNORED_PREFIXES = ["/login", "/register", "/auth/2fa", "/forgot-password", "/reset-password"];
const POLL_INTERVAL_MS = 60_000;

function formatCountdown(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function SessionExpiryWatcher() {
  const pathname = usePathname();
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [shouldWarn, setShouldWarn] = useState(false);
  const redirectingRef = useRef(false);

  const ignored = IGNORED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  const forceReauth = useCallback(async () => {
    if (redirectingRef.current) return;
    redirectingRef.current = true;
    try {
      await fetch("/api/auth/session-status", { method: "POST" });
    } catch {
      /* ignore network error on logout */
    }
    const next = `${window.location.pathname}${window.location.search}`;
    window.location.assign(`/login?reason=session_expired&next=${encodeURIComponent(next)}`);
  }, []);

  /** Статус сессии с сервера; null — если ушли на вход/2FA или запрос не удался. */
  const loadStatus = useCallback(async (): Promise<SessionStatusPayload | null> => {
    if (ignored || redirectingRef.current) return null;
    try {
      const res = await fetch("/api/auth/session-status", { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json()) as SessionStatusPayload;
      if (!data.authenticated || data.expired) {
        await forceReauth();
        return null;
      }
      if (data.twoFaRequired) {
        const next = `${window.location.pathname}${window.location.search}`;
        window.location.assign(`/auth/2fa?next=${encodeURIComponent(next)}`);
        return null;
      }
      return data;
    } catch {
      /* ignore transient fetch failure */
      return null;
    }
  }, [ignored, forceReauth]);

  useEffect(() => {
    if (ignored) return;
    let alive = true;
    const syncStatus = () => {
      void loadStatus().then((data) => {
        if (!alive || !data) return;
        setRemainingSec(data.remainingSec);
        setShouldWarn(data.shouldWarn);
      });
    };
    syncStatus();
    const pollId = window.setInterval(syncStatus, POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncStatus();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      alive = false;
      window.clearInterval(pollId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [ignored, loadStatus]);

  // Секундный обратный отсчёт, когда до истечения сессии осталось <= 10 минут
  useEffect(() => {
    if (ignored || remainingSec === null) return;
    if (remainingSec <= 0) {
      void forceReauth();
      return;
    }
    const tickId = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev === null) return null;
        const next = prev - 1;
        if (next <= 600) setShouldWarn(true);
        if (next <= 0) {
          void forceReauth();
          return 0;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(tickId);
  }, [ignored, remainingSec, forceReauth]);

  if (ignored || !shouldWarn || remainingSec === null) return null;

  const isKk = typeof document !== "undefined" && document.documentElement.lang === "kk";

  return (
    <div
      role="alert"
      className="fixed bottom-4 right-4 z-50 max-w-md rounded-2xl border border-amber-500/40 bg-amber-50 p-4 text-amber-950 shadow-xl dark:bg-amber-950/95 dark:text-amber-100 no-print"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="flex-1 space-y-2 text-sm">
          <p className="font-semibold">
            {isKk
              ? `Сессия ${formatCountdown(remainingSec)} ішінде аяқталады`
              : `Сессия завершится через ${formatCountdown(remainingSec)}`}
          </p>
          <p className="text-xs leading-relaxed opacity-90">
            {isKk
              ? "Жеке деректерді қорғау үшін 2,5 сағат белсенділік болмаса немесе кіргеннен кейін 12 сағат өткенде қайта кіру қажет. Кез келген бетті ашсаңыз, сессия ұзартылады."
              : "Для защиты личных данных сессия завершается после 2,5 часа без активности или через 12 часов после входа. Откройте любую страницу кабинета — сессия продлится."}
          </p>
          <button
            type="button"
            onClick={() => void forceReauth()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700"
          >
            <LogIn className="h-3.5 w-3.5" />
            {isKk ? "Қазір QR-кодпен қайта кіру" : "Войти заново с QR-кодом"}
          </button>
        </div>
      </div>
    </div>
  );
}
