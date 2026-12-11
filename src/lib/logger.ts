/**
 * Структурированный логгер.
 *
 * Раньше по проекту было 35 разбросанных `console.error`, которые в
 * serverless-окружении не собирались в одном месте — о поломке узнавали
 * от учителя в мессенджере. Здесь единый формат, уровни
 * и опциональная отправка в Sentry, если задан DSN.
 */

type Level = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function minLevel(): Level {
  const raw = (process.env.LOG_LEVEL ?? "").toLowerCase();
  return (["debug", "info", "warn", "error"] as const).find((l) => l === raw) ?? "info";
}

function shouldLog(level: Level): boolean {
  // В проде отладочные сообщения не пишем, чтобы не утонуть в шуме.
  if (process.env.NODE_ENV !== "production" && level === "debug") return true;
  return LEVEL_ORDER[level] >= LEVEL_ORDER[minLevel()];
}

function emit(level: Level, message: string, context?: Record<string, unknown>): void {
  // Модуль может попасть в клиентский бандл через цепочку импортов
  // (например, из общего слоя AI), поэтому проверяем окружение.
  if (typeof window !== "undefined") return;
  if (!shouldLog(level)) return;
  const record = {
    level,
    msg: message,
    ts: new Date().toISOString(),
    ...context,
  };
  // Структурированная строка: агрегаторы (Workers Logs, Papertrail) умеют её разбирать.
  const line = JSON.stringify(record);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);

  // Sentry отправляем только на ошибках и только если DSN настроен.
  if (level === "error" && process.env.SENTRY_DSN) {
    void sendToSentry(message, context);
  }
}

/**
 * Конверт Sentry (envelope) для одного события: заголовок, заголовок элемента, событие.
 * Возвращает null для некорректного DSN. Экспортируется для теста формата.
 */
export function buildSentryEnvelope(
  dsn: string,
  message: string,
  context?: Record<string, unknown>,
  nowMs = Date.now(),
): { url: string; body: string; authHeader: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(dsn);
  } catch {
    return null;
  }
  // Формат DSN: https://<publicKey>@<host>[/<path>]/<projectId>
  const segments = parsed.pathname.split("/").filter(Boolean);
  const projectId = segments.pop();
  if (!projectId || !parsed.username) return null;
  const prefix = segments.length ? `/${segments.join("/")}` : "";
  const eventId = crypto.randomUUID().replace(/-/g, "");
  const sentAt = new Date(nowMs).toISOString();
  const event = {
    event_id: eventId,
    timestamp: nowMs / 1000,
    platform: "node",
    level: "error",
    logger: "ksp-app",
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "production",
    message: { formatted: message },
    extra: context ?? {},
  };
  const body = [
    JSON.stringify({ event_id: eventId, sent_at: sentAt }),
    JSON.stringify({ type: "event", content_type: "application/json" }),
    JSON.stringify(event),
  ].join("\n") + "\n";
  return {
    url: `${parsed.protocol}//${parsed.host}${prefix}/api/${projectId}/envelope/`,
    body,
    authHeader: `Sentry sentry_version=7, sentry_client=ksp-app/1.0, sentry_key=${parsed.username}`,
  };
}

/**
 * Отправка ошибки в Sentry через envelope-эндпоинт (store/ устарел).
 *
 * Сделано без пакета @sentry/nextjs намеренно: мониторинг не должен быть
 * обязательной зависимостью сборки — без DSN код просто не выполняется.
 */
async function sendToSentry(message: string, context?: Record<string, unknown>): Promise<void> {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  const envelope = buildSentryEnvelope(dsn, message, context);
  if (!envelope) return;
  try {
    await fetch(envelope.url, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": envelope.authHeader },
      body: envelope.body,
    });
  } catch {
    // Ошибка отправки в мониторинг не должна влиять на работу приложения.
  }
}

export const log = {
  debug: (msg: string, ctx?: Record<string, unknown>) => emit("debug", msg, ctx),
  info: (msg: string, ctx?: Record<string, unknown>) => emit("info", msg, ctx),
  warn: (msg: string, ctx?: Record<string, unknown>) => emit("warn", msg, ctx),
  error: (msg: string, ctx?: Record<string, unknown>) => emit("error", msg, ctx),
};
