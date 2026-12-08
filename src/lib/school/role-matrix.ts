export type SchoolRole = "student" | "teacher" | "deputy" | "director" | "admin";

export const SCHOOL_PERMISSIONS = [
  "school:self:read",
  "school:self:ai_tutor",
  "school:members:list",
  "school:members:manage",
  "school:classes:manage",
  "school:students:read_all",
  "school:students:write_all",
  "school:students:read_assigned",
  "school:students:write_assigned",
  "school:reports:read",
  "school:reports:export",
  "school:plans:read_all",
  "school:plans:review",
  "school:plans:approve",
  "school:plans:comment_assigned",
  "school:vsk:read_all",
  "school:vsk:manage",
  "school:safety:review",
  "school:safety:manage",
] as const;

export type SchoolPermission = (typeof SCHOOL_PERMISSIONS)[number];

export const SCHOOL_ADMIN_FORBIDDEN_PERMISSIONS: readonly SchoolPermission[] = [
  "school:plans:review",
  "school:plans:approve",
  "school:plans:comment_assigned",
  "school:safety:manage",
];

/**
 * Default least-privilege policy approved for KSP App.
 * - student: strictly own performance, gaps, recommendations and guarded AI tutor.
 * - teacher: assigned classes only.
 * - deputy (Замы): school-wide analytics, plans review/approval, classes, AI safety review.
 * - director (Руководитель): full school governance including members, audit, and AI safety management.
 * - admin: legacy zero-default school admin; receives no automatic school-data or pedagogical capabilities.
 */
export const SCHOOL_ROLE_MATRIX: Record<SchoolRole, readonly SchoolPermission[]> = {
  student: [
    "school:self:read",
    "school:self:ai_tutor",
  ],
  teacher: [
    "school:students:read_assigned",
    "school:students:write_assigned",
    "school:plans:comment_assigned",
  ],
  deputy: [
    "school:members:list",
    "school:classes:manage",
    "school:students:read_all",
    "school:students:write_all",
    "school:reports:read",
    "school:plans:read_all",
    "school:plans:review",
    "school:plans:approve",
    "school:plans:comment_assigned",
    "school:vsk:read_all",
    "school:safety:review",
  ],
  director: [
    "school:members:list",
    "school:members:manage",
    "school:classes:manage",
    "school:students:read_all",
    "school:students:write_all",
    "school:reports:read",
    "school:reports:export",
    "school:plans:read_all",
    "school:plans:review",
    "school:plans:approve",
    "school:plans:comment_assigned",
    "school:vsk:read_all",
    "school:vsk:manage",
    "school:safety:review",
    "school:safety:manage",
  ],
  admin: [],
};

export const SCHOOL_ROLE_RANK: Record<SchoolRole, number> = {
  student: 1,
  teacher: 2,
  admin: 2,
  deputy: 3,
  director: 4,
};

export function hasSchoolPermission(
  role: SchoolRole,
  grantedPermissions: readonly SchoolPermission[] | undefined,
  permission: SchoolPermission,
): boolean {
  if (role === "admin") {
    if (SCHOOL_ADMIN_FORBIDDEN_PERMISSIONS.includes(permission)) return false;
    return grantedPermissions?.includes(permission) ?? false;
  }
  return SCHOOL_ROLE_MATRIX[role].includes(permission);
}
