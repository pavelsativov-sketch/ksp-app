import "server-only";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { ObjectId } from "mongodb";
import { cache } from "react";
import { getDb, COL } from "@/lib/mongo";
import { mongoRequestState } from "@/lib/mongo-request-context";
import {
  OS_2FA_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  authCookieOptions,
  inspectSessionToken,
  signSessionToken,
} from "@/lib/session-token";

// Сроки и продление сессии — в session-token.ts; версия сверяется с записью
// пользователя, так что смена пароля сразу отзывает остальные сессии.
const COOKIE_NAME = SESSION_COOKIE_NAME;

export interface SessionUser {
  id: string;
  email: string;
  fullName: string | null;
}

export type SessionIdentity = Pick<SessionUser, "email" | "fullName">;

export interface UserDoc {
  _id: ObjectId;
  email: string;
  password_hash: string;
  full_name: string | null;
  created_at: Date;
  session_version?: number;
  /** Профиль учителя из онбординга (необязательно). */
  school?: string | null;
  subjects_taught?: string[];
  grades_taught?: number[];
  onboarded_at?: Date | null;
  /** Платформенная роль (platform_admin задаётся исключительно через ADMIN_USER_IDS). */
  platform_role?: "user" | "platform_moderator";
}

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

// 1 с на инстанс: отозванная на другом инстансе сессия живёт здесь не дольше секунды.
const SESSION_CACHE_TTL_MS = 1_000;
const SESSION_CACHE_MAX = 500;
const verifiedSessionCache = new Map<string, { user: SessionUser; expiresAt: number }>();

/**
 * Сбросить кратковременный кеш проверенной сессии в процессе: вызываем при смене
 * пароля, сбросе пароля, входе или удалении аккаунта.
 */
export function invalidateUserSessionCache(userId?: string): void {
  if (!userId) {
    verifiedSessionCache.clear();
    return;
  }
  for (const [token, entry] of verifiedSessionCache) {
    if (entry.user.id === userId) verifiedSessionCache.delete(token);
  }
}

export async function createSession(
  userId: string,
  sessionVersion = 0,
  identity?: SessionIdentity,
): Promise<void> {
  invalidateUserSessionCache(userId);
  const token = await signSessionToken({
    sub: userId,
    sessionVersion,
    ...(identity ? { email: identity.email, fullName: identity.fullName } : {}),
  });
  const store = await cookies();
  store.set(COOKIE_NAME, token, authCookieOptions(SESSION_MAX_AGE_SECONDS));
}

export async function clearSession(): Promise<void> {
  const store = await cookies();
  const token = store.get?.(COOKIE_NAME)?.value;
  if (token) verifiedSessionCache.delete(token);
  store.delete(COOKIE_NAME);
  try {
    store.delete(OS_2FA_COOKIE_NAME);
  } catch {
    /* ignore */
  }
}

export const SESSION_COOKIE = COOKIE_NAME;

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  // Кеш в рамках одного запроса: server actions и route handlers могут
  // вызывать getCurrentUser многократно (напр. авторизация + вложенные
  // проверки). React.cache() покрывает рендер, но не отдельные вызовы —
  // поэтому дополнительно кешируем в request-local AsyncLocalStorage.
  const reqState = mongoRequestState();
  const cacheKey = "current-user";
  if (reqState) {
    if (cacheKey in reqState) return (reqState as Record<string, unknown>)[cacheKey] as SessionUser | null;
  }

  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  let result: SessionUser | null = null;
  if (token) {
    // Ошибка конфигурации (нет AUTH_SECRET в production) всплывает из inspect — не глушим её.
    const info = await inspectSessionToken(token);
    try {
      const payload = info?.claims;
      if (!info || !payload?.sub) {
        verifiedSessionCache.delete(token);
        try { store.delete(COOKIE_NAME); } catch { /* cookie недоступна */ }
        result = null;
      } else {
        // Reject legacy or malformed identities before opening a Mongo connection.
        const email = payload.email;
        const fullName = payload.fullName;
        if (typeof email !== "string" || email.length > 320 || !/^\S+@\S+\.\S+$/.test(email)) result = null;
        else if (fullName !== null && typeof fullName !== "string") result = null;
        else {
          const bypassCache = Boolean(process.env.VITEST) || process.env.NODE_ENV === "test";
          const cached = !bypassCache ? verifiedSessionCache.get(token) : undefined;
          if (cached && cached.expiresAt > Date.now()) {
            result = cached.user;
          } else {
            // Ensure the account still exists and the token's version is current.
            const db = await getDb();
            const account = await db.collection<UserDoc>(COL.users).findOne(
              { _id: new ObjectId(payload.sub) },
              { projection: { session_version: 1, full_name: 1 } },
            );
            const tokenVersion = typeof payload.sessionVersion === "number" ? payload.sessionVersion : 0;
            if (!account || (account.session_version ?? 0) !== tokenVersion) {
              // Просроченный/невалидный токен: чистим cookie, чтобы не повторять
              // jwtVerify + запрос к Mongo на каждом вызове.
              verifiedSessionCache.delete(token);
              try { store.delete(COOKIE_NAME); } catch { /* cookie недоступна */ }
              result = null;
            } else {
              // Имя берём из БД, а не из JWT.
              result = { id: payload.sub, email, fullName: account.full_name ?? null };
              if (!bypassCache) {
                if (verifiedSessionCache.size >= SESSION_CACHE_MAX) verifiedSessionCache.clear();
                verifiedSessionCache.set(token, { user: result, expiresAt: Date.now() + SESSION_CACHE_TTL_MS });
              }
            }
          }
        }
      }
    } catch {
      verifiedSessionCache.delete(token);
      try { store.delete(COOKIE_NAME); } catch { /* cookie недоступна */ }
      result = null;
    }
  }

  if (reqState) (reqState as Record<string, unknown>)[cacheKey] = result;
  return result;
});

export async function findUserByEmail(email: string): Promise<UserDoc | null> {
  const db = await getDb();
  return db.collection<UserDoc>(COL.users).findOne({ email: email.toLowerCase() });
}
