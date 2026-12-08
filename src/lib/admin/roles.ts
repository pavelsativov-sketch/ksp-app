/**
 * Платформенные роли и матрица прав (3.2):
 * - user: обычный пользователь платформы (школьная роль определяется в school_members)
 * - platform_moderator: Модератор Платформы — разбор AI-инцидентов, блокировки/разблокировки,
 *   модерация жалоб на контент, без доступа к биллингу, токенам и назначению модераторов.
 * - platform_admin: Администратор Платформы — полный доступ, назначается ТОЛЬКО через ADMIN_USER_IDS.
 */

export type PlatformRole = "user" | "platform_moderator" | "platform_admin";

export const PLATFORM_PERMISSIONS = [
  "platform:safety:read",
  "platform:safety:resolve",
  "platform:safety:unblock",
  "platform:safety:manual_block",
  "platform:reports:moderate",
  "platform:audit:read_own",
  "platform:audit:read_all",
  "platform:moderators:manage",
  "platform:billing:manage",
  "platform:users:manage",
] as const;

export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[number];

export const PLATFORM_ROLE_MATRIX: Record<PlatformRole, readonly PlatformPermission[]> = {
  user: [],
  platform_moderator: [
    "platform:safety:read",
    "platform:safety:resolve",
    "platform:safety:unblock",
    "platform:safety:manual_block",
    "platform:reports:moderate",
    "platform:audit:read_own",
  ],
  platform_admin: [
    "platform:safety:read",
    "platform:safety:resolve",
    "platform:safety:unblock",
    "platform:safety:manual_block",
    "platform:reports:moderate",
    "platform:audit:read_own",
    "platform:audit:read_all",
    "platform:moderators:manage",
    "platform:billing:manage",
    "platform:users:manage",
  ],
};

export function hasPlatformPermission(role: PlatformRole, permission: PlatformPermission): boolean {
  return PLATFORM_ROLE_MATRIX[role].includes(permission);
}

export const PLATFORM_ROLE_LABELS: Record<"ru" | "kk", Record<PlatformRole, string>> = {
  ru: {
    user: "Пользователь",
    platform_moderator: "Модератор Платформы",
    platform_admin: "Администратор Платформы",
  },
  kk: {
    user: "Пайдаланушы",
    platform_moderator: "Платформа модераторы",
    platform_admin: "Платформа әкімшісі",
  },
};
