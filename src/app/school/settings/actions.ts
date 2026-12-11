"use server";

import { ObjectId } from "mongodb";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { requireSchoolAccess, type SchoolDoc } from "@/lib/school";
import { getDb, COL } from "@/lib/mongo";
import { getDict } from "@/lib/i18n/server";
import { log } from "@/lib/logger";

/** Реквизиты школы, которые может менять директор или администратор школы. */
const detailsSchema = z.object({
  name: z.string().trim().min(2).max(160),
  region: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(120),
  academic_year: z.string().trim().regex(/^\d{4}-\d{4}$/),
  language: z.enum(["ru", "kk"]),
  shifts: z.coerce.number().int().min(1).max(2),
  grading_system: z.enum(["5-point", "10-point"]),
});

/** Реквизиты правят директор и администратор школы (как на странице настроек). */
const EDITOR_ROLES = new Set(["director", "admin"]);

export async function updateSchoolDetailsAction(schoolId: string, formData: FormData): Promise<{ ok: true } | { error: string }> {
  const { locale } = await getDict();
  const kk = locale === "kk";
  const user = await getCurrentUser();
  if (!user) return { error: kk ? "Жүйеге кіріңіз." : "Войдите в систему." };
  if (!ObjectId.isValid(schoolId)) return { error: kk ? "Мектеп табылмады." : "Школа не найдена." };

  const parsed = detailsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: kk ? "Атауын, өңірін, қаласын және оқу жылын (2026-2027) тексеріңіз." : "Проверьте название, область, город и учебный год (2026-2027)." };
  }

  try {
    const member = await requireSchoolAccess(user.id, schoolId);
    if (!EDITOR_ROLES.has(member.role)) return { error: kk ? "Құқық жеткіліксіз." : "Недостаточно прав." };

    const db = await getDb();
    const schools = db.collection<SchoolDoc>(COL.schools);
    const before = await schools.findOne({ _id: new ObjectId(schoolId) });
    if (!before) return { error: kk ? "Мектеп табылмады." : "Школа не найдена." };

    const next = parsed.data;
    const current = { ...before.settings, name: before.name, region: before.region, city: before.city, academic_year: before.academic_year };
    const changed = (Object.keys(next) as (keyof typeof next)[]).filter((key) => current[key] !== next[key]);
    if (changed.length === 0) return { ok: true };

    const now = new Date();
    await schools.updateOne(
      { _id: before._id },
      {
        $set: {
          name: next.name,
          region: next.region,
          city: next.city,
          academic_year: next.academic_year,
          "settings.language": next.language,
          "settings.shifts": next.shifts,
          "settings.grading_system": next.grading_system,
          updated_at: now,
        },
      },
    );
    // Аудит: кто и какие поля изменил (без значений — их видно в самой карточке).
    await db.collection(COL.schoolAuditEvents).insertOne({
      school_id: schoolId,
      actor_id: user.id,
      target_user_id: null,
      action: "school.details_updated",
      resource_type: "school",
      resource_id: changed.join(","),
      created_at: now,
    });
    revalidatePath("/school/settings");
    return { ok: true };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    if (reason.startsWith("Access denied")) return { error: kk ? "Құқық жеткіліксіз." : "Недостаточно прав." };
    log.error("updateSchoolDetails failed", { userId: user.id, reason });
    return { error: kk ? "Сақтау мүмкін болмады. Қайталап көріңіз." : "Не удалось сохранить. Попробуйте ещё раз." };
  }
}
