import { z } from "zod";

export const DECK_THEMES = ["network", "lavender", "ocean", "sunset"] as const;
export type DeckTheme = (typeof DECK_THEMES)[number];

export const SLIDE_KINDS = ["title", "mood", "review", "guess", "goals", "infographic", "flow", "list", "cards", "question", "quiz", "groups", "activity", "assessment", "reflection", "homework", "thanks"] as const;
export type SlideKind = (typeof SLIDE_KINDS)[number];

const line = z.string().trim().min(1).max(400);
const lines = (max: number) => z.array(line).max(max).default([]);

export const deckSlideSchema = z.object({
  id: z.string().trim().min(1).max(40),
  kind: z.enum(SLIDE_KINDS),
  title: z.string().trim().min(1).max(200),
  lead: z.string().trim().max(400).default(""),
  /** Большие блоки схемы (flow): данные → обработка → результат. */
  steps: lines(4),
  /** Пункты, карточки или фразы настроя. */
  points: lines(8),
  /** Итоговая плашка внизу: «СКРЫТЫЙ СЛОЙ = ОБРАБОТКА ДАННЫХ». */
  takeaway: z.string().trim().max(160).default(""),
  options: lines(4),
  correctIndex: z.coerce.number().int().min(0).max(3).nullable().default(null),
  /** Что говорит учитель: уходит в заметки докладчика. */
  notes: z.string().trim().max(2000).default(""),
  /** Английское описание картинки без текста. Пусто, если картинка не нужна. */
  imagePrompt: z.string().trim().max(600).default(""),
  /** Сгенерированная иллюстрация в конструкторе (data:image/...), переиспользуется в предпросмотре и PPTX. */
  imageDataUri: z
    .string()
    .max(4_000_000)
    .refine((v) => v === "" || /^data:image\/(?:png|jpeg|jpg|webp|svg\+xml);/i.test(v), "Invalid image data URI")
    .optional()
    .default(""),
});
export type DeckSlide = z.infer<typeof deckSlideSchema>;

export const deckSlidesSchema = z.array(deckSlideSchema).min(1).max(30);

export const SLIDE_KIND_LABELS: Record<SlideKind, string> = {
  title: "Титульный",
  mood: "Настрой на урок",
  review: "Повторение",
  guess: "Определи тему",
  goals: "Цели урока",
  infographic: "Инфографика: понятие и ветви",
  flow: "Схема-конвейер",
  list: "Тезис и пункты",
  cards: "Карточки",
  question: "Вопрос классу",
  quiz: "Тест с ответом по клику",
  groups: "Групповая работа",
  activity: "Работа учеников",
  assessment: "Оценивание",
  reflection: "Рефлексия",
  homework: "Домашнее задание",
  thanks: "Завершение",
};

export const SLIDE_KIND_LABELS_KK: Record<SlideKind, string> = {
  title: "Титулдық слайд",
  mood: "Сабаққа психологиялық ахуал",
  review: "Қайталау",
  guess: "Тақырыпты анықта",
  goals: "Сабақ мақсаттары",
  infographic: "Инфографика: ұғым және тармақтар",
  flow: "Схема-конвейер",
  list: "Тезис және тармақтар",
  cards: "Карточкалар",
  question: "Сыныпқа сұрақ",
  quiz: "Жауабы басу арқылы ашылатын тест",
  groups: "Топтық жұмыс",
  activity: "Оқушылардың жұмысы",
  assessment: "Бағалау",
  reflection: "Рефлексия",
  homework: "Үй тапсырмасы",
  thanks: "Қорытынды",
};

export function slideKindLabel(kind: SlideKind, locale: "ru" | "kk" = "ru"): string {
  return locale === "kk" ? SLIDE_KIND_LABELS_KK[kind] : SLIDE_KIND_LABELS[kind];
}

/** Какие поля нужны макету: конструктор показывает только их. */
export const SLIDE_FIELDS: Record<SlideKind, Array<"lead" | "steps" | "points" | "takeaway" | "options" | "imagePrompt">> = {
  title: ["lead", "imagePrompt"],
  mood: ["points", "imagePrompt"],
  review: ["points", "imagePrompt"],
  guess: ["points", "imagePrompt"],
  goals: ["points"],
  infographic: ["lead", "points", "takeaway"],
  flow: ["lead", "steps", "points", "takeaway"],
  list: ["points", "takeaway", "imagePrompt"],
  cards: ["points", "takeaway"],
  question: ["points"],
  quiz: ["options"],
  groups: ["lead", "points"],
  activity: ["lead", "points"],
  assessment: ["points"],
  reflection: ["points"],
  homework: ["points"],
  thanks: ["lead"],
};

export interface DeckPalette {
  ink: string;
  muted: string;
  net: string;
  accent: string;
  band: string;
  soft: string;
  tones: string[];
}

export const DECK_PALETTES: Record<DeckTheme, DeckPalette> = {
  network: { ink: "1a1f36", muted: "4f566b", net: "dfe3ee", accent: "3f4f9e", band: "3f4f9e", soft: "eef1fa", tones: ["1d786b", "44539c", "c46814", "6545b5", "ba3a62", "1e6fa3"] },
  lavender: { ink: "1c1738", muted: "554f78", net: "e6e0fa", accent: "5f30dc", band: "5f30dc", soft: "f1ebff", tones: ["5f35d1", "2264bf", "b52e75", "187a62", "bf6712", "7042c7"] },
  ocean: { ink: "0e2636", muted: "435d6b", net: "d5eaf2", accent: "0a7299", band: "0a7299", soft: "e6f5fa", tones: ["0c758a", "1e56bd", "177d5d", "bf6610", "3d58bd", "0a6994"] },
  sunset: { ink: "33181b", muted: "6e4e49", net: "f5dfd4", accent: "c24420", band: "c24420", soft: "fff1e8", tones: ["c44a16", "b52658", "b3660c", "7537b3", "bf3732", "a35412"] },
};

export interface InfographicBranch {
  icon: string;
  head: string;
  caption: string;
}

const LEADING_EMOJI = /^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*/u;

/**
 * Ветвь инфографики хранится строкой «🌡️ Числовая форма: Числа, температура»:
 * значок, заголовок плашки и подпись. Отдельных полей нет, чтобы черновики и
 * конструктор работали со старым форматом слайда.
 */
export function parseBranch(point: string): InfographicBranch {
  const emoji = point.match(LEADING_EMOJI);
  const rest = emoji ? point.slice(emoji[0].length) : point;
  const split = rest.search(/\s*[:—–]\s+/);
  if (split < 0) return { icon: emoji?.[1] ?? "", head: rest.trim(), caption: "" };
  const separator = rest.slice(split).match(/^\s*[:—–]\s+/)![0];
  return { icon: emoji?.[1] ?? "", head: rest.slice(0, split).trim(), caption: rest.slice(split + separator.length).trim() };
}

/** Заголовок-тезис как на слайдах учителя: часть после тире выделяется цветом. */
export function splitThesis(title: string): [string, string] {
  const at = title.indexOf(" — ");
  return at > 0 ? [title.slice(0, at + 3), title.slice(at + 3)] : [title, ""];
}

/** Баллы из конца дескриптора: «… — 2 балла», «(1 б.)». */
export function descriptorPoints(text: string): { text: string; points: number | null } {
  const match = text.match(/\s*[—–(-]?\s*(\d+)\s*(?:балл\S*|б\.?|ұпай)\)?\s*$/i);
  return match ? { text: text.slice(0, match.index).trim(), points: Number(match[1]) } : { text: text.trim(), points: null };
}
