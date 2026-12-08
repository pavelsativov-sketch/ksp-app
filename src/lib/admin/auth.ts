import "server-only";
import { ObjectId } from "mongodb";
import { getCurrentUser, type SessionUser, type UserDoc } from "@/lib/auth";
import { COL, getDb } from "@/lib/mongo";
import { getServerCache } from "@/lib/perf/ttl-cache";
import { checkRateLimitAsync, isDistributedLimiterActive } from "@/lib/rate-limit";
import { hasPlatformPermission, type PlatformPermission, type PlatformRole } from "./roles";

export class AdminError extends Error {
  constructor(public status: 401 | 403 | 400 | 404 | 409 | 429 | 503, message: string, public retryAfter?: number) {
    super(message);
  }
}

function parseHex24EnvList(raw: string | undefined): string[] {
  if (!raw) return [];
  const entries = raw.split(",").map((value) => value.trim());
  if (!entries.length || entries.some((value) => !/^[a-f\d]{24}$/i.test(value))) return [];
  return entries.map((value) => value.toLowerCase());
}

/** Fail closed: never infer privileges from email, user fields, or request input. */
export function isAdminUserId(id: string): boolean {
  if (!/^[a-f\d]{24}$/i.test(id)) return false;
  const entries = parseHex24EnvList(process.env.ADMIN_USER_IDS);
  return entries.includes(id.toLowerCase());
}

export function isModeratorEnvUserId(id: string): boolean {
  if (!/^[a-f\d]{24}$/i.test(id)) return false;
  const entries = parseHex24EnvList(process.env.MODERATOR_USER_IDS);
  return entries.includes(id.toLowerCase());
}

const PLATFORM_ROLE_CACHE_TTL_MS = 30_000;

export function invalidatePlatformRoleCache(userId?: string): void {
  if (userId) getServerCache().invalidate(`platform-role:${userId}`);
  else getServerCache().invalidatePrefix("platform-role:");
}

export async function getPlatformRole(userId: string): Promise<PlatformRole> {
  if (isAdminUserId(userId)) return "platform_admin";
  if (isModeratorEnvUserId(userId)) return "platform_moderator";
  if (!/^[a-f\d]{24}$/i.test(userId)) return "user";
  try {
    return await getServerCache().getOrLoad(
      `platform-role:${userId}`,
      PLATFORM_ROLE_CACHE_TTL_MS,
      async () => {
        const db = await getDb();
        const doc = await db.collection<UserDoc>(COL.users).findOne(
          { _id: new ObjectId(userId) },
          { projection: { platform_role: 1 } },
        );
        return doc?.platform_role === "platform_moderator" ? "platform_moderator" : "user";
      },
    );
  } catch {
    /* fail closed to user */
    return "user";
  }
}

export async function requireAdmin() {
  // getCurrentUser verifies the signed session AND the existing Mongo user/session version.
  const user = await getCurrentUser();
  if (!user) throw new AdminError(401, "Требуется вход.");
  if (!isAdminUserId(user.id)) throw new AdminError(403, "Доступ запрещён.");
  return user;
}

export async function requirePlatformModerator(): Promise<{ user: SessionUser; role: PlatformRole }> {
  const user = await getCurrentUser();
  if (!user) throw new AdminError(401, "Требуется вход.");
  const role = await getPlatformRole(user.id);
  if (role !== "platform_moderator" && role !== "platform_admin") {
    throw new AdminError(403, "Требуются права Модератора Платформы.");
  }
  return { user, role };
}

export async function requirePlatformPermission(
  permission: PlatformPermission,
): Promise<{ user: SessionUser; role: PlatformRole }> {
  const user = await getCurrentUser();
  if (!user) throw new AdminError(401, "Требуется вход.");
  const role = await getPlatformRole(user.id);
  if (!hasPlatformPermission(role, permission)) {
    throw new AdminError(403, `Доступ запрещён: отсутствует право ${permission}.`);
  }
  return { user, role };
}

export async function listPlatformModeratorIds(): Promise<string[]> {
  const ids = new Set<string>([
    ...parseHex24EnvList(process.env.ADMIN_USER_IDS),
    ...parseHex24EnvList(process.env.MODERATOR_USER_IDS),
  ]);
  try {
    const db = await getDb();
    const docs = await db.collection<UserDoc>(COL.users)
      .find({ platform_role: "platform_moderator" }, { projection: { _id: 1 } })
      .toArray();
    for (const d of docs) ids.add(d._id.toString());
  } catch {
    /* best effort */
  }
  return [...ids];
}

export async function setPlatformModeratorRole(
  actorId: string,
  targetUserId: string,
  enabled: boolean,
): Promise<void> {
  if (!isAdminUserId(actorId)) throw new AdminError(403, "Назначать модераторов может только Администратор Платформы.");
  if (!/^[a-f\d]{24}$/i.test(targetUserId)) throw new AdminError(400, "Некорректный ID пользователя.");
  if (actorId.toLowerCase() === targetUserId.toLowerCase()) {
    throw new AdminError(403, "Нельзя изменять собственную платформенную роль.");
  }
  const db = await getDb();
  const nextRole: "user" | "platform_moderator" = enabled ? "platform_moderator" : "user";
  const res = await db.collection<UserDoc>(COL.users).updateOne(
    { _id: new ObjectId(targetUserId) },
    { $set: { platform_role: nextRole } },
  );
  if (res.matchedCount !== 1) throw new AdminError(404, "Пользователь не найден.");
  await db.collection(COL.platformAuditEvents).insertOne({
    actor_id: actorId,
    target_user_id: targetUserId,
    action: enabled ? "platform_moderator.granted" : "platform_moderator.revoked",
    next_role: nextRole,
    created_at: new Date(),
  });
}

export async function limitAdmin(id: string, operation: "read" | "create" | "revoke") {
  if (!await isDistributedLimiterActive()) throw new AdminError(503, "Администрирование временно недоступно.");
  const limit = operation === "read" ? 60 : operation === "create" ? 20 : 60;
  const window = operation === "read" ? 60_000 : 3600_000;
  const rate = await checkRateLimitAsync(`admin:${operation}:${id}`, limit, window);
  if (!rate.ok) throw new AdminError(429, "Слишком много запросов. Попробуйте позже.", Math.max(1, Math.ceil((rate.resetAt - Date.now()) / 1000)));
}
