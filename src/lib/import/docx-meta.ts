/** Метаданные импортированного КСП: класс, четверть, язык, предмет и раздел. */
import type { KspContent } from "@/lib/types/ksp";
import { GOSO_SUBJECT_KZ, resolveRussianSubjectName } from "@/lib/goso/kazakh";
import type { HeaderExtras } from "./docx-tables";

export interface ImportedKspMetadata {
  grade: number;
  quarter: number | null;
  language: "ru" | "kz";
  subjectName: string | null;
  section: string | null;
}

const SUBJECT_PAIRS_BY_LENGTH = Object.entries(GOSO_SUBJECT_KZ).sort(
  (a, b) => Math.max(b[0].length, b[1].length) - Math.max(a[0].length, a[1].length),
);

function matchSubjectFromString(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/\([^)]*\)/g, " ")
    .replace(/[«»"']/g, " ")
    .replace(/(?<![\p{L}\p{N}])(предмет|учебный предмет|пәні|пән)(?![\p{L}\p{N}])/giu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;

  const direct = resolveRussianSubjectName(cleaned);
  if (direct) return direct;

  const lower = cleaned.toLocaleLowerCase("ru-RU");
  for (const [ru, kz] of SUBJECT_PAIRS_BY_LENGTH) {
    if (
      lower.includes(ru.toLocaleLowerCase("ru-RU")) ||
      lower.includes(kz.toLocaleLowerCase("ru-RU"))
    ) {
      return ru;
    }
  }
  return null;
}

function parseQuarterValue(
  quarterRaw: string | undefined,
  sectionText: string | undefined,
  dateStr: string | undefined,
  rawText: string | undefined,
): number | null {
  const parseRomanOrDigit = (s: string): number | null => {
    const trimmed = s.trim();
    const d = trimmed.match(/\b([1-4])\b/);
    if (d) return Number(d[1]);
    const r = trimmed.match(/\b(IV|III|II|I)\b/i);
    if (r) {
      const map: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4 };
      return map[r[1].toUpperCase()] ?? null;
    }
    return null;
  };

  if (quarterRaw) {
    const q = parseRomanOrDigit(quarterRaw);
    if (q) return q;
  }

  const combined = `${sectionText ?? ""}\n${rawText ?? ""}`;
  const explicit =
    combined.match(/(?:^|[^\p{L}\d])([1-4])\s*(?:-?(?:я|ая|ші|шы))?\s*(?:четверт[ьи]|тоқсан)/iu) ??
    combined.match(/(?:четверт[ьи]|тоқсан)\s*[:№-]?\s*([1-4])\b/iu);
  if (explicit) return Number(explicit[1]);

  const romanExplicit =
    combined.match(/\b(IV|III|II|I)\s*(?:четверт[ьи]|тоқсан)/iu) ??
    combined.match(/(?:четверт[ьи]|тоқсан)\s*[:№-]?\s*(IV|III|II|I)\b/iu);
  if (romanExplicit) {
    const map: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4 };
    const found = map[romanExplicit[1].toUpperCase()];
    if (found) return found;
  }

  if (dateStr) {
    const dmy = dateStr.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/);
    const ymd = dateStr.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
    const month = dmy ? Number(dmy[2]) : ymd ? Number(ymd[2]) : NaN;
    if (Number.isInteger(month) && month >= 1 && month <= 12) {
      if (month === 9 || month === 10) return 1;
      if (month === 11 || month === 12) return 2;
      if (month >= 1 && month <= 3) return 3;
      if (month === 4 || month === 5) return 4;
    }
  }

  return null;
}

/**
 * Автоопределение метаданных КСП (класс, четверть, язык, предмет, раздел ДП)
 * по разобранной структуре документа и дополнительным полям шапки.
 */
export function detectImportedKspMeta(
  content: KspContent,
  extras?: HeaderExtras,
): ImportedKspMetadata {
  // 1. Класс (1–11)
  let grade = 5;
  const gradeHeaderMatch = content.header.grade?.match(/\b(1[01]|[1-9])\b/);
  if (gradeHeaderMatch) {
    grade = Number(gradeHeaderMatch[1]);
  } else {
    const codeGrade = content.learningObjectives
      .map((o) => o.code.match(/^(\d{1,2})\.\d+/))
      .find((m) => m && Number(m[1]) >= 1 && Number(m[1]) <= 11);
    if (codeGrade) {
      grade = Number(codeGrade[1]);
    } else {
      const secGrade = content.header.longTermPlanSection?.match(/\b(1[01]|[1-9])\.\d/);
      if (secGrade) grade = Number(secGrade[1]);
    }
  }

  // 2. Язык ("ru" | "kz")
  const sampleText = [
    content.topic,
    content.header.longTermPlanSection,
    content.header.school,
    extras?.subjectRaw ?? "",
    ...content.lessonObjectives,
    content.stages.beginning.teacherActions,
    content.stages.middle.teacherActions,
  ].join(" ");
  const kzLetters = sampleText.match(/[әғқңөұүһіӘҒҚҢӨҰҮҺІ]/g) ?? [];
  const hasKzKeywords = /\b(сабақ мақсаттары|оқу мақсаттары|бағалау критерийлері|сабақ барысы)\b/i.test(
    `${sampleText}\n${extras?.rawText ?? ""}`,
  );
  const language: "ru" | "kz" = kzLetters.length >= 2 || hasKzKeywords ? "kz" : "ru";

  // 3. Предмет
  const subjectName = matchSubjectFromString(extras?.subjectRaw);

  // 4. Четверть
  const quarter = parseQuarterValue(
    extras?.quarterRaw,
    content.header.longTermPlanSection,
    content.header.date,
    extras?.rawText,
  );

  // 5. Раздел ДП
  const section = content.header.longTermPlanSection?.trim() || null;

  return {
    grade,
    quarter,
    language,
    subjectName,
    section,
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
