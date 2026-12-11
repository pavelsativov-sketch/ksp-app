/**
 * ФИО ученика не уходит к ИИ-провайдеру: в промпт подставляется метка,
 * а настоящее имя возвращается в готовый текст уже на сервере.
 */
export type PseudonymLang = "ru" | "kz";

const PLACEHOLDER: Record<PseudonymLang, string> = { ru: "{{УЧЕНИК}}", kz: "{{ОҚУШЫ}}" };
const NEUTRAL: Record<PseudonymLang, string> = { ru: "Ученик", kz: "Оқушы" };
// Модель может перевести или «поправить» метку — ловим все варианты.
const PLACEHOLDER_RE = /\{\{\s*(?:УЧЕНИК|УЧЕНИЦА|ОҚУШЫ|ОКУШЫ|STUDENT)\s*\}\}/giu;

export function studentPlaceholder(lang: PseudonymLang): string {
  return PLACEHOLDER[lang];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Заменяет ФИО целиком и каждую его часть (с падежными окончаниями) на метку. */
export function redactStudentName(text: string, studentName: string, lang: PseudonymLang): string {
  const name = studentName.trim();
  if (!name) return text;
  const placeholder = PLACEHOLDER[lang];
  let out = text;
  const parts = name.split(/[\s.,]+/u).filter((part) => part.length >= 2);
  // Сначала ФИО целиком, затем отдельные части.
  for (const part of [name, ...parts]) {
    // Длинные части ловим с окончанием (Арман → Армана, Сериков → Серикову).
    const suffix = part.length >= 4 ? "\\p{L}{0,3}" : "";
    const re = new RegExp(`(?<!\\p{L})${escapeRegExp(part)}${suffix}(?!\\p{L})`, "giu");
    out = out.replace(re, placeholder);
  }
  return out;
}

/** Возвращает настоящее имя в ответ ИИ; без имени — нейтральное «Ученик»/«Оқушы». */
export function restoreStudentName(text: string, studentName: string, lang: PseudonymLang): string {
  const replacement = studentName.trim() || NEUTRAL[lang];
  return text.replace(PLACEHOLDER_RE, () => replacement);
}
