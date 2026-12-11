import { SignJWT, jwtVerify, type JWTPayload } from "jose";

/**
 * Единственный источник правды для сессионного JWT и cookie QR-2FA:
 * имена cookie, сроки, секрет, подпись, проверка и скользящее продление.
 * Модуль без "server-only" и без next/headers — его импортирует src/proxy.ts.
 *
 * Выбор сроков (по итогам аудита безопасности):
 * - Сессия: окно бездействия 150 минут. Пока учитель активен, proxy перевыпускает
 *   JWT, когда осталось меньше половины окна, — урок не обрывается посреди работы.
 *   Абсолютный потолок 12 ч от входа по паролю (claim auth_time): раз в рабочий день
 *   пароль вводится заново даже при постоянной активности.
 * - 2FA: подтверждение кодом привязано к текущему входу — действует, только если
 *   выдано не раньше входа по паролю (auth_time 2FA >= auth_time сессии), и живёт
 *   12 ч, т.е. не меньше абсолютного потолка сессии: продлевать его не нужно.
 *   Новый вход (в т.ч. после сброса пароля или сброса 2FA админом, которые
 *   повышают session_version) требует нового кода — старая 2FA-cookie не подходит.
 *   Cookie SameSite=Lax (а не Strict): со Strict переход по ссылке из WhatsApp или
 *   почты приходит без cookie и заставляет вводить код заново. От CSRF защищают
 *   проверка Origin/Sec-Fetch-Site в proxy и Lax для POST.
 * - 2FA покрывает весь кабинет (ОС, агенты, админка, данные школы, успеваемость
 *   и журнал — там персональные данные учеников); публичные страницы — нет.
 */
export const SESSION_COOKIE_NAME = "ksp_session";
export const OS_2FA_COOKIE_NAME = "mekty_os_2fa";
const OS_2FA_SCOPE = "os-2fa";

/** Окно бездействия сессии: 150 минут, затем повторный вход. */
export const SESSION_MAX_AGE_MINUTES = 150;
export const SESSION_MAX_AGE_SECONDS = SESSION_MAX_AGE_MINUTES * 60;
/** Абсолютный потолок сессии от входа по паролю, независимо от продлений. */
export const SESSION_ABSOLUTE_MAX_SECONDS = 12 * 60 * 60;
/** За сколько секунд до истечения показывать предупреждение пользователю на сайте (10 минут). */
export const SESSION_WARN_BEFORE_SECONDS = 10 * 60;
export const OS_2FA_MAX_AGE_SECONDS = SESSION_ABSOLUTE_MAX_SECONDS;

const DEV_SECRET = "ksp-app-development-secret-only";
const OBJECT_ID_RE = /^[0-9a-f]{24}$/i;
let warnedDevSecret = false;

interface TokenKind {
  maxAgeSec: number;
  absoluteMaxSec: number;
  /** undefined — сессия (любой scope запрещён), строка — обязательный scope. */
  scope?: string;
}
const SESSION_KIND: TokenKind = { maxAgeSec: SESSION_MAX_AGE_SECONDS, absoluteMaxSec: SESSION_ABSOLUTE_MAX_SECONDS };
const OS_2FA_KIND: TokenKind = {
  maxAgeSec: OS_2FA_MAX_AGE_SECONDS,
  absoluteMaxSec: OS_2FA_MAX_AGE_SECONDS,
  scope: OS_2FA_SCOPE,
};

export interface VerifiedTokenInfo {
  subject: string;
  issuedAtMs: number;
  expiresAtMs: number;
  remainingSec: number;
  /** Момент исходной аутентификации (вход по паролю / ввод 2FA-кода). */
  authAtMs: number;
  claims: JWTPayload;
}

/**
 * Секрет подписи JWT. В production отсутствие AUTH_SECRET — фатальная ошибка:
 * исключение не перехватывается в inspect*, поэтому запрос падает с 500, а не
 * тихо превращает всех пользователей в анонимов.
 */
export function getSessionSecretBytes(): Uint8Array {
  const configured = process.env.AUTH_SECRET;
  if (configured && configured.length >= 32) {
    return new TextEncoder().encode(configured);
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET must be set to a value of at least 32 characters in production");
  }
  if (!warnedDevSecret && process.env.NODE_ENV !== "test" && !process.env.VITEST) {
    warnedDevSecret = true;
    console.warn("AUTH_SECRET is not set (or shorter than 32 chars); using a development-only session secret.");
  }
  return new TextEncoder().encode(DEV_SECRET);
}

/** Общие параметры cookie сессии и 2FA (httpOnly, SameSite=Lax). */
export function authCookieOptions(maxAgeSec: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    priority: "high" as const,
    path: "/",
    maxAge: maxAgeSec,
  };
}

async function inspectToken(
  token: string | undefined,
  kind: TokenKind,
  expectedSubject: string | undefined,
  nowMs: number,
): Promise<VerifiedTokenInfo | null> {
  if (!token) return null;
  const key = getSessionSecretBytes(); // вне try: ошибка конфигурации должна всплыть
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
      maxTokenAge: `${kind.maxAgeSec}s`,
      currentDate: new Date(nowMs),
    });
    // Сессия не принимает 2FA-токен (и любой другой scoped/typed токен), и наоборот.
    const scopeOk = kind.scope
      ? payload.scope === kind.scope
      : payload.scope === undefined && payload.typ === undefined;
    if (!scopeOk) return null;
    if (!payload.sub || !OBJECT_ID_RE.test(payload.sub)) return null;
    if (expectedSubject && payload.sub !== expectedSubject) return null;
    const iatSec = typeof payload.iat === "number" ? payload.iat : Math.floor(nowMs / 1000);
    const authSec =
      typeof payload.auth_time === "number" && payload.auth_time <= iatSec ? payload.auth_time : iatSec;
    const expSec = typeof payload.exp === "number" ? payload.exp : iatSec + kind.maxAgeSec;
    // Жёсткие потолки: окно от iat и абсолютный срок от исходной аутентификации.
    const effectiveExpMs = Math.min(expSec, iatSec + kind.maxAgeSec, authSec + kind.absoluteMaxSec) * 1000;
    const remainingSec = Math.floor((effectiveExpMs - nowMs) / 1000);
    if (remainingSec <= 0) return null;
    return {
      subject: payload.sub,
      issuedAtMs: iatSec * 1000,
      expiresAtMs: effectiveExpMs,
      remainingSec,
      authAtMs: authSec * 1000,
      claims: payload,
    };
  } catch {
    return null;
  }
}

async function signToken(claims: JWTPayload, kind: TokenKind, authAtSec: number, nowMs: number): Promise<string> {
  const nowSec = Math.floor(nowMs / 1000);
  const expSec = Math.min(nowSec + kind.maxAgeSec, authAtSec + kind.absoluteMaxSec);
  const rest: JWTPayload = { ...claims, auth_time: authAtSec };
  delete rest.iat; // сроки выставляются заново ниже
  delete rest.exp;
  delete rest.nbf;
  return new SignJWT(rest)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(nowSec)
    .setExpirationTime(expSec)
    .sign(getSessionSecretBytes());
}

/** Полная проверка подписи, срока и метаданных сессионного JWT (без обращения к MongoDB). */
export function inspectSessionToken(token: string | undefined, nowMs = Date.now()) {
  return inspectToken(token, SESSION_KIND, undefined, nowMs);
}

/** Полная проверка подписи, срока и метаданных cookie QR-2FA (без обращения к MongoDB). */
export function inspectOs2faToken(token: string | undefined, expectedSubject?: string, nowMs = Date.now()) {
  return inspectToken(token, OS_2FA_KIND, expectedSubject, nowMs);
}

export async function verifySessionTokenSubject(token: string | undefined, nowMs = Date.now()): Promise<string | null> {
  return (await inspectSessionToken(token, nowMs))?.subject ?? null;
}

/**
 * 2FA-токен, действительный для данной сессии: тот же пользователь и код введён
 * не раньше входа по паролю.
 */
export async function inspectOs2faForSession(
  twoFaToken: string | undefined,
  session: VerifiedTokenInfo,
  nowMs = Date.now(),
): Promise<VerifiedTokenInfo | null> {
  const info = await inspectOs2faToken(twoFaToken, session.subject, nowMs);
  return info && info.authAtMs >= session.authAtMs ? info : null;
}

/** Новый сессионный JWT сразу после входа по паролю. */
export function signSessionToken(claims: JWTPayload, nowMs = Date.now()): Promise<string> {
  return signToken(claims, SESSION_KIND, Math.floor(nowMs / 1000), nowMs);
}

/** Новый 2FA-JWT сразу после ввода кода. */
export function signOs2faToken(userId: string, nowMs = Date.now()): Promise<string> {
  return signToken({ sub: userId, scope: OS_2FA_SCOPE }, OS_2FA_KIND, Math.floor(nowMs / 1000), nowMs);
}

/**
 * Скользящее продление сессии: если осталось меньше половины окна и абсолютный
 * потолок ещё не достигнут, возвращает перевыпущенный токен с теми же claims
 * (sessionVersion и auth_time сохраняются — отзыв сменой пароля и привязка 2FA
 * продолжают работать). Иначе null.
 */
export async function renewSessionToken(info: VerifiedTokenInfo, nowMs = Date.now()): Promise<string | null> {
  if (info.remainingSec * 2 >= SESSION_KIND.maxAgeSec) return null;
  const authAtSec = Math.floor(info.authAtMs / 1000);
  if ((authAtSec + SESSION_KIND.absoluteMaxSec) * 1000 <= info.expiresAtMs) return null; // потолок достигнут
  return signToken(info.claims, SESSION_KIND, authAtSec, nowMs);
}
