import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { COL, getDb } from "@/lib/mongo";

/**
 * Личная ссылка ученика на «Мою успеваемость» (/my/<token>).
 * Токен показывается учителю один раз; в базе лежит только его sha256,
 * срок действия (expires_at), опциональный солёный хеш PIN и счётчик открытий без IP.
 */
export interface StudentLinkDoc {
  token_hash: string;
  owner_id: string;
  class_name: string;
  student_key: string;
  /** @deprecated Legacy field — больше не записывается для минимизации ПДн. */
  student_name?: string;
  created_at: Date;
  expires_at?: Date | null;
  revoked_at: Date | null;
  last_used_at?: Date | null;
  open_count?: number;
  recent_opens?: Date[];
  pin_hash?: string | null;
  pin_salt?: string | null;
}

export interface ResolvedStudentLink {
  ownerId: string;
  className: string;
  studentKey: string;
}

export interface ResolvedStudentLinkMeta extends ResolvedStudentLink {
  tokenHash: string;
  hasPin: boolean;
  expiresAt: string | null;
}

export interface StudentLinkStatus {
  active: boolean;
  expired: boolean;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  openCount: number;
  hasPin: boolean;
}

export interface CreateLinkOptions {
  ttlDays?: number;
  pin?: string | null;
}

export interface CreatedStudentLink {
  token: string;
  expiresAt: string;
  hasPin: boolean;
}

/** 32 случайных байта в base64url — 43 символа. */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const PIN_RE = /^\d{4,6}$/;
export const DEFAULT_LINK_TTL_DAYS = 30;
export const MAX_LINK_TTL_DAYS = 180;
export const PIN_COOKIE_NAME = "mekty_my_pin";
export const PIN_COOKIE_MAX_AGE_SECONDS = 30 * 60;

export function newStudentToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashStudentToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isWellFormedStudentToken(token: string): boolean {
  return TOKEN_RE.test(token);
}

export function isValidLinkPin(pin: string): boolean {
  return PIN_RE.test(pin);
}

export function hashLinkPin(pin: string, salt: string): string {
  return createHash("sha256").update(`mekty-link-pin:v1:${salt}:${pin}`).digest("hex");
}

export function verifyLinkPinHash(pin: string, salt: string | null | undefined, expectedHex: string | null | undefined): boolean {
  if (!salt || !expectedHex || !isValidLinkPin(pin)) return false;
  const actual = Buffer.from(hashLinkPin(pin, salt), "hex");
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

function pinSigningSecret(): string {
  const configured = process.env.AUTH_SECRET;
  if (configured && configured.length >= 32) return configured;
  return "ksp-app-development-secret-only";
}

/** Подписанная кука подтверждённого PIN-кода, привязанная строго к конкретному tokenHash. */
export function signPinPass(tokenHash: string, nowMs = Date.now()): string {
  const exp = Math.floor(nowMs / 1000) + PIN_COOKIE_MAX_AGE_SECONDS;
  const payload = `${tokenHash.slice(0, 24)}.${exp}`;
  const sig = createHmac("sha256", pinSigningSecret()).update(`pin-pass:${tokenHash}:${exp}`).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyPinPass(cookieValue: string | undefined, tokenHash: string, nowMs = Date.now()): boolean {
  if (!cookieValue) return false;
  const parts = cookieValue.split(".");
  if (parts.length !== 3) return false;
  const [prefix, expRaw, sig] = parts as [string, string, string];
  if (prefix !== tokenHash.slice(0, 24)) return false;
  const exp = Number(expRaw);
  if (!Number.isInteger(exp) || exp <= Math.floor(nowMs / 1000)) return false;
  const expected = createHmac("sha256", pinSigningSecret()).update(`pin-pass:${tokenHash}:${exp}`).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Создаёт ссылку с метаданными (срок действия и опциональный PIN). */
export async function createOrRotateLinkWithMeta(
  ownerId: string,
  className: string,
  studentKey: string,
  options?: CreateLinkOptions,
): Promise<CreatedStudentLink> {
  const opts: CreateLinkOptions = options ?? {};
  const ttlDays = Math.max(1, Math.min(MAX_LINK_TTL_DAYS, Math.round(opts.ttlDays ?? DEFAULT_LINK_TTL_DAYS)));
  const pin = opts.pin?.trim() || null;
  if (pin && !isValidLinkPin(pin)) {
    throw new Error("PIN-код должен состоять из 4–6 цифр.");
  }

  const token = newStudentToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 3600_000);
  const pinSalt = pin ? randomBytes(16).toString("hex") : null;
  const pinHash = pin && pinSalt ? hashLinkPin(pin, pinSalt) : null;

  const col = (await getDb()).collection<StudentLinkDoc>(COL.performanceStudentLinks);
  await col.updateOne(
    { owner_id: ownerId, class_name: className, student_key: studentKey },
    {
      $set: {
        token_hash: hashStudentToken(token),
        created_at: now,
        expires_at: expiresAt,
        revoked_at: null,
        last_used_at: null,
        open_count: 0,
        recent_opens: [],
        pin_hash: pinHash,
        pin_salt: pinSalt,
      },
      $unset: { student_name: "" },
    },
    { upsert: true },
  );
  return { token, expiresAt: expiresAt.toISOString(), hasPin: Boolean(pinHash) };
}

/** Обратная совместимость: создаёт или перевыпускает ссылку и возвращает только токен. */
export async function createOrRotateLink(
  ownerId: string,
  className: string,
  studentKey: string,
  optionsOrLegacyName?: CreateLinkOptions | string,
): Promise<string> {
  const opts = typeof optionsOrLegacyName === "string" || !optionsOrLegacyName ? undefined : optionsOrLegacyName;
  const created = await createOrRotateLinkWithMeta(ownerId, className, studentKey, opts);
  return created.token;
}

/** Статус ссылки для интерфейса учителя (без раскрытия токена). */
export async function getLinkStatus(
  ownerId: string,
  className: string,
  studentKey: string,
  nowMs = Date.now(),
): Promise<StudentLinkStatus | null> {
  const col = (await getDb()).collection<StudentLinkDoc>(COL.performanceStudentLinks);
  const doc = await col.findOne(
    { owner_id: ownerId, class_name: className, student_key: studentKey },
    { projection: { created_at: 1, expires_at: 1, revoked_at: 1, last_used_at: 1, open_count: 1, pin_hash: 1 } },
  );
  if (!doc || doc.revoked_at) return null;
  const expiresAtDate = doc.expires_at instanceof Date ? doc.expires_at : null;
  const expired = Boolean(expiresAtDate && expiresAtDate.getTime() <= nowMs);
  return {
    active: !expired,
    expired,
    createdAt: doc.created_at instanceof Date ? doc.created_at.toISOString() : new Date(nowMs).toISOString(),
    expiresAt: expiresAtDate ? expiresAtDate.toISOString() : null,
    lastUsedAt: doc.last_used_at instanceof Date ? doc.last_used_at.toISOString() : null,
    openCount: typeof doc.open_count === "number" ? doc.open_count : 0,
    hasPin: Boolean(doc.pin_hash),
  };
}

export async function resolveLinkWithMeta(token: string, nowMs = Date.now()): Promise<ResolvedStudentLinkMeta | null> {
  if (!isWellFormedStudentToken(token)) return null;
  const tokenHash = hashStudentToken(token);
  const col = (await getDb()).collection<StudentLinkDoc>(COL.performanceStudentLinks);
  const doc = await col.findOne({ token_hash: tokenHash, revoked_at: null });
  if (!doc) return null;
  if (doc.expires_at instanceof Date && doc.expires_at.getTime() <= nowMs) return null;
  return {
    ownerId: doc.owner_id,
    className: doc.class_name,
    studentKey: doc.student_key,
    tokenHash,
    hasPin: Boolean(doc.pin_hash),
    expiresAt: doc.expires_at instanceof Date ? doc.expires_at.toISOString() : null,
  };
}

export async function resolveLink(token: string, nowMs = Date.now()): Promise<ResolvedStudentLink | null> {
  const meta = await resolveLinkWithMeta(token, nowMs);
  if (!meta) return null;
  return { ownerId: meta.ownerId, className: meta.className, studentKey: meta.studentKey };
}

/** Проверяет PIN-код для активной ссылки по токену. */
export async function verifyLinkPinByToken(token: string, pin: string, nowMs = Date.now()): Promise<{ ok: true; tokenHash: string } | { ok: false }> {
  if (!isWellFormedStudentToken(token) || !isValidLinkPin(pin)) return { ok: false };
  const tokenHash = hashStudentToken(token);
  const col = (await getDb()).collection<StudentLinkDoc>(COL.performanceStudentLinks);
  const doc = await col.findOne(
    { token_hash: tokenHash, revoked_at: null },
    { projection: { expires_at: 1, pin_hash: 1, pin_salt: 1 } },
  );
  if (!doc) return { ok: false };
  if (doc.expires_at instanceof Date && doc.expires_at.getTime() <= nowMs) return { ok: false };
  if (!verifyLinkPinHash(pin, doc.pin_salt, doc.pin_hash)) return { ok: false };
  return { ok: true, tokenHash };
}

/** Фиксирует открытие ссылки (только время и счётчик, без сырого IP). */
export async function recordLinkOpen(tokenHash: string): Promise<void> {
  try {
    const col = (await getDb()).collection<StudentLinkDoc>(COL.performanceStudentLinks);
    const now = new Date();
    await col.updateOne(
      { token_hash: tokenHash, revoked_at: null },
      {
        $set: { last_used_at: now },
        $inc: { open_count: 1 },
        $push: { recent_opens: { $each: [now], $slice: -10 } },
      },
    );
  } catch {
    /* best effort */
  }
}

/** Отзывает ссылку ученика; true — если активная ссылка была. */
export async function revokeLink(ownerId: string, className: string, studentKey: string): Promise<boolean> {
  const col = (await getDb()).collection<StudentLinkDoc>(COL.performanceStudentLinks);
  const res = await col.updateOne(
    { owner_id: ownerId, class_name: className, student_key: studentKey, revoked_at: null },
    // Новый случайный хеш: старый токен уже никогда не совпадёт, даже если revoked_at сбросят.
    { $set: { revoked_at: new Date(), token_hash: hashStudentToken(newStudentToken()), pin_hash: null, pin_salt: null } },
  );
  return res.modifiedCount > 0;
}
