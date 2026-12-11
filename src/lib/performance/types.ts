/**
 * Единая карта результатов («Умная аналитика успеваемости»).
 *
 * Любой источник — Excel/CSV, BilimClass, онлайн-ДЗ Mekty, внешний API, демо —
 * приводится к одной записи: ученик × предмет × тема × дата → процент освоения.
 * Анализ (engine.ts) работает только с этим форматом и не знает об источниках.
 */

export const PERFORMANCE_SOURCES = ["excel", "bilimclass", "assignment", "offline", "api", "demo", "manual", "quiz"] as const;
export type PerformanceSource = (typeof PERFORMANCE_SOURCES)[number];

/** Вид работы: текущая оценка, СОР, СОЧ, тест, домашнее задание, отметка посещаемости. */
export const PERFORMANCE_KINDS = ["current", "sor", "soch", "test", "homework", "attendance"] as const;
export type PerformanceKind = (typeof PERFORMANCE_KINDS)[number];

export const ATTENDANCE_MARKS = ["present", "absent", "excused", "sick", "late"] as const;
export type AttendanceMark = (typeof ATTENDANCE_MARKS)[number];

export interface PerformanceRecord {
  /** Владелец данных: учитель видит только свои записи. */
  ownerId: string;
  /** Школа учителя на момент загрузки — для сводки администрации. */
  schoolId?: string | null;
  className: string;
  subject: string;
  studentName: string;
  /** Нормализованное ФИО: ключ ученика внутри класса (см. studentKeyOf). */
  studentKey: string;
  /** Тема урока/работы; для отметки посещаемости может быть пустой. */
  topic: string;
  section?: string | null;
  kind: PerformanceKind;
  /** Процент освоения 0–100; null — только посещаемость. */
  scorePct: number | null;
  rawScore?: number | null;
  maxScore?: number | null;
  attendance?: AttendanceMark | null;
  /** Дата YYYY-MM-DD. */
  date: string;
  source: PerformanceSource;
  /** Откуда взята запись (строка файла, id урока BilimClass, id попытки ДЗ) — для «Почему?». */
  sourceRef?: string | null;
}

export function studentKeyOf(name: string): string {
  return name.toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const LATIN_TO_CYRILLIC: Record<string, string> = { A: "А", B: "В", C: "С", E: "Е", H: "Н", K: "К", M: "М", O: "О", P: "Р", T: "Т", X: "Х" };
const CLASS_RE = /^(\d{1,2})\s*[-–—]?\s*[«"'“„]?\s*([A-Za-zА-ЯЁа-яёӘәҒғҚқҢңӨөҰұҮүҺһІі])\s*[»"'”]?$/u;

/** «7а», «7-А», «7 «А»», «7A» (латиница) → «7А». Прочие названия («7 класс») — как есть. */
export function normalizeClassName(raw: string): string {
  const v = raw.trim().replace(/\s+/g, " ");
  const m = CLASS_RE.exec(v);
  if (!m) return v;
  const letter = m[2]!.toLocaleUpperCase("ru");
  return `${m[1]}${LATIN_TO_CYRILLIC[letter] ?? letter}`;
}

/** Пороги уровня освоения, %. Совпадают с примером из задания: 42% — пробел, 75% — норма. */
export const MASTERY = { gap: 50, attention: 70, strong: 85 } as const;

export type MasteryLevel = "gap" | "attention" | "ok" | "strong";

/**
 * Пороги анализа владельца (settings.ts). Меняют только подсветку и группировку,
 * не оценки. Снижение: наклон за неделю и общий спад, оба ≤ (отрицательные).
 */
export interface Thresholds {
  gap: number;
  attention: number;
  strong: number;
  declineSlopePerWeek: number;
  declineTotalDrop: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = { ...MASTERY, declineSlopePerWeek: -2, declineTotalDrop: -10 };

export function masteryLevel(pct: number, t: Pick<Thresholds, "gap" | "attention" | "strong"> = MASTERY): MasteryLevel {
  if (pct < t.gap) return "gap";
  if (pct < t.attention) return "attention";
  if (pct < t.strong) return "ok";
  return "strong";
}
