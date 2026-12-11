import { createHmac } from "node:crypto";
import type { PerformanceRecord } from "./types";

/**
 * Непрозрачный id ученика для URL (/analytics/student/<ref>, ?student=<ref>):
 * ФИО не попадает в адресную строку, историю браузера и логи прокси.
 * HMAC от владельца, класса и ключа — у разных учителей одинаковые ФИО дают разные id.
 */
const REF_LENGTH = 16;
const REF_RE = /^[A-Za-z0-9_-]{16}$/;

/** Секрет подписей аналитики. В production без AUTH_SECRET — ошибка, а не dev-значение. */
export function performanceSigningSecret(): string {
  const configured = process.env.AUTH_SECRET;
  if (configured && configured.length >= 32) return configured;
  if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET (>= 32 символов) обязателен в production");
  return "ksp-app-development-secret-only";
}

export function studentRefOf(ownerId: string, className: string, studentKey: string): string {
  return createHmac("sha256", performanceSigningSecret())
    .update(`perf-student:v1:${ownerId}\u0001${className}\u0001${studentKey}`)
    .digest("base64url")
    .slice(0, REF_LENGTH);
}

export function isStudentRef(value: string): boolean {
  return REF_RE.test(value);
}

/** studentKey → ref для ссылок на странице класса. */
export function studentRefMap(ownerId: string, className: string, keys: Iterable<string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of keys) out[key] = studentRefOf(ownerId, className, key);
  return out;
}

/** Находит ученика по ref среди записей учителя. */
export function resolveStudentRef(
  ownerId: string,
  records: Pick<PerformanceRecord, "className" | "studentKey">[],
  ref: string,
): { className: string; studentKey: string } | null {
  if (!isStudentRef(ref)) return null;
  const seen = new Set<string>();
  for (const r of records) {
    const id = `${r.className}\u0001${r.studentKey}`;
    if (seen.has(id)) continue;
    seen.add(id);
    if (studentRefOf(ownerId, r.className, r.studentKey) === ref) return { className: r.className, studentKey: r.studentKey };
  }
  return null;
}
