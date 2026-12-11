"use client";

import { useEffect } from "react";
import Link from "next/link";

/** Отправляет сбой в /api/client-error (лимит по IP, без персональных данных — см. route). */
function reportClientError(error: Error & { digest?: string }) {
  try {
    const body = JSON.stringify({
      message: `${error.name}: ${error.message}`.slice(0, 2000),
      digest: error.digest,
      path: window.location.pathname,
    });
    const blob = new Blob([body], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/client-error", blob)) {
      void fetch("/api/client-error", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => undefined);
    }
  } catch {
    // Мониторинг не должен ломать экран ошибки.
  }
}

export default function GlobalError({ error, unstable_retry, reset }: {
  error: Error & { digest?: string };
  unstable_retry?: () => void;
  reset: () => void;
}) {
  useEffect(() => {
    reportClientError(error);
  }, [error]);

  return <html lang="ru"><body style={{ margin: 0, background: "#f8fbff", color: "#172447", fontFamily: "Arial, sans-serif" }}>
    <title>Временная ошибка — Mekty</title>
    <main role="alert" style={{ maxWidth: 600, margin: "12vh auto", padding: 24, textAlign: "center" }}>
      <p style={{ color: "#6d3bea", fontWeight: 700 }}>Mekty</p>
      <h1>Сервис временно недоступен</h1>
      <p style={{ lineHeight: 1.7 }}>Не удалось загрузить приложение. Попробуйте ещё раз через несколько секунд.</p>
      <button onClick={() => (unstable_retry ?? reset)()} style={{ padding: "14px 24px", border: 0, borderRadius: 14, background: "#6d3bea", color: "white", fontSize: 16, cursor: "pointer" }}>Попробовать снова</button>
      <p><Link href="/" style={{ color: "#6d3bea" }}>На главную</Link></p>
    </main>
  </body></html>;
}
