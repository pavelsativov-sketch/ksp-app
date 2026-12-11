import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import type { Collection } from "mongodb";
import { cookies } from "next/headers";
import QRCode from "qrcode";
import { getDb, COL } from "@/lib/mongo";
import {
  authCookieOptions,
  OS_2FA_COOKIE_NAME,
  OS_2FA_MAX_AGE_SECONDS,
  inspectOs2faForSession,
  inspectSessionToken,
  SESSION_COOKIE_NAME,
  signOs2faToken,
} from "@/lib/session-token";

export { OS_2FA_COOKIE_NAME };
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
const TOTP_WINDOW = 1; // ±30 секунд для компенсации рассинхрона часов
const BACKUP_CODES_COUNT = 8;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60_000;
/** Сколько живёт новый ключ при перепривязке аутентификатора, пока его не подтвердили кодом. */
const PENDING_REBIND_TTL_MS = 15 * 60_000;
const DEV_ENCRYPTION_FALLBACK = "ksp-app-development-secret-only";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BACKUP_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // без 0/O/1/I/L

export interface OsTwoFactorDoc {
  user_id: string;
  enabled: boolean;
  secret_enc?: string | null;
  pending_secret_enc?: string | null;
  /** Когда создан pending-ключ перепривязки (для уже включённой 2FA). */
  pending_created_at?: Date | null;
  verified_at?: Date | null;
  last_used_step?: number | null;
  backup_salt?: string | null;
  backup_hashes?: string[];
  failed_attempts?: number;
  locked_until?: Date | null;
  created_at: Date;
  updated_at: Date;
}

// ── Base32 (RFC 4648) ──────────────────────────────────────────────────────

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=-]+/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error("Некорректный Base32-секрет");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

// ── TOTP (RFC 6238 / RFC 4226) ─────────────────────────────────────────────

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20)); // 160 бит энтропии
}

export function computeTotp(secretBase32: string, step: number): string {
  const key = base32Decode(secretBase32);
  const counterBuf = Buffer.alloc(8);
  const bigStep = BigInt(step);
  counterBuf.writeBigUInt64BE(bigStep, 0);

  const hmac = createHmac("sha1", key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  const otp = binary % 10 ** TOTP_DIGITS;
  return otp.toString().padStart(TOTP_DIGITS, "0");
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Проверка 6-значного TOTP-кода с защитой от replay-атак:
 * возвращает номер совпавшего временного шага (step) или null.
 */
export function verifyTotpCode(
  secretBase32: string,
  rawCode: string,
  nowMs = Date.now(),
  lastUsedStep?: number | null,
): number | null {
  const code = rawCode.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code)) return null;

  const currentStep = Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS);
  for (let delta = -TOTP_WINDOW; delta <= TOTP_WINDOW; delta += 1) {
    const step = currentStep + delta;
    if (typeof lastUsedStep === "number" && step <= lastUsedStep) continue;
    const expected = computeTotp(secretBase32, step);
    if (timingSafeStringEqual(code, expected)) {
      return step;
    }
  }
  return null;
}

export function buildOtpAuthUri(accountEmail: string, secretBase32: string, issuer = "Mekty OS"): string {
  const label = encodeURIComponent(`${issuer}:${accountEmail}`);
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

export async function generateQrDataUrl(otpauthUri: string): Promise<string> {
  return QRCode.toDataURL(otpauthUri, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#0f172a", light: "#ffffff" },
  });
}

// ── Шифрование TOTP-секрета в БД (AES-256-GCM) ─────────────────────────────

function totpEncryptionKey(): Buffer {
  const configured = process.env.OS_2FA_ENCRYPTION_KEY || process.env.AUTH_SECRET;
  if (configured && configured.length >= 32) {
    return createHash("sha256").update(`mekty-os-totp-v1:${configured}`).digest();
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET или OS_2FA_ENCRYPTION_KEY (>= 32 символов) обязательны в production");
  }
  return createHash("sha256").update(`mekty-os-totp-v1:${DEV_ENCRYPTION_FALLBACK}`).digest();
}

export function encryptTotpSecret(plainSecret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", totpEncryptionKey(), iv);
  const ct = Buffer.concat([cipher.update(plainSecret, "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ct.toString("base64url")}`;
}

export function decryptTotpSecret(encoded: string): string | null {
  try {
    const [version, ivPart, tagPart, bodyPart] = encoded.split(".");
    if (version !== "v1" || !ivPart || !tagPart || !bodyPart) return null;
    const decipher = createDecipheriv("aes-256-gcm", totpEncryptionKey(), Buffer.from(ivPart, "base64url"));
    decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(bodyPart, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

// ── Одноразовые коды восстановления ────────────────────────────────────────

function randomBackupCode(): string {
  const bytes = randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i += 1) {
    out += BACKUP_ALPHABET[bytes[i]! % BACKUP_ALPHABET.length];
    if (i === 3) out += "-";
  }
  return out;
}

export function normalizeBackupCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function hashBackupCode(salt: string, normalizedCode: string): string {
  return createHash("sha256").update(`mekty-os-backup:${salt}:${normalizedCode}`).digest("hex");
}

export function generateBackupCodes(): { codes: string[]; salt: string; hashes: string[] } {
  const salt = randomBytes(16).toString("hex");
  const codes: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < BACKUP_CODES_COUNT; i += 1) {
    const code = randomBackupCode();
    codes.push(code);
    hashes.push(hashBackupCode(salt, normalizeBackupCode(code)));
  }
  return { codes, salt, hashes };
}

// ── OS 2FA Unlock Cookie (JWT, SameSite=Lax — см. обоснование в session-token.ts) ──

export async function issueOs2faCookie(userId: string): Promise<void> {
  const token = await signOs2faToken(userId);
  const store = await cookies();
  store.set(OS_2FA_COOKIE_NAME, token, authCookieOptions(OS_2FA_MAX_AGE_SECONDS));
}

export async function clearOs2faCookie(): Promise<void> {
  const store = await cookies();
  try {
    store.delete(OS_2FA_COOKIE_NAME);
  } catch {
    /* cookie недоступна вне контекста ответа */
  }
}

/** Проверяет, разблокирована ли ОС в текущей сессии для данного пользователя. */
export async function isOs2faUnlocked(userId: string): Promise<boolean> {
  const store = await cookies();
  const session = await inspectSessionToken(store.get(SESSION_COOKIE_NAME)?.value);
  if (!session || session.subject !== userId) return false;
  if (!(await inspectOs2faForSession(store.get(OS_2FA_COOKIE_NAME)?.value, session))) return false;

  const db = await getDb();
  const doc = await db.collection<OsTwoFactorDoc>(COL.osTwoFactor).findOne(
    { user_id: userId, enabled: true },
    { projection: { enabled: 1 } },
  );
  return Boolean(doc?.enabled);
}

// ── Бизнес-логика настройки и проверки 2FA ─────────────────────────────────

export async function writeSecurityAudit(userId: string, action: string, meta?: Record<string, unknown>): Promise<void> {
  try {
    const db = await getDb();
    await db.collection(COL.auditLog).insertOne({
      school_id: "os-security",
      user_id: userId,
      action,
      meta: meta ?? {},
      created_at: new Date(),
    });
  } catch {
    /* аудит не должен блокировать основной поток */
  }
}

export interface Os2faStatusView {
  configured: boolean;
  unlocked: boolean;
  lockedUntil?: string | null;
  backupCodesRemaining: number;
  qrDataUrl?: string;
  manualSecret?: string;
  issuer: string;
}

export async function getOrInitOs2faStatus(userId: string, email: string): Promise<Os2faStatusView> {
  const db = await getDb();
  const col = db.collection<OsTwoFactorDoc>(COL.osTwoFactor);
  const now = new Date();
  let doc = await col.findOne({ user_id: userId });

  if (doc?.enabled) {
    const unlocked = await isOs2faUnlocked(userId);
    const lockedUntil = doc.locked_until && doc.locked_until > now ? doc.locked_until.toISOString() : null;
    return {
      configured: true,
      unlocked,
      lockedUntil,
      backupCodesRemaining: doc.backup_hashes?.length ?? 0,
      issuer: "Mekty OS",
    };
  }

  let plainSecret = doc?.pending_secret_enc ? decryptTotpSecret(doc.pending_secret_enc) : null;
  if (!plainSecret) {
    plainSecret = generateTotpSecret();
    const enc = encryptTotpSecret(plainSecret);
    await col.updateOne(
      { user_id: userId },
      {
        $set: {
          pending_secret_enc: enc,
          enabled: false,
          updated_at: now,
        },
        $setOnInsert: {
          user_id: userId,
          created_at: now,
          failed_attempts: 0,
        } as Partial<OsTwoFactorDoc>,
      },
      { upsert: true },
    );
    doc = await col.findOne({ user_id: userId });
  }

  const uri = buildOtpAuthUri(email, plainSecret, "Mekty OS");
  const qrDataUrl = await generateQrDataUrl(uri);

  return {
    configured: false,
    unlocked: false,
    lockedUntil: doc?.locked_until && doc.locked_until > now ? doc.locked_until.toISOString() : null,
    backupCodesRemaining: 0,
    qrDataUrl,
    manualSecret: plainSecret,
    issuer: "Mekty OS",
  };
}

export type VerifyOs2faResult =
  | { ok: true; newlyEnrolled: boolean; backupCodes?: string[]; backupCodesRemaining: number }
  | { ok: false; error: string; status: number; lockedUntil?: string };

export async function verifyAndUnlockOs2fa(
  userId: string,
  rawCode: string,
  useBackupCode = false,
): Promise<VerifyOs2faResult> {
  const db = await getDb();
  const col = db.collection<OsTwoFactorDoc>(COL.osTwoFactor);
  const now = new Date();
  const doc = await col.findOne({ user_id: userId });

  if (!doc) {
    return { ok: false, error: "Сначала откройте настройку 2FA и отсканируйте QR-код.", status: 400 };
  }

  if (doc.locked_until && doc.locked_until > now) {
    return {
      ok: false,
      error: "Слишком много неверных попыток 2FA. Попробуйте позже.",
      status: 429,
      lockedUntil: doc.locked_until.toISOString(),
    };
  }

  // Ветка 1: Первичная активация 2FA (сканирование QR при первом входе)
  if (!doc.enabled) {
    if (!doc.pending_secret_enc) {
      return { ok: false, error: "QR-код истёк. Обновите страницу для создания нового.", status: 400 };
    }
    const plainSecret = decryptTotpSecret(doc.pending_secret_enc);
    if (!plainSecret) {
      return { ok: false, error: "Не удалось расшифровать ключ 2FA. Обновите страницу.", status: 500 };
    }
    const matchedStep = verifyTotpCode(plainSecret, rawCode, now.getTime(), null);
    if (matchedStep === null) {
      await recordFailedAttempt(col, userId, doc.failed_attempts ?? 0, now);
      await writeSecurityAudit(userId, "os_2fa_enroll_failed");
      return { ok: false, error: "Неверный 6-значный код. Проверьте время на телефоне и повторите.", status: 400 };
    }

    const { codes, salt, hashes } = generateBackupCodes();
    await col.updateOne(
      { user_id: userId },
      {
        $set: {
          enabled: true,
          secret_enc: doc.pending_secret_enc,
          pending_secret_enc: null,
          verified_at: now,
          last_used_step: matchedStep,
          backup_salt: salt,
          backup_hashes: hashes,
          failed_attempts: 0,
          locked_until: null,
          updated_at: now,
        },
      },
    );
    await issueOs2faCookie(userId);
    await writeSecurityAudit(userId, "os_2fa_enabled");
    return { ok: true, newlyEnrolled: true, backupCodes: codes, backupCodesRemaining: hashes.length };
  }

  // Ветка 2: Повторный вход с одноразовым резервным кодом
  if (useBackupCode) {
    const normalized = normalizeBackupCode(rawCode);
    if (normalized.length !== 8 || !doc.backup_salt || !doc.backup_hashes?.length) {
      await recordFailedAttempt(col, userId, doc.failed_attempts ?? 0, now);
      await writeSecurityAudit(userId, "os_2fa_backup_failed");
      return { ok: false, error: "Неверный резервный код.", status: 400 };
    }
    const candidateHash = hashBackupCode(doc.backup_salt, normalized);
    const matchIndex = doc.backup_hashes.findIndex((h) => timingSafeStringEqual(h, candidateHash));
    if (matchIndex === -1) {
      await recordFailedAttempt(col, userId, doc.failed_attempts ?? 0, now);
      await writeSecurityAudit(userId, "os_2fa_backup_failed");
      return { ok: false, error: "Неверный или уже использованный резервный код.", status: 400 };
    }

    const remaining = doc.backup_hashes.filter((_, idx) => idx !== matchIndex);
    await col.updateOne(
      { user_id: userId },
      {
        $set: {
          backup_hashes: remaining,
          failed_attempts: 0,
          locked_until: null,
          updated_at: now,
        },
      },
    );
    await issueOs2faCookie(userId);
    await writeSecurityAudit(userId, "os_2fa_backup_used", { remaining: remaining.length });
    return { ok: true, newlyEnrolled: false, backupCodesRemaining: remaining.length };
  }

  // Ветка 3: Стандартный вход с 6-значным TOTP-кодом
  const checked = await consumeEnabledTotp(col, doc, rawCode, now);
  if (!checked.ok) return checked;
  await issueOs2faCookie(userId);
  await writeSecurityAudit(userId, "os_2fa_verified");
  return { ok: true, newlyEnrolled: false, backupCodesRemaining: doc.backup_hashes?.length ?? 0 };
}

type Os2faFailure = { ok: false; error: string; status: number; lockedUntil?: string };

/** Проверяет TOTP-код включённой 2FA (анти-replay, счётчик неудач); при успехе фиксирует шаг. */
async function consumeEnabledTotp(
  col: Collection<OsTwoFactorDoc>,
  doc: OsTwoFactorDoc,
  rawCode: string,
  now: Date,
): Promise<{ ok: true } | Os2faFailure> {
  const userId = doc.user_id;
  if (doc.locked_until && doc.locked_until > now) {
    return {
      ok: false,
      error: "Слишком много неверных попыток 2FA. Попробуйте позже.",
      status: 429,
      lockedUntil: doc.locked_until.toISOString(),
    };
  }
  if (!doc.secret_enc) {
    return { ok: false, error: "Ключ 2FA повреждён. Обратитесь к администратору.", status: 500 };
  }
  const plainSecret = decryptTotpSecret(doc.secret_enc);
  if (!plainSecret) {
    return { ok: false, error: "Не удалось проверить ключ 2FA.", status: 500 };
  }
  const matchedStep = verifyTotpCode(plainSecret, rawCode, now.getTime(), doc.last_used_step);
  if (matchedStep === null) {
    await recordFailedAttempt(col, userId, doc.failed_attempts ?? 0, now);
    await writeSecurityAudit(userId, "os_2fa_verify_failed");
    return {
      ok: false,
      error: "Неверный или уже использованный код. Дождитесь нового 6-значного кода.",
      status: 400,
    };
  }
  await col.updateOne(
    { user_id: userId },
    { $set: { last_used_step: matchedStep, failed_attempts: 0, locked_until: null, updated_at: now } },
  );
  return { ok: true };
}

// ── Управление 2FA из профиля и админки ────────────────────────────────────

export interface Os2faSummary {
  enabled: boolean;
  verifiedAt: string | null;
  backupCodesRemaining: number;
}

export async function getOs2faSummary(userId: string): Promise<Os2faSummary> {
  const db = await getDb();
  const doc = await db.collection<OsTwoFactorDoc>(COL.osTwoFactor).findOne(
    { user_id: userId },
    { projection: { enabled: 1, verified_at: 1, backup_hashes: 1 } },
  );
  return {
    enabled: Boolean(doc?.enabled),
    verifiedAt: doc?.enabled && doc.verified_at ? doc.verified_at.toISOString() : null,
    backupCodesRemaining: doc?.enabled ? (doc.backup_hashes?.length ?? 0) : 0,
  };
}

/** Подтверждение личности текущим 6-значным кодом включённой 2FA. */
export async function verifyCurrentOs2faCode(userId: string, rawCode: string): Promise<{ ok: true } | Os2faFailure> {
  const db = await getDb();
  const col = db.collection<OsTwoFactorDoc>(COL.osTwoFactor);
  const doc = await col.findOne({ user_id: userId, enabled: true });
  if (!doc) return { ok: false, error: "Двухфакторная защита ещё не настроена.", status: 400 };
  return consumeEnabledTotp(col, doc, rawCode, new Date());
}

/** Новые 8 резервных кодов взамен старых. Вызывать только после подтверждения личности. */
export async function regenerateOs2faBackupCodes(userId: string): Promise<string[] | null> {
  const db = await getDb();
  const { codes, salt, hashes } = generateBackupCodes();
  const res = await db.collection<OsTwoFactorDoc>(COL.osTwoFactor).updateOne(
    { user_id: userId, enabled: true },
    { $set: { backup_salt: salt, backup_hashes: hashes, updated_at: new Date() } },
  );
  if (res.matchedCount === 0) return null;
  await writeSecurityAudit(userId, "os_2fa_backup_regenerated");
  return codes;
}

/** Шаг 1 перепривязки: новый ключ и QR (старый продолжает работать до подтверждения). */
export async function startOs2faRebind(
  userId: string,
  email: string,
): Promise<{ qrDataUrl: string; manualSecret: string } | null> {
  const db = await getDb();
  const now = new Date();
  const plainSecret = generateTotpSecret();
  const res = await db.collection<OsTwoFactorDoc>(COL.osTwoFactor).updateOne(
    { user_id: userId, enabled: true },
    { $set: { pending_secret_enc: encryptTotpSecret(plainSecret), pending_created_at: now, updated_at: now } },
  );
  if (res.matchedCount === 0) return null;
  await writeSecurityAudit(userId, "os_2fa_rebind_started");
  const qrDataUrl = await generateQrDataUrl(buildOtpAuthUri(email, plainSecret, "Mekty OS"));
  return { qrDataUrl, manualSecret: plainSecret };
}

/** Шаг 2 перепривязки: код из нового приложения заменяет ключ и выдаёт новые резервные коды. */
export async function confirmOs2faRebind(
  userId: string,
  rawCode: string,
): Promise<{ ok: true; backupCodes: string[] } | Os2faFailure> {
  const db = await getDb();
  const col = db.collection<OsTwoFactorDoc>(COL.osTwoFactor);
  const now = new Date();
  const doc = await col.findOne({ user_id: userId, enabled: true });
  if (doc?.locked_until && doc.locked_until > now) {
    return { ok: false, error: "Слишком много неверных попыток 2FA. Попробуйте позже.", status: 429, lockedUntil: doc.locked_until.toISOString() };
  }
  const fresh = doc?.pending_created_at && now.getTime() - doc.pending_created_at.getTime() < PENDING_REBIND_TTL_MS;
  const plainSecret = doc?.pending_secret_enc && fresh ? decryptTotpSecret(doc.pending_secret_enc) : null;
  if (!doc || !plainSecret) {
    return { ok: false, error: "Новый QR-код устарел. Начните перепривязку заново.", status: 400 };
  }
  const matchedStep = verifyTotpCode(plainSecret, rawCode, now.getTime(), null);
  if (matchedStep === null) {
    await recordFailedAttempt(col, userId, doc.failed_attempts ?? 0, now);
    await writeSecurityAudit(userId, "os_2fa_rebind_failed");
    return { ok: false, error: "Неверный код из нового приложения. Проверьте время на телефоне.", status: 400 };
  }
  const { codes, salt, hashes } = generateBackupCodes();
  await col.updateOne(
    { user_id: userId },
    {
      $set: {
        secret_enc: doc.pending_secret_enc,
        pending_secret_enc: null,
        pending_created_at: null,
        verified_at: now,
        last_used_step: matchedStep,
        backup_salt: salt,
        backup_hashes: hashes,
        failed_attempts: 0,
        locked_until: null,
        updated_at: now,
      },
    },
  );
  await issueOs2faCookie(userId);
  await writeSecurityAudit(userId, "os_2fa_rebound");
  return { ok: true, backupCodes: codes };
}

/**
 * Полный сброс привязки 2FA (админ или сброс пароля по почте): при следующем
 * входе пользователь заново сканирует QR-код. Возвращает true, если привязка была.
 */
export async function resetOs2faBinding(
  userId: string,
  reason: "admin_reset" | "password_reset",
  actorId?: string,
): Promise<boolean> {
  const db = await getDb();
  const res = await db.collection<OsTwoFactorDoc>(COL.osTwoFactor).deleteOne({ user_id: userId });
  await writeSecurityAudit(userId, "os_2fa_reset", { reason, ...(actorId ? { actor_id: actorId } : {}) });
  return res.deletedCount > 0;
}

async function recordFailedAttempt(
  col: Collection<OsTwoFactorDoc>,
  userId: string,
  prevFailures: number,
  now: Date,
): Promise<void> {
  const nextFailures = prevFailures + 1;
  const shouldLock = nextFailures >= MAX_FAILED_ATTEMPTS;
  await col.updateOne(
    { user_id: userId },
    {
      $set: {
        failed_attempts: shouldLock ? 0 : nextFailures,
        locked_until: shouldLock ? new Date(now.getTime() + LOCKOUT_MS) : null,
        updated_at: now,
      },
    },
  );
}
