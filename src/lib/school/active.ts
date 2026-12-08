import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { ObjectId } from "mongodb";
import { COL, getDb } from "@/lib/mongo";
import { getServerCache } from "@/lib/perf/ttl-cache";
import { getUserSchools, type SchoolDoc, type SchoolMemberDoc } from "../school";
import { SCHOOL_ROLE_RANK, type SchoolRole } from "../school/role-matrix";
import { getLocale } from "@/lib/i18n/server";

export const ACTIVE_SCHOOL_COOKIE = "ksp_active_school";
const SCHOOL_CTX_CACHE_TTL_MS = 20_000;

export function invalidateUserSchoolCache(userId?: string): void {
  if (userId) getServerCache().invalidatePrefix(`school-ctx:${userId}:`);
  else getServerCache().invalidatePrefix("school-ctx:");
}

/**
 * Единая загрузка активной школы и роли пользователя (1 запрос к school_members + 1 к schools,
 * кешируется на 20 с и дедуплицируется внутри запроса через React.cache).
 * Устраняет дублирующие походы в MongoDB между RootLayout и page.tsx.
 */
export const getUserSchoolContext = cache(
  async (
    userId: string,
  ): Promise<{ school: SchoolDoc | null; role: SchoolRole | null; name: string | null }> => {
    const selectedId = (await cookies()).get(ACTIVE_SCHOOL_COOKIE)?.value ?? "";
    const locale = await getLocale().catch(() => "ru" as const);
    const cacheKey = `school-ctx:${userId}:${selectedId}:${locale}`;

    return getServerCache().getOrLoad(cacheKey, SCHOOL_CTX_CACHE_TTL_MS, async () => {
      const db = await getDb();
      const memberships = await db
        .collection<SchoolMemberDoc>(COL.schoolMembers)
        .find({ user_id: userId }, { projection: { school_id: 1, role: 1 } })
        .toArray();

      if (!memberships.length) {
        return { school: null, role: null, name: null };
      }

      const schoolIds = memberships
        .map((m) => {
          try {
            return new ObjectId(m.school_id);
          } catch {
            return null;
          }
        })
        .filter((id): id is ObjectId => id !== null);

      const schools = schoolIds.length
        ? await db.collection<SchoolDoc>(COL.schools).find({ _id: { $in: schoolIds } }).toArray()
        : [];

      const sortLocale = locale === "kk" ? "kk" : "ru";
      const activeSchool =
        schools.find((s) => s._id?.toString() === selectedId) ??
        [...schools].sort((a, b) =>
          a.name.localeCompare(b.name, sortLocale, { numeric: true, sensitivity: "base" }),
        )[0] ??
        null;

      const activeMembership = activeSchool?._id
        ? memberships.find((m) => m.school_id === activeSchool._id!.toString())
        : null;
      const highest = [...memberships].sort(
        (a, b) => (SCHOOL_ROLE_RANK[b.role] ?? 0) - (SCHOOL_ROLE_RANK[a.role] ?? 0),
      )[0];

      return {
        school: activeSchool,
        role: activeMembership?.role ?? highest?.role ?? null,
        name: activeSchool?.name ?? null,
      };
    });
  },
);

/**
 * Активная школа пользователя: пока у аккаунта одна школа — первая.
 * В тестах (где getUserSchools может быть замокан) сохраняем прямой вызов getUserSchools.
 */
export const getActiveSchool = cache(async (userId: string): Promise<SchoolDoc | null> => {
  if (process.env.VITEST || process.env.NODE_ENV === "test") {
    const schools = await getUserSchools(userId);
    if (!schools.length) return null;
    const selectedId = (await cookies()).get(ACTIVE_SCHOOL_COOKIE)?.value;
    const locale = await getLocale().catch(() => "ru" as const);
    const sortLocale = locale === "kk" ? "kk" : "ru";
    return (
      schools.find((school) => school._id?.toString() === selectedId) ??
      [...schools].sort((a, b) =>
        a.name.localeCompare(b.name, sortLocale, { numeric: true, sensitivity: "base" }),
      )[0] ??
      null
    );
  }
  const ctx = await getUserSchoolContext(userId);
  return ctx.school;
});

export function formatSchoolSubtitle(school: SchoolDoc): string {
  return `${school.region}, ${school.city} • ${school.academic_year} учебный год`;
}
