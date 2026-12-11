/**
 * Где работает ОС агентов: только в персональной Vercel Sandbox.
 *
 * Браузер и файлы агента живут в изолированной песочнице на стороне Vercel.
 * Интеграции с компьютером пользователя нет и быть не должно. Вне Vercel
 * (например, при `npm run dev`) рабочей области нет, и интерфейс честно
 * говорит об этом.
 *
 * Модуль чистый (без БД, сети и серверных импортов).
 */
type Env = Record<string, string | undefined>;

/** Где лежат файлы рабочей области и откуда берётся браузер агента. */
export type SandboxTarget = "vercel-sandbox" | "none";

const isVercel = (env: Env) => env.VERCEL === "1";

export function getWorkspaceTarget(env: Env = process.env): SandboxTarget {
  if (env.WORKSPACE_RUNTIME === "off") return "none";
  if (isVercel(env) || env.WORKSPACE_RUNTIME === "vercel-sandbox") return "vercel-sandbox";
  return "none";
}

export function getBrowserTarget(env: Env = process.env): SandboxTarget {
  return isVercel(env) ? "vercel-sandbox" : "none";
}

/** Что сказать, когда рабочей области нет. */
export function workspaceUnavailableMessage(env: Env = process.env): string {
  if (isVercel(env)) {
    return "Рабочая область недоступна: на сайте не включён Vercel Sandbox. Проверьте настройки проекта.";
  }
  return "Рабочая область работает только на опубликованном сайте (в облаке Vercel Sandbox). При локальном запуске она недоступна.";
}
