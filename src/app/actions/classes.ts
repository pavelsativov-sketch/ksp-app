"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import {
  createClass,
  defaultSubgroupsForMode,
  deleteClass,
  renameClass,
  updateClass,
  type ClassSubgroup,
  type SubgroupMode,
} from "@/lib/classes";
import { log } from "@/lib/logger";

export interface ClassFormState {
  error?: string;
  fieldErrors?: Record<string, string>;
  info?: string;
}

const empty: ClassFormState = {};

function revalidateClassPaths() {
  revalidatePath("/profile");
  revalidatePath("/dashboard");
  revalidatePath("/plans/new");
  revalidatePath("/gradebook");
  revalidatePath("/school/classes");
  revalidatePath("/school/students");
  revalidatePath("/school/quality");
}

function parseOptionalInt(raw: FormDataEntryValue | null): number | null {
  const str = String(raw ?? "").trim();
  if (!str) return null;
  const num = Number(str);
  return Number.isInteger(num) ? num : Number.NaN;
}

function parseSubgroupMode(raw: FormDataEntryValue | null): SubgroupMode {
  const val = String(raw ?? "").trim();
  if (val === "numbered" || val === "gender") return val;
  return "none";
}

function parseSubgroupsFromForm(
  formData: FormData,
  mode: SubgroupMode,
  counts: { studentsCount: number | null; boysCount: number | null; girlsCount: number | null },
): ClassSubgroup[] {
  if (mode === "none") return [];
  const defaults = defaultSubgroupsForMode(mode, counts);
  const sg1Name = String(formData.get("subgroup1Name") ?? "").trim();
  const sg2Name = String(formData.get("subgroup2Name") ?? "").trim();
  const sg1Count = parseOptionalInt(formData.get("subgroup1Count"));
  const sg2Count = parseOptionalInt(formData.get("subgroup2Count"));

  return [
    {
      id: defaults[0]?.id ?? "1",
      name: sg1Name || defaults[0]?.name || "1 подгруппа",
      count: Number.isNaN(sg1Count) ? null : sg1Count ?? defaults[0]?.count ?? null,
    },
    {
      id: defaults[1]?.id ?? "2",
      name: sg2Name || defaults[1]?.name || "2 подгруппа",
      count: Number.isNaN(sg2Count) ? null : sg2Count ?? defaults[1]?.count ?? null,
    },
  ];
}

export async function addClassAction(_: ClassFormState, formData: FormData): Promise<ClassFormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Требуется вход" };
  const gradeRaw = String(formData.get("grade") ?? "").trim();
  const studentsCount = parseOptionalInt(formData.get("studentsCount"));
  const boysCount = parseOptionalInt(formData.get("boysCount"));
  const girlsCount = parseOptionalInt(formData.get("girlsCount"));
  if (Number.isNaN(studentsCount) || Number.isNaN(boysCount) || Number.isNaN(girlsCount)) {
    return { error: "Количество учеников должно быть целым числом." };
  }
  const subgroupMode = parseSubgroupMode(formData.get("subgroupMode"));
  const subgroups = parseSubgroupsFromForm(formData, subgroupMode, { studentsCount, boysCount, girlsCount });

  const result = await createClass(user.id, {
    name: String(formData.get("name") ?? ""),
    // Пустая строка = кружок/секция, а не класс.
    grade: gradeRaw ? Number(gradeRaw) : null,
    studentsCount,
    boysCount,
    girlsCount,
    subgroupMode,
    subgroups,
  });
  if (!result.ok) return { error: result.error };
  revalidateClassPaths();
  return { info: `Класс «${result.class.name}» добавлен.` };
}

export async function updateClassAction(_: ClassFormState, formData: FormData): Promise<ClassFormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Требуется вход" };
  const classId = String(formData.get("classId") ?? "");
  const gradeRaw = String(formData.get("grade") ?? "").trim();
  const studentsCount = parseOptionalInt(formData.get("studentsCount"));
  const boysCount = parseOptionalInt(formData.get("boysCount"));
  const girlsCount = parseOptionalInt(formData.get("girlsCount"));
  if (Number.isNaN(studentsCount) || Number.isNaN(boysCount) || Number.isNaN(girlsCount)) {
    return { error: "Количество учеников должно быть целым числом." };
  }
  const subgroupMode = parseSubgroupMode(formData.get("subgroupMode"));
  const subgroups = parseSubgroupsFromForm(formData, subgroupMode, { studentsCount, boysCount, girlsCount });

  const result = await updateClass(user.id, classId, {
    name: String(formData.get("name") ?? ""),
    grade: gradeRaw ? Number(gradeRaw) : null,
    studentsCount,
    boysCount,
    girlsCount,
    subgroupMode,
    subgroups,
  });
  if (!result.ok) return { error: result.error };
  revalidateClassPaths();
  return { info: `Параметры класса «${result.class.name}» сохранены.` };
}

export async function renameClassAction(_: ClassFormState, formData: FormData): Promise<ClassFormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Требуется вход" };
  const result = await renameClass(
    user.id,
    String(formData.get("classId") ?? ""),
    String(formData.get("name") ?? ""),
  );
  if (!result.ok) return { error: result.error };
  revalidateClassPaths();
  return empty;
}

export async function deleteClassAction(_: ClassFormState, formData: FormData): Promise<ClassFormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Требуется вход" };
  const classId = String(formData.get("classId") ?? "");
  const result = await deleteClass(user.id, classId);
  if (!result.ok) return { error: result.error };
  log.info("Класс удалён, планы оставлены без привязки", { userId: user.id, classId });
  revalidateClassPaths();
  return { info: "Класс удалён. Планы остались, но больше не привязаны к нему." };
}

/** Быстрое добавление набора параллелей «1…11» одним действием. */
export async function addAllGradesAction(_: ClassFormState, formData: FormData): Promise<ClassFormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Требуется вход" };
  const letterRaw = String(formData.get("letter") ?? "").trim();
  const letter = letterRaw ? z.string().max(3).parse(letterRaw) : "";
  const grades = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const created: string[] = [];
  // Часть может не создаться (уже существует) — это не ошибка для набора.
  for (const grade of grades) {
    const result = await createClass(user.id, { name: `${grade}${letter}`, grade });
    if (result.ok) created.push(result.class.name);
  }
  revalidateClassPaths();
  if (created.length === 0) return { error: "Все такие классы уже заведены." };
  return { info: `Добавлено: ${created.join(", ")}` };
}
