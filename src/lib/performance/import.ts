/**
 * Разбор таблиц успеваемости в единую карту результатов.
 *
 * Два вида таблиц:
 * - «длинный» шаблон Mekty: одна строка — одна оценка
 *   (Класс | Ученик | Предмет | Тема | Раздел | Вид работы | Дата | Балл | Макс. балл | Посещаемость),
 *   заголовки на русском или казахском;
 * - «широкий» журнал (выгрузка электронного журнала, например BilimClass):
 *   строка — ученик, столбцы — даты уроков, в клетках 1–10 или Н/Б/П/ОП;
 *   класс, предмет и тема по умолчанию приходят из формы.
 * Ошибки собираются построчно и не останавливают разбор остальных строк.
 */
import { normalizeRecord } from "./repo";
import type { AttendanceMark, PerformanceKind, PerformanceRecord, PerformanceSource } from "./types";

export interface ImportDefaults {
  ownerId: string;
  schoolId?: string | null;
  source: PerformanceSource;
  className?: string;
  subject?: string;
  /** Тема для широкого журнала, если в файле нет строки тем. */
  topic?: string;
  /** Сегодня — для дат без года (01.09) в широком журнале. */
  today?: Date;
}

export interface ImportRowError {
  row: number;
  message: string;
}

export interface ParsedImport {
  layout: "long" | "wide";
  records: PerformanceRecord[];
  errors: ImportRowError[];
}

const MAX_ERRORS = 200;
const FALLBACK_TOPIC = "Тема не указана";

type Field =
  | "className"
  | "studentName"
  | "subject"
  | "topic"
  | "section"
  | "kind"
  | "date"
  | "score"
  | "maxScore"
  | "attendance";

/** Порядок важен: «Макс. балл» проверяется раньше «Балл», «Вид работы» раньше «Раздел». */
const HEADER_ALIASES: [Field, RegExp][] = [
  ["maxScore", /макс|max|ең жоғары|ең көп/],
  ["kind", /вид|тип|жұмыс түрі|түрі|kind/],
  ["attendance", /посещ|қатыс|attendance|явка/],
  ["className", /^класс|^сынып|class/],
  ["studentName", /ученик|учащ|фио|ф\.и\.о|оқушы|аты|student|name/],
  ["subject", /предмет|пән|subject/],
  ["topic", /тема|тақырып|topic/],
  ["section", /раздел|бөлім|section/],
  ["date", /дата|күн|date/],
  ["score", /балл|оценк|баға|ұпай|результат|нәтиже|score|grade|%/],
];

const norm = (s: string) => String(s ?? "").toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/\s+/g, " ").trim();

function headerField(cell: string): Field | null {
  const c = norm(cell);
  if (!c) return null;
  for (const [field, re] of HEADER_ALIASES) if (re.test(c)) return field;
  return null;
}

export function parseKind(raw: string): PerformanceKind | null {
  const v = norm(raw);
  if (!v) return "current";
  if (/соч|тжб|soch/.test(v)) return "soch";
  if (/сор|бжб|sor/.test(v)) return "sor";
  if (/тест|test|контрол|бақылау/.test(v)) return "test";
  if (/дз|домаш|үй жұм|homework/.test(v)) return "homework";
  if (/посещ|қатыс|attendance/.test(v)) return "attendance";
  if (/тек|ағым|current|урок|сабақ/.test(v)) return "current";
  return null;
}

/** Н/НБ — без причины, Б — болел, П/УП — уважительная причина, ОП — опоздание. */
export function parseAttendance(raw: string): AttendanceMark | null | "invalid" {
  const v = norm(raw).replace(/[.\s]/g, "");
  if (!v) return null;
  if (/^(н|нб|н\/б|отс|отсутств|ж|жоқ|absent)$/.test(v)) return "absent";
  if (/^(б|бол|болел|с|сырқат|sick)$/.test(v)) return "sick";
  if (/^(п|уп|ув|уваж|уважит|excused|сс)$/.test(v)) return "excused";
  if (/^(оп|опозд|кешік|late)$/.test(v)) return "late";
  if (/^(\+|был|присут|қатысты|present|да|1)$/.test(v)) return "present";
  return "invalid";
}

const pad = (n: number) => String(n).padStart(2, "0");

function validYmd(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** dd.mm.yyyy, dd.mm.yy, dd/mm/yyyy, yyyy-mm-dd, серийный номер Excel; dd.mm — год учебного года от today. */
export function parseDate(raw: string, today: Date = new Date()): string | null {
  const v = String(raw ?? "").trim();
  if (!v) return null;
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return validYmd(+m[1]!, +m[2]!, +m[3]!);
  m = v.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/);
  if (m) {
    const y = m[3]!.length === 2 ? 2000 + +m[3]! : +m[3]!;
    return validYmd(y, +m[2]!, +m[1]!);
  }
  m = v.match(/^(\d{1,2})[./](\d{1,2})$/);
  if (m) {
    const startYear = today.getUTCMonth() >= 7 ? today.getUTCFullYear() : today.getUTCFullYear() - 1;
    const month = +m[2]!;
    return validYmd(month >= 8 ? startYear : startYear + 1, month, +m[1]!);
  }
  if (/^\d{5}(\.\d+)?$/.test(v)) {
    const serial = Math.floor(Number(v));
    if (serial < 20000 || serial > 80000) return null;
    // Excel считает от 1899-12-30 (с учётом его ошибки про 1900 год).
    return new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000).toISOString().slice(0, 10);
  }
  return null;
}

const toNum = (s: string) => {
  const n = Number(String(s).replace(",", ".").replace(/\s/g, ""));
  return String(s).trim() && Number.isFinite(n) ? n : null;
};

interface Score {
  scorePct: number;
  rawScore: number | null;
  maxScore: number | null;
}

/** «85%», «8/10», «15» + макс. 20, «8» (оценка 1–10 → ×10), «85» (процент). */
export function parseScore(raw: string, maxRaw = ""): Score | null | "invalid" {
  const v = String(raw ?? "").trim();
  if (!v) return null;
  const pct = v.match(/^(\d+(?:[.,]\d+)?)\s*%$/);
  if (pct) {
    const p = toNum(pct[1]!)!;
    return p <= 100 ? { scorePct: p, rawScore: null, maxScore: null } : "invalid";
  }
  const frac = v.match(/^(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)$/);
  const score = frac ? toNum(frac[1]!) : toNum(v);
  const max = frac ? toNum(frac[2]!) : toNum(maxRaw);
  if (score === null || score < 0) return "invalid";
  if (max !== null) {
    if (max <= 0 || score > max) return "invalid";
    return { scorePct: (score / max) * 100, rawScore: score, maxScore: max };
  }
  if (score <= 10) return { scorePct: score * 10, rawScore: score, maxScore: 10 };
  if (score <= 100) return { scorePct: score, rawScore: null, maxScore: null };
  return "invalid";
}

/** Одна строка шаблона (из файла, JSON-API или агента) → запись или текст ошибки. */
export function recordFromFields(
  f: Partial<Record<Field, string>>,
  defaults: ImportDefaults,
  sourceRef: string,
): PerformanceRecord | string {
  const studentName = (f.studentName ?? "").trim();
  if (!studentName) return "нет ФИО ученика";
  const className = (f.className || defaults.className || "").trim();
  if (!className) return "не указан класс";
  const subject = (f.subject || defaults.subject || "").trim();
  if (!subject) return "не указан предмет";
  const date = parseDate(f.date ?? "", defaults.today);
  if (!date) return `не распознана дата «${f.date ?? ""}»`;
  let kind = parseKind(f.kind ?? "");
  if (!kind) return `неизвестный вид работы «${f.kind}»`;
  const att = parseAttendance(f.attendance ?? "");
  if (att === "invalid") return `неизвестная отметка посещаемости «${f.attendance}»`;
  const score = kind === "attendance" ? null : parseScore(f.score ?? "", f.maxScore ?? "");
  if (score === "invalid") return `не распознан балл «${f.score}»${f.maxScore ? ` из ${f.maxScore}` : ""}`;
  if (!score && !att) return "нет ни балла, ни отметки посещаемости";
  if (!score) kind = "attendance";
  const record = normalizeRecord({
    ownerId: defaults.ownerId,
    schoolId: defaults.schoolId ?? null,
    className,
    subject,
    studentName,
    topic: (f.topic || defaults.topic || (score ? FALLBACK_TOPIC : "")).trim(),
    section: f.section || null,
    kind,
    scorePct: score?.scorePct ?? null,
    rawScore: score?.rawScore ?? null,
    maxScore: score?.maxScore ?? null,
    attendance: att,
    date,
    source: defaults.source,
    sourceRef,
  });
  return record ?? "строка не прошла проверку";
}

function findLongHeader(rows: string[][]): { index: number; map: Map<number, Field> } | null {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const map = new Map<number, Field>();
    const seen = new Set<Field>();
    rows[i]!.forEach((cell, col) => {
      const f = headerField(cell);
      if (f && !seen.has(f)) {
        map.set(col, f);
        seen.add(f);
      }
    });
    if (seen.has("studentName") && seen.has("date") && (seen.has("score") || seen.has("attendance"))) return { index: i, map };
  }
  return null;
}

function parseLong(rows: string[][], header: { index: number; map: Map<number, Field> }, d: ImportDefaults): ParsedImport {
  const records: PerformanceRecord[] = [];
  const errors: ImportRowError[] = [];
  for (let i = header.index + 1; i < rows.length; i++) {
    const row = rows[i]!;
    if (!row.some((c) => String(c ?? "").trim())) continue;
    const fields: Partial<Record<Field, string>> = {};
    for (const [col, field] of header.map) fields[field] = String(row[col] ?? "").trim();
    const res = recordFromFields(fields, d, `row:${i + 1}`);
    if (typeof res === "string") {
      if (errors.length < MAX_ERRORS) errors.push({ row: i + 1, message: res });
    } else records.push(res);
  }
  return { layout: "long", records, errors };
}

interface WideColumn {
  col: number;
  date: string;
  kind: PerformanceKind;
}

function findWideHeader(rows: string[][], today: Date | undefined): { index: number; nameCol: number; cols: WideColumn[] } | null {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const row = rows[i]!;
    const cols: WideColumn[] = [];
    let lastDate: string | null = null;
    row.forEach((cell, col) => {
      const date = parseDate(cell, today);
      if (date) {
        lastDate = date;
        cols.push({ col, date, kind: "current" });
        return;
      }
      // Столбцы СОР/СОЧ без даты относим к дате ближайшего урока слева.
      const k = /сор|соч|бжб|тжб/.test(norm(cell)) ? parseKind(cell) : null;
      if (k && lastDate) cols.push({ col, date: lastDate, kind: k });
    });
    if (cols.filter((c) => c.kind === "current").length < 2) continue;
    let nameCol = row.findIndex((c) => headerField(c) === "studentName");
    if (nameCol < 0) nameCol = /^(№|n|#)$/i.test(String(row[0] ?? "").trim()) ? 1 : 0;
    if (cols.some((c) => c.col === nameCol)) continue;
    return { index: i, nameCol, cols };
  }
  return null;
}

function parseWide(rows: string[][], header: NonNullable<ReturnType<typeof findWideHeader>>, d: ImportDefaults): ParsedImport {
  const records: PerformanceRecord[] = [];
  const errors: ImportRowError[] = [];
  const topicByCol = new Map<number, string>();
  const addError = (row: number, message: string) => {
    if (errors.length < MAX_ERRORS) errors.push({ row, message });
  };
  if (!d.className?.trim() || !d.subject?.trim()) {
    return { layout: "wide", records, errors: [{ row: header.index + 1, message: "для журнала укажите класс и предмет в форме" }] };
  }
  for (let i = header.index + 1; i < rows.length; i++) {
    const row = rows[i]!;
    const name = String(row[header.nameCol] ?? "").trim();
    // Строка тем: «Тема»/«Тақырып» в столбце ФИО.
    if (/^(тема|темы|тақырып)/i.test(name)) {
      for (const c of header.cols) {
        const t = String(row[c.col] ?? "").trim();
        if (t) topicByCol.set(c.col, t);
      }
      continue;
    }
    if (!name || /^\d+$/.test(name) || /^(итог|средн|всего|орташа)/i.test(name)) continue;
    for (const c of header.cols) {
      const cell = String(row[c.col] ?? "").trim();
      if (!cell) continue;
      const fields: Partial<Record<Field, string>> = {
        studentName: name,
        date: c.date,
        topic: topicByCol.get(c.col),
        kind: c.kind,
      };
      const att = parseAttendance(cell);
      if (att !== "invalid" && att !== null && !/^\d/.test(cell)) fields.attendance = cell;
      else fields.score = cell;
      const res = recordFromFields(fields, d, `row:${i + 1}:col:${c.col + 1}`);
      if (typeof res === "string") addError(i + 1, `${name}, ${c.date}: ${res}`);
      else records.push(res);
    }
  }
  return { layout: "wide", records, errors };
}

/** Строки таблицы → записи. Сначала ищется шаблон Mekty, затем широкий журнал. */
export function parsePerformanceRows(rows: string[][], defaults: ImportDefaults): ParsedImport {
  const clean = rows.map((r) => r.map((c) => String(c ?? "")));
  const long = findLongHeader(clean);
  if (long) return parseLong(clean, long, defaults);
  const wide = findWideHeader(clean, defaults.today);
  if (wide) return parseWide(clean, wide, defaults);
  return {
    layout: "long",
    records: [],
    errors: [{ row: 1, message: "не найдена строка заголовков: нужен шаблон Mekty или журнал с датами в столбцах" }],
  };
}

/** Записи шаблона в JSON (внешний API, агент) — те же поля, что и в Excel-шаблоне. */
export interface TemplateRow {
  className?: string;
  studentName: string;
  subject?: string;
  topic?: string;
  section?: string;
  kind?: string;
  date: string;
  score?: string | number;
  maxScore?: string | number;
  attendance?: string;
}

export function parseTemplateObjects(items: TemplateRow[], defaults: ImportDefaults): Omit<ParsedImport, "layout"> {
  const records: PerformanceRecord[] = [];
  const errors: ImportRowError[] = [];
  items.forEach((it, i) => {
    const fields: Partial<Record<Field, string>> = {};
    for (const [k, v] of Object.entries(it)) if (v !== undefined && v !== null) fields[k as Field] = String(v);
    const res = recordFromFields(fields, defaults, `item:${i + 1}`);
    if (typeof res === "string") {
      if (errors.length < MAX_ERRORS) errors.push({ row: i + 1, message: res });
    } else records.push(res);
  });
  return { records, errors };
}

/** Строки шаблона для скачивания: заголовок и три примера. */
export const TEMPLATE_ROWS: string[][] = [
  ["Класс", "Ученик (ФИО)", "Предмет", "Тема", "Раздел", "Вид работы", "Дата", "Балл", "Макс. балл", "Посещаемость"],
  ["7А", "Иванов Иван", "Математика", "Десятичные дроби", "Дроби", "текущая", "15.09.2026", "8", "10", ""],
  ["7А", "Иванов Иван", "Математика", "Проценты", "Дроби", "СОР", "02.10.2026", "14", "20", ""],
  ["7А", "Иванов Иван", "Математика", "Проценты", "Дроби", "текущая", "03.10.2026", "", "", "Н"],
];
