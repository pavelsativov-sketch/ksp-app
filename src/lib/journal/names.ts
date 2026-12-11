/** Чистые нормализаторы ФИО, класса, предмета и id записей журнала. */
import type { StudentGender } from "@/lib/bilimclass-sync";
import { studentKeyOf } from "@/lib/performance/types";

/** Единый нормализатор ФИО (как в аналитике): регистр, ё→е, пунктуация и лишние пробелы. */
export function normalizeStudentName(name: string): string {
  return studentKeyOf(name);
}

export function cleanStudentDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, " ").slice(0, 100);
}

export function cleanClassName(raw: string | null | undefined, fallbackGrade?: number | null): string {
  const trimmed = (raw ?? "").trim().replace(/\s+/g, " ").slice(0, 32);
  if (trimmed) return trimmed;
  if (fallbackGrade && Number.isFinite(fallbackGrade)) return `${fallbackGrade} класс`;
  return "Общий класс";
}

export function cleanSubjectName(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  return trimmed || "Общий предмет";
}

export function cleanSubgroupValue(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim().replace(/\s+/g, " ").slice(0, 24);
  return trimmed || null;
}

export function cleanGenderValue(raw: string | null | undefined): StudentGender {
  if (raw === "M" || raw === "F") return raw;
  return null;
}

/**
 * Перевод результата ДЗ в 10-балльную шкалу ФО РК (минимум 1, максимум 10 баллов).
 * Если ученик набрал 0 из N, ставится 1 балл (в 10-балльной шкале ФО диапазон 1–10).
 */
export function scaleHomeworkToTen(score: number, maxScore: number): number {
  const safeMax = Math.max(1, maxScore);
  const raw = Math.round((Math.max(0, score) / safeMax) * 10);
  return Math.min(10, Math.max(1, raw));
}

export function makeEntryId(ownerId: string, studentId: string, subject: string, date: string): string {
  return `${ownerId}:${studentId}:${subject.toLowerCase()}:${date}`;
}
