import { jwtVerify } from "jose";

export const SESSION_COOKIE_NAME = "ksp_session";
export const OS_2FA_COOKIE_NAME = "mekty_os_2fa";
/** Максимальная длительность сессии и 2FA-доступа: 2.5 часа (150 минут), затем обязательная повторная авторизация с QR-кодом. */
export const SESSION_MAX_AGE_MINUTES = 150;
export const SESSION_MAX_AGE_SECONDS = SESSION_MAX_AGE_MINUTES * 60;
export const SESSION_MAX_AGE_JWT = `${SESSION_MAX_AGE_MINUTES}m`;
/** За сколько секунд до истечения показывать предупреждение пользователю на сайте (10 минут). */
export const SESSION_WARN_BEFORE_SECONDS = 10 * 60;
export const OS_2FA_MAX_AGE_SECONDS = SESSION_MAX_AGE_SECONDS;
export const OS_2FA_MAX_AGE_JWT = SESSION_MAX_AGE_JWT;
const DEV_SECRET = "ksp-app-development-secret-only";

export interface VerifiedTokenInfo {
  subject: string;
  issuedAtMs: number;
  expiresAtMs: number;
  remainingSec: number;
}

export function getSessionSecretBytes(): Uint8Array {
  const configured = process.env.AUTH_SECRET;
  if (configured && configured.length >= 32) {
    return new TextEncoder().encode(configured);
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET must be set to a value of at least 32 characters in production");
  }
  return new TextEncoder().encode(DEV_SECRET);
}

/**
 * Полная проверка подписи, срока и метаданных сессионного JWT (без обращения к MongoDB).
 */
export async function inspectSessionToken(
  token: string | undefined,
  nowMs = Date.now(),
): Promise<VerifiedTokenInfo | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSessionSecretBytes(), {
      algorithms: ["HS256"],
      maxTokenAge: SESSION_MAX_AGE_JWT,
      currentDate: new Date(nowMs),
    });
    if (!payload.sub || !/^[0-9a-f]{24}$/i.test(payload.sub)) return null;
    const iatSec = typeof payload.iat === "number" ? payload.iat : Math.floor(nowMs / 1000);
    const expSec = typeof payload.exp === "number" ? payload.exp : iatSec + SESSION_MAX_AGE_SECONDS;
    // Жёсткий потолок длительности сессии: даже если exp выдан длиннее, не дольше SESSION_MAX_AGE_SECONDS от iat.
    const effectiveExpMs = Math.min(expSec, iatSec + SESSION_MAX_AGE_SECONDS) * 1000;
    const remainingSec = Math.floor((effectiveExpMs - nowMs) / 1000);
    if (remainingSec <= 0) return null;
    return {
      subject: payload.sub,
      issuedAtMs: iatSec * 1000,
      expiresAtMs: effectiveExpMs,
      remainingSec,
    };
  } catch {
    return null;
  }
}

/**
 * Быстрая криптографическая проверка подписи и срока сессионного JWT без обращения к MongoDB.
 * Используется в Next.js 16 src/proxy.ts для отсечения анонимных и просроченных (>2.5ч) сессий.
 */
export async function verifySessionTokenSubject(
  token: string | undefined,
  nowMs = Date.now(),
): Promise<string | null> {
  const info = await inspectSessionToken(token, nowMs);
  return info?.subject ?? null;
}

/**
 * Полная проверка подписи, срока и метаданных cookie QR-2FA (без обращения к MongoDB).
 */
export async function inspectOs2faToken(
  token: string | undefined,
  expectedSubject?: string,
  nowMs = Date.now(),
): Promise<VerifiedTokenInfo | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSessionSecretBytes(), {
      algorithms: ["HS256"],
      maxTokenAge: OS_2FA_MAX_AGE_JWT,
      currentDate: new Date(nowMs),
    });
    if (payload.scope !== "os-2fa") return null;
    if (!payload.sub || !/^[0-9a-f]{24}$/i.test(payload.sub)) return null;
    if (expectedSubject && payload.sub !== expectedSubject) return null;
    const iatSec = typeof payload.iat === "number" ? payload.iat : Math.floor(nowMs / 1000);
    const expSec = typeof payload.exp === "number" ? payload.exp : iatSec + OS_2FA_MAX_AGE_SECONDS;
    const effectiveExpMs = Math.min(expSec, iatSec + OS_2FA_MAX_AGE_SECONDS) * 1000;
    const remainingSec = Math.floor((effectiveExpMs - nowMs) / 1000);
    if (remainingSec <= 0) return null;
    return {
      subject: payload.sub,
      issuedAtMs: iatSec * 1000,
      expiresAtMs: effectiveExpMs,
      remainingSec,
    };
  } catch {
    return null;
  }
}

/**
 * Быстрая криптографическая проверка подписи и срока cookie разблокировки (2FA).
 * Используется в src/proxy.ts без обращения к MongoDB.
 */
export async function verifyOs2faTokenSubject(
  token: string | undefined,
  expectedSubject?: string,
  nowMs = Date.now(),
): Promise<string | null> {
  const info = await inspectOs2faToken(token, expectedSubject, nowMs);
  return info?.subject ?? null;
}
