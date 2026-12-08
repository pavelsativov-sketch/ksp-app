import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { COL, getDb, isMongoConfigured } from "@/lib/mongo";
import { invalidateUserSessionCache } from "@/lib/auth";
import { AdminError } from "@/lib/admin/auth";

/**
 * Аварийные рубильники (kill switches), отзыв доступов и журнал безопасности без ПДн.
 * Закрывает Шаг 4 плана реагирования на утечки (docs/bastion-audit-remediation-plan.md).
 */

export type EmergencySwitchKey =
  | "aiAnalytics"
  | "performanceImport"
  | "performanceExport"
  | "studentLinks";

export interface EmergencyControlsState {
  aiAnalytics: boolean;
  performanceImport: boolean;
  performanceExport: boolean;
  studentLinks: boolean;
  envForced: Record<EmergencySwitchKey, boolean>;
  updatedAt: string | null;
  updatedBy: string | null;
  reason: string | null;
}

interface SystemControlDoc {
  _id: string;
  aiAnalytics?: boolean;
  performanceImport?: boolean;
  performanceExport?: boolean;
  studentLinks?: boolean;
  updated_at?: Date;
  updated_by?: string;
  reason?: string | null;
}

export type SecurityEventType =
  | "auth_login_failed"
  | "auth_sessions_revoked"
  | "api_key_created"
  | "api_key_revoked"
  | "api_key_invalid"
  | "student_link_created"
  | "student_link_revoked"
  | "student_link_pin_failed"
  | "student_links_mass_revoked"
  | "performance_import"
  | "performance_export"
  | "profile_export"
  | "practice_assigned"
  | "emergency_switch_changed"
  | "account_deleted"
  | "ai_output_blocked";

export type SecuritySeverity = "info" | "warn" | "critical";

export interface SecurityEventDoc {
  _id?: ObjectId;
  event_type: SecurityEventType;
  severity: SecuritySeverity;
  actor_id: string | null;
  target_user_id: string | null;
  endpoint: string | null;
  meta: Record<string, string | number | boolean | null>;
  created_at: Date;
}

export interface SecurityEventView {
  id: string;
  eventType: SecurityEventType;
  severity: SecuritySeverity;
  actorId: string | null;
  targetUserId: string | null;
  endpoint: string | null;
  meta: Record<string, string | number | boolean | null>;
  createdAt: string;
}

const CONTROL_DOC_ID = "emergency_controls";
const CACHE_TTL_MS = 5_000;

let controlsCache: { value: EmergencyControlsState; expiresAt: number } | null = null;

const ENV_MAP: Record<EmergencySwitchKey, string> = {
  aiAnalytics: "EMERGENCY_DISABLE_AI_ANALYTICS",
  performanceImport: "EMERGENCY_DISABLE_PERFORMANCE_IMPORT",
  performanceExport: "EMERGENCY_DISABLE_PERFORMANCE_EXPORT",
  studentLinks: "EMERGENCY_DISABLE_STUDENT_LINKS",
};

function isEnvFlagOn(name: string): boolean {
  const raw = (process.env[name] ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function readEnvForced(): Record<EmergencySwitchKey, boolean> {
  return {
    aiAnalytics: isEnvFlagOn(ENV_MAP.aiAnalytics),
    performanceImport: isEnvFlagOn(ENV_MAP.performanceImport),
    performanceExport: isEnvFlagOn(ENV_MAP.performanceExport),
    studentLinks: isEnvFlagOn(ENV_MAP.studentLinks),
  };
}

export function invalidateEmergencyControlsCache(): void {
  controlsCache = null;
}

/** Возвращает актуальное состояние всех аварийных рубильников (env + БД). */
export async function getEmergencyControls(): Promise<EmergencyControlsState> {
  const envForced = readEnvForced();
  const bypassCache = Boolean(process.env.VITEST) || process.env.NODE_ENV === "test";
  if (!bypassCache && controlsCache && controlsCache.expiresAt > Date.now()) {
    return {
      ...controlsCache.value,
      aiAnalytics: envForced.aiAnalytics || controlsCache.value.aiAnalytics,
      performanceImport: envForced.performanceImport || controlsCache.value.performanceImport,
      performanceExport: envForced.performanceExport || controlsCache.value.performanceExport,
      studentLinks: envForced.studentLinks || controlsCache.value.studentLinks,
      envForced,
    };
  }

  let doc: SystemControlDoc | null = null;
  try {
    if (isMongoConfigured()) {
      const db = await getDb();
      doc = await db.collection<SystemControlDoc>(COL.systemControls).findOne({ _id: CONTROL_DOC_ID });
    }
  } catch {
    doc = null;
  }

  const state: EmergencyControlsState = {
    aiAnalytics: envForced.aiAnalytics || Boolean(doc?.aiAnalytics),
    performanceImport: envForced.performanceImport || Boolean(doc?.performanceImport),
    performanceExport: envForced.performanceExport || Boolean(doc?.performanceExport),
    studentLinks: envForced.studentLinks || Boolean(doc?.studentLinks),
    envForced,
    updatedAt: doc?.updated_at instanceof Date ? doc.updated_at.toISOString() : null,
    updatedBy: typeof doc?.updated_by === "string" ? doc.updated_by : null,
    reason: typeof doc?.reason === "string" ? doc.reason : null,
  };

  if (!bypassCache) {
    controlsCache = { value: state, expiresAt: Date.now() + CACHE_TTL_MS };
  }
  return state;
}

/** Быстрая проверка: включён ли аварийный запрет на указанную функцию. */
export async function isEmergencyDisabled(key: EmergencySwitchKey): Promise<boolean> {
  if (isEnvFlagOn(ENV_MAP[key])) return true;
  const state = await getEmergencyControls();
  return state[key];
}

// Запрещённые ключи метаданных: гарантия, что ПДн и секреты никогда не попадут в security_events.
const FORBIDDEN_META_KEY_RE =
  /(student_?name|full_?name|fio|email|phone|password|token|secret|api_?key|authorization|cookie|prompt|raw_?ip|^ip$)/i;

/** Очищает метаданные события безопасности от потенциальных ПДн, секретов и длинных строк. */
export function sanitizeSecurityMeta(
  meta?: Record<string, unknown>,
): Record<string, string | number | boolean | null> {
  const clean: Record<string, string | number | boolean | null> = {};
  if (!meta) return clean;
  for (const [key, value] of Object.entries(meta)) {
    if (FORBIDDEN_META_KEY_RE.test(key)) continue;
    if (value === null || value === undefined) {
      clean[key] = null;
    } else if (typeof value === "number" || typeof value === "boolean") {
      clean[key] = value;
    } else if (typeof value === "string") {
      // Маскируем email и длинные токеноподобные последовательности даже в обычных строках.
      const redacted = value
        .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email]")
        .replace(/\bmk_perf_[A-Za-z0-9_-]{8,}\b/g, "[api-key]")
        .slice(0, 160);
      clean[key] = redacted;
    }
  }
  return clean;
}

/** Запись события безопасности без ПДн (best-effort, не ломает основной поток). */
export async function logSecurityEvent(params: {
  eventType: SecurityEventType;
  severity?: SecuritySeverity;
  actorId?: string | null;
  targetUserId?: string | null;
  endpoint?: string | null;
  meta?: Record<string, unknown>;
}): Promise<void> {
  try {
    if (!isMongoConfigured()) return;
    const db = await getDb();
    await db.collection<SecurityEventDoc>(COL.securityEvents).insertOne({
      event_type: params.eventType,
      severity: params.severity ?? "info",
      actor_id: params.actorId ?? null,
      target_user_id: params.targetUserId ?? null,
      endpoint: params.endpoint ?? null,
      meta: sanitizeSecurityMeta(params.meta),
      created_at: new Date(),
    });
  } catch {
    /* best effort */
  }
}

export async function listRecentSecurityEvents(limit = 60): Promise<SecurityEventView[]> {
  if (!isMongoConfigured()) return [];
  const bounded = Math.max(1, Math.min(200, Math.floor(limit)));
  const db = await getDb();
  const docs = await db
    .collection<SecurityEventDoc>(COL.securityEvents)
    .find({})
    .sort({ created_at: -1 })
    .limit(bounded)
    .toArray();
  return docs.map((d) => ({
    id: d._id ? d._id.toHexString() : "",
    eventType: d.event_type,
    severity: d.severity,
    actorId: d.actor_id,
    targetUserId: d.target_user_id,
    endpoint: d.endpoint,
    meta: d.meta ?? {},
    createdAt: d.created_at instanceof Date ? d.created_at.toISOString() : new Date().toISOString(),
  }));
}

/** Аварийное переключение глобальных рубильников администратором. */
export async function updateEmergencyControls(
  adminId: string,
  patch: Partial<Record<EmergencySwitchKey, boolean>>,
  reason: string,
): Promise<EmergencyControlsState> {
  const cleanReason = reason.trim().slice(0, 240) || "Переключение аварийного режима";
  const db = await getDb();
  const now = new Date();
  const setFields: Record<string, unknown> = {
    updated_at: now,
    updated_by: adminId,
    reason: cleanReason,
  };
  for (const key of ["aiAnalytics", "performanceImport", "performanceExport", "studentLinks"] as const) {
    if (typeof patch[key] === "boolean") setFields[key] = patch[key];
  }
  await db.collection<SystemControlDoc>(COL.systemControls).updateOne(
    { _id: CONTROL_DOC_ID },
    { $set: setFields },
    { upsert: true },
  );
  invalidateEmergencyControlsCache();

  await Promise.allSettled([
    db.collection(COL.adminActions).insertOne({
      admin_id: adminId,
      target_user_id: "platform",
      action: "emergency_switch",
      payload: { ...patch, reason: cleanReason },
      at: now,
    }),
    logSecurityEvent({
      eventType: "emergency_switch_changed",
      severity: "critical",
      actorId: adminId,
      targetUserId: null,
      endpoint: "/api/admin/security/emergency",
      meta: { ...patch, reason: cleanReason },
    }),
  ]);
  return getEmergencyControls();
}

/** Принудительно завершает все активные сессии пользователя (увеличивает session_version). */
export async function forceRevokeUserSessions(
  adminId: string,
  targetUserId: string,
  reason: string,
): Promise<{ userId: string; sessionVersion: number }> {
  if (!ObjectId.isValid(targetUserId)) {
    throw new AdminError(400, "Некорректный ID пользователя.");
  }
  const cleanReason = reason.trim().slice(0, 240) || "Принудительный сброс сессий";
  const db = await getDb();
  const oid = new ObjectId(targetUserId);
  const updated = await db.collection(COL.users).findOneAndUpdate(
    { _id: oid },
    { $inc: { session_version: 1 } },
    { returnDocument: "after", projection: { session_version: 1 } },
  );
  if (!updated) throw new AdminError(404, "Пользователь не найден.");
  invalidateUserSessionCache(targetUserId);

  const sessionVersion = typeof updated.session_version === "number" ? updated.session_version : 1;
  const now = new Date();
  await Promise.allSettled([
    db.collection(COL.adminActions).insertOne({
      admin_id: adminId,
      target_user_id: targetUserId,
      action: "revoke_sessions",
      payload: { sessionVersion, reason: cleanReason },
      at: now,
    }),
    logSecurityEvent({
      eventType: "auth_sessions_revoked",
      severity: "critical",
      actorId: adminId,
      targetUserId,
      endpoint: "/api/admin/security/emergency",
      meta: { sessionVersion, reason: cleanReason },
    }),
  ]);
  return { userId: targetUserId, sessionVersion };
}

/** Отзывает все API-ключи аналитики указанного пользователя. */
export async function adminRevokeAllUserApiKeys(
  adminId: string,
  targetUserId: string,
  reason: string,
): Promise<{ userId: string; deletedCount: number }> {
  if (!ObjectId.isValid(targetUserId)) {
    throw new AdminError(400, "Некорректный ID пользователя.");
  }
  const cleanReason = reason.trim().slice(0, 240) || "Аварийный отзыв API-ключей";
  const db = await getDb();
  const res = await db.collection(COL.performanceApiKeys).deleteMany({ owner_id: targetUserId });
  const now = new Date();
  await Promise.allSettled([
    db.collection(COL.adminActions).insertOne({
      admin_id: adminId,
      target_user_id: targetUserId,
      action: "revoke_api_keys",
      payload: { deletedCount: res.deletedCount, reason: cleanReason },
      at: now,
    }),
    logSecurityEvent({
      eventType: "api_key_revoked",
      severity: "critical",
      actorId: adminId,
      targetUserId,
      endpoint: "/api/admin/security/emergency",
      meta: { deletedCount: res.deletedCount, scope: "user", reason: cleanReason },
    }),
  ]);
  return { userId: targetUserId, deletedCount: res.deletedCount };
}

function randomRevokedHash(): string {
  return createHash("sha256").update(randomBytes(32)).digest("hex");
}

/** Закрывает активные личные ссылки учеников (/my/[token]) — одного учителя или по всей платформе. */
export async function adminRevokeStudentLinks(
  adminId: string,
  scope: { targetUserId: string } | { all: true },
  reason: string,
): Promise<{ revokedCount: number }> {
  const cleanReason = reason.trim().slice(0, 240) || "Аварийное закрытие ссылок учеников";
  const db = await getDb();
  const col = db.collection(COL.performanceStudentLinks);
  const filter: Record<string, unknown> = { revoked_at: null };
  let targetId = "platform";
  if ("targetUserId" in scope) {
    if (!ObjectId.isValid(scope.targetUserId)) {
      throw new AdminError(400, "Некорректный ID пользователя.");
    }
    filter.owner_id = scope.targetUserId;
    targetId = scope.targetUserId;
  }

  // Каждый отозванный документ получает собственный случайный token_hash (индекс unique).
  const activeDocs = await col.find(filter, { projection: { _id: 1 } }).toArray();
  const now = new Date();
  let revokedCount = 0;
  for (const d of activeDocs) {
    const res = await col.updateOne(
      { _id: d._id, revoked_at: null },
      { $set: { revoked_at: now, token_hash: randomRevokedHash(), pin_hash: null } },
    );
    revokedCount += res.modifiedCount;
  }

  await Promise.allSettled([
    db.collection(COL.adminActions).insertOne({
      admin_id: adminId,
      target_user_id: targetId,
      action: "revoke_student_links",
      payload: { revokedCount, scope: targetId === "platform" ? "all" : "user", reason: cleanReason },
      at: now,
    }),
    logSecurityEvent({
      eventType: "student_links_mass_revoked",
      severity: "critical",
      actorId: adminId,
      targetUserId: targetId === "platform" ? null : targetId,
      endpoint: "/api/admin/security/emergency",
      meta: { revokedCount, scope: targetId === "platform" ? "all" : "user", reason: cleanReason },
    }),
  ]);
  return { revokedCount };
}
