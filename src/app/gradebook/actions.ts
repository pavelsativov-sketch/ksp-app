"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { addJournalStudents, matchHomeworkName } from "@/lib/journal";
import { getActiveSchool } from "@/lib/school/active";

type Result = { ok: true } | { ok: false; error: string };

const confirmSchema = z.object({ fullName: z.string().trim().min(2).max(100), className: z.string().trim().min(1).max(32) });
const matchSchema = z.object({ fullName: z.string().trim().min(2).max(100), studentId: z.string().regex(/^[0-9a-f]{24}$/i) });

/** «Неизвестное имя» из ДЗ → новый ученик класса (только по подтверждению учителя). */
export async function confirmUnknownNameAction(input: unknown): Promise<Result> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Войдите в аккаунт" };
  const parsed = confirmSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Некорректные данные" };
  try {
    const school = await getActiveSchool(user.id).catch(() => null);
    await addJournalStudents(user.id, {
      className: parsed.data.className,
      names: [parsed.data.fullName],
      schoolId: school?._id?.toString() ?? null,
    });
    revalidatePath("/gradebook");
    return { ok: true };
  } catch (error) {
    console.error("[gradebook] confirm unknown name failed:", error instanceof Error ? error.message : error);
    return { ok: false, error: "Не удалось добавить ученика" };
  }
}

/** «Неизвестное имя» из ДЗ → другое написание уже известного ученика. */
export async function matchUnknownNameAction(input: unknown): Promise<Result> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Войдите в аккаунт" };
  const parsed = matchSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Некорректные данные" };
  try {
    const ok = await matchHomeworkName(user.id, parsed.data);
    if (!ok) return { ok: false, error: "Ученик не найден" };
    revalidatePath("/gradebook");
    return { ok: true };
  } catch (error) {
    console.error("[gradebook] match unknown name failed:", error instanceof Error ? error.message : error);
    return { ok: false, error: "Не удалось сопоставить имя" };
  }
}
