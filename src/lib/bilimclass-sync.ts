/**
 * Подготовка данных посещаемости и формативных оценок (1–10)
 * для точного дублирования в электронный журнал BilimClass.kz.
 *
 * Чистый модуль (без зависимостей от MongoDB и server-only):
 * используется и в клиентской модалке предпросмотра, и в API-экспорте, и в юнит-тестах.
 */

export type StudentGender = "M" | "F" | null;
export type JournalAttendanceStatus = "present" | "excused" | "unexcused" | "sick";
export type BilimClassAbsenceCode = "П" | "Н" | "Б";
export type BilimClassRowKind = "grade" | "absence" | "present" | "unmarked";

export interface BilimClassSyncStudent {
  id: string;
  fullName: string;
  className: string;
  gender?: StudentGender;
  subgroup?: string | null;
}

export interface BilimClassSyncEntry {
  studentId: string;
  score: number | null;
  attendance: JournalAttendanceStatus | null;
  bilimclassSyncedAt?: string | null;
  note?: string;
}

export interface BilimClassSyncRow {
  studentId: string;
  fullName: string;
  gender: StudentGender;
  subgroup: string | null;
  localCode: string;
  bilimCode: string;
  kind: BilimClassRowKind;
  synced: boolean;
}

export interface BilimClassSyncBatch {
  index: number;
  totalBatches: number;
  rows: BilimClassSyncRow[];
  prompt: string;
}

export interface BilimClassSyncPlan {
  className: string;
  subgroupLabel: string | null;
  subject: string;
  date: string;
  dateDdMm: string;
  dateDdMmYyyy: string;
  summary: {
    total: number;
    boys: number;
    girls: number;
    unknownGender: number;
    present: number;
    absentTotal: number;
    excused: number;
    unexcused: number;
    sick: number;
    unmarked: number;
    gradedCount: number;
    avgScore: number | null;
    actionsCount: number;
    unsyncedCount: number;
  };
  rows: BilimClassSyncRow[];
  actionRows: BilimClassSyncRow[];
  batches: BilimClassSyncBatch[];
  clipboardText: string;
  csvText: string;
}

/** Официальные коды пропусков в журнале BilimClass.kz. */
export const BILIMCLASS_ABSENCE_MAP: Record<Exclude<JournalAttendanceStatus, "present">, {
  code: BilimClassAbsenceCode;
  labelRu: string;
  labelKz: string;
}> = {
  excused: { code: "П", labelRu: "уважительная причина", labelKz: "дәлелді себеп" },
  unexcused: { code: "Н", labelRu: "без уважительной причины", labelKz: "дәлелсіз себеп" },
  sick: { code: "Б", labelRu: "болел(а)", labelKz: "ауруына байланысты" },
};

export function formatSubgroupLabel(
  subgroup: string | null | undefined,
  lang: "ru" | "kz" = "ru",
): string {
  const raw = (subgroup ?? "").trim();
  if (!raw) return "";
  if (raw === "1") return lang === "kz" ? "1-топша" : "1 подгруппа";
  if (raw === "2") return lang === "kz" ? "2-топша" : "2 подгруппа";
  if (raw === "boys") return lang === "kz" ? "Ұлдар" : "Мальчики";
  if (raw === "girls") return lang === "kz" ? "Қыздар" : "Девочки";
  return raw;
}

export function formatGenderShort(gender: StudentGender, lang: "ru" | "kz" = "ru"): string {
  if (gender === "M") return lang === "kz" ? "Ұл" : "М";
  if (gender === "F") return lang === "kz" ? "Қыз" : "Ж";
  return "—";
}

/**
 * Аккуратная эвристика подсказки пола по типичным русским/казахским отчествам и фамилиям.
 * Для неоднозначных имён возвращает null (учитель всегда может переключить в 1 клик).
 */
export function inferStudentGender(fullName: string): StudentGender {
  const parts = fullName
    .trim()
    .toLocaleLowerCase("ru-RU")
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return null;

  // 1. Отчество / патроним — наиболее надёжный признак.
  for (const part of parts) {
    if (/(?:қызы|кызы|овна|евна|ична|инична)$/u.test(part)) return "F";
    if (/(?:ұлы|улы|ович|евич|ич)$/u.test(part)) return "M";
  }

  // 2. Явные окончания фамилий (первое слово).
  const first = parts[0]!;
  if (first.length >= 4) {
    if (/(?:ова|ева|ёва|ина|ына|ская|цкая|ая)$/u.test(first)) return "F";
    if (/(?:ов|ев|ёв|ин|ын|ский|цкий)$/u.test(first)) return "M";
  }

  return null;
}

/** Экранирование значения для CSV с защитой от Excel formula injection. */
export function escapeBilimCsvCell(value: string | number | null | undefined): string {
  let str = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[;"\n\r,]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDateParts(isoDate: string): { ddMm: string; ddMmYyyy: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return { ddMm: isoDate, ddMmYyyy: isoDate };
  return {
    ddMm: `${match[3]}.${match[2]}`,
    ddMmYyyy: `${match[3]}.${match[2]}.${match[1]}`,
  };
}

function mapEntryToBilimCell(
  entry: BilimClassSyncEntry | undefined,
  lang: "ru" | "kz",
): { localCode: string; bilimCode: string; kind: BilimClassRowKind } {
  if (!entry) {
    return { localCode: "", bilimCode: "", kind: "unmarked" };
  }
  if (typeof entry.score === "number" && Number.isInteger(entry.score) && entry.score >= 1 && entry.score <= 10) {
    return {
      localCode: String(entry.score),
      bilimCode: String(entry.score),
      kind: "grade",
    };
  }
  if (entry.attendance === "excused") {
    return {
      localCode: lang === "kz" ? "ДС" : "УП",
      bilimCode: "П",
      kind: "absence",
    };
  }
  if (entry.attendance === "unexcused") {
    return {
      localCode: lang === "kz" ? "ДЖ" : "НП",
      bilimCode: "Н",
      kind: "absence",
    };
  }
  if (entry.attendance === "sick") {
    return {
      localCode: lang === "kz" ? "А" : "Б",
      bilimCode: "Б",
      kind: "absence",
    };
  }
  if (entry.attendance === "present") {
    return {
      localCode: "✓",
      bilimCode: "",
      kind: "present",
    };
  }
  return { localCode: "", bilimCode: "", kind: "unmarked" };
}

function describeRowActionForAgent(row: BilimClassSyncRow): string {
  if (row.kind === "grade") {
    return `${row.fullName} — оценка ${row.bilimCode}`;
  }
  if (row.bilimCode === "П") {
    return `${row.fullName} — П (уважительная причина)`;
  }
  if (row.bilimCode === "Н") {
    return `${row.fullName} — Н (без уважительной причины)`;
  }
  if (row.bilimCode === "Б") {
    return `${row.fullName} — Б (болел)`;
  }
  return `${row.fullName} — ${row.bilimCode}`;
}

const MAX_PROMPT_LENGTH = 3800;
const MAX_ROWS_PER_BATCH = 15;

function buildBatchPrompt(opts: {
  className: string;
  subgroupLabel: string | null;
  subject: string;
  dateDdMm: string;
  dateDdMmYyyy: string;
  summaryLine: string;
  rows: BilimClassSyncRow[];
  batchIndex: number;
  totalBatches: number;
  markLessonConducted: boolean;
  lessonTopic?: string;
  homework?: string;
}): string {
  const headerLines: string[] = [
    `Открой электронный журнал BilimClass (https://www.bilimclass.kz/2026/control/journal/groups) и продублируй отметки посещаемости и формативные оценки (1–10) за урок.`,
    `Класс: ${opts.className}${opts.subgroupLabel ? ` (${opts.subgroupLabel})` : ""}. Предмет: ${opts.subject}. Дата урока: ${opts.dateDdMmYyyy} (колонка ${opts.dateDdMm}).`,
    `Сводка по уроку: ${opts.summaryLine}.`,
  ];

  if (opts.lessonTopic?.trim()) {
    headerLines.push(`Тема урока: «${opts.lessonTopic.trim().slice(0, 220)}».`);
  }
  if (opts.homework?.trim()) {
    headerLines.push(`Домашнее задание: ${opts.homework.trim().slice(0, 220)}`);
  }
  if (opts.markLessonConducted && opts.batchIndex === 0) {
    headerLines.push(`Если урок за ${opts.dateDdMm} ещё не отмечен как проведённый — отметь проведение урока («Провести урок» / иконка под датой ${opts.dateDdMm}).`);
  }
  if (opts.totalBatches > 1) {
    headerLines.push(`Пакет ${opts.batchIndex + 1} из ${opts.totalBatches}: внеси только перечисленных ниже учеников.`);
  }

  if (opts.rows.length > 0) {
    headerLines.push(`Список ячеек для заполнения на дату ${opts.dateDdMm} (присутствующие без оценки остаются с пустой ячейкой):`);
    opts.rows.forEach((row, idx) => {
      headerLines.push(`${idx + 1}. ${describeRowActionForAgent(row)}`);
    });
  } else {
    headerLines.push(`Все ученики присутствовали без выставленных оценок ФО — ячейки учеников менять не нужно.`);
  }

  headerLines.push(
    `ВАЖНО: сначала вызови requestBatchApproval со всем списком «ученик — дата — значение» этого пакета и дождись явного подтверждения учителя (одно на пакет), затем вноси значения без отдельных вопросов, сверяя сохранение на экране. Не меняй отметки учеников, которых нет в списке, и НЕ нажимай «Закрыть журнал».`,
  );

  return headerLines.join("\n");
}

function splitRowsIntoSafeBatches(
  actionRows: BilimClassSyncRow[],
  baseOpts: {
    className: string;
    subgroupLabel: string | null;
    subject: string;
    dateDdMm: string;
    dateDdMmYyyy: string;
    summaryLine: string;
    markLessonConducted: boolean;
    lessonTopic?: string;
    homework?: string;
  },
): BilimClassSyncBatch[] {
  if (actionRows.length === 0) {
    const prompt = buildBatchPrompt({
      ...baseOpts,
      rows: [],
      batchIndex: 0,
      totalBatches: 1,
    });
    return [{ index: 0, totalBatches: 1, rows: [], prompt: prompt.slice(0, MAX_PROMPT_LENGTH) }];
  }

  // Разбиваем на пакеты так, чтобы каждый пакет содержал не более MAX_ROWS_PER_BATCH строк
  // и итоговый промпт строго укладывался в MAX_PROMPT_LENGTH (< 4000 лимита /api/agents/task).
  const chunks: BilimClassSyncRow[][] = [];
  let current: BilimClassSyncRow[] = [];

  for (const row of actionRows) {
    const candidate = [...current, row];
    const probePrompt = buildBatchPrompt({
      ...baseOpts,
      rows: candidate,
      batchIndex: chunks.length,
      totalBatches: Math.max(chunks.length + 1, 2),
    });
    if (current.length > 0 && (candidate.length > MAX_ROWS_PER_BATCH || probePrompt.length > MAX_PROMPT_LENGTH)) {
      chunks.push(current);
      current = [row];
    } else {
      current = candidate;
    }
  }
  if (current.length > 0) chunks.push(current);

  const totalBatches = chunks.length;
  return chunks.map((rows, index) => ({
    index,
    totalBatches,
    rows,
    prompt: buildBatchPrompt({
      ...baseOpts,
      rows,
      batchIndex: index,
      totalBatches,
    }).slice(0, MAX_PROMPT_LENGTH),
  }));
}

export function buildBilimClassSyncPlan(input: {
  className: string;
  subgroup?: string | null;
  subgroupLabel?: string | null;
  subject: string;
  date: string;
  students: BilimClassSyncStudent[];
  entries: BilimClassSyncEntry[];
  markLessonConducted?: boolean;
  lessonTopic?: string;
  homework?: string;
  lang?: "ru" | "kz";
}): BilimClassSyncPlan {
  const lang = input.lang ?? "ru";
  const { ddMm, ddMmYyyy } = formatDateParts(input.date);
  const subgroupLabel =
    input.subgroupLabel?.trim() || (input.subgroup ? formatSubgroupLabel(input.subgroup, lang) : null);

  const entryByStudent = new Map<string, BilimClassSyncEntry>();
  for (const entry of input.entries) {
    entryByStudent.set(entry.studentId, entry);
  }

  let boys = 0;
  let girls = 0;
  let unknownGender = 0;
  let present = 0;
  let excused = 0;
  let unexcused = 0;
  let sick = 0;
  let unmarked = 0;
  const scores: number[] = [];

  const rows: BilimClassSyncRow[] = input.students.map((st) => {
    if (st.gender === "M") boys += 1;
    else if (st.gender === "F") girls += 1;
    else unknownGender += 1;

    const entry = entryByStudent.get(st.id);
    const mapped = mapEntryToBilimCell(entry, lang);

    if (mapped.kind === "grade") {
      present += 1;
      scores.push(entry!.score!);
    } else if (mapped.kind === "present") {
      present += 1;
    } else if (mapped.kind === "absence") {
      if (entry?.attendance === "excused") excused += 1;
      else if (entry?.attendance === "unexcused") unexcused += 1;
      else if (entry?.attendance === "sick") sick += 1;
    } else {
      unmarked += 1;
    }

    return {
      studentId: st.id,
      fullName: st.fullName,
      gender: st.gender ?? null,
      subgroup: st.subgroup ?? null,
      localCode: mapped.localCode,
      bilimCode: mapped.bilimCode,
      kind: mapped.kind,
      synced: Boolean(entry?.bilimclassSyncedAt),
    };
  });

  const absentTotal = excused + unexcused + sick;
  const avgScore =
    scores.length > 0
      ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
      : null;

  const actionRows = rows.filter((r) => r.kind === "grade" || r.kind === "absence");
  const unsyncedCount = rows.filter((r) => r.kind !== "unmarked" && !r.synced).length;

  const genderPart =
    boys + girls > 0 ? ` (мальчики: ${boys}, девочки: ${girls})` : "";
  const summaryLine = [
    `всего ${rows.length}${genderPart}`,
    `присутствуют ${present}`,
    `отсутствуют ${absentTotal} (П: ${excused}, Н: ${unexcused}, Б: ${sick})`,
    `оценок ФО: ${scores.length}${avgScore !== null ? `, ср. балл ${avgScore}` : ""}`,
  ].join("; ");

  const batches = splitRowsIntoSafeBatches(actionRows, {
    className: input.className,
    subgroupLabel,
    subject: input.subject,
    dateDdMm: ddMm,
    dateDdMmYyyy: ddMmYyyy,
    summaryLine,
    markLessonConducted: Boolean(input.markLessonConducted),
    lessonTopic: input.lessonTopic,
    homework: input.homework,
  });

  const clipboardHeader = [
    `BilimClass — ${input.className}${subgroupLabel ? ` (${subgroupLabel})` : ""} · ${input.subject} · ${ddMmYyyy}`,
    `Итого: ${summaryLine}`,
    `№\tФИО\tПол\tПодгруппа\tЗначение BilimClass`,
  ];
  const clipboardRows = rows.map((r, i) => {
    const val = r.bilimCode || (r.kind === "present" ? "Присутствует" : "—");
    return `${i + 1}\t${r.fullName}\t${formatGenderShort(r.gender, lang)}\t${formatSubgroupLabel(r.subgroup, lang) || "—"}\t${val}`;
  });
  const clipboardText = [...clipboardHeader, ...clipboardRows].join("\n");

  const csvHeader =
    lang === "kz"
      ? ["№", "Оқушының аты-жөні", "Сынып", "Топша", "Жынысы", `Күні (${ddMmYyyy})`, "BilimClass коды", "Мәртебесі"]
      : ["№", "ФИО ученика", "Класс", "Подгруппа", "Пол", `Дата (${ddMmYyyy})`, "Код BilimClass", "Статус"];

  const csvLines = [
    csvHeader.map(escapeBilimCsvCell).join(";"),
    ...rows.map((r, i) => {
      const statusText =
        r.kind === "grade"
          ? lang === "kz" ? "Қатысты (баға)" : "Присутствует (оценка)"
          : r.kind === "present"
            ? lang === "kz" ? "Қатысты" : "Присутствует"
            : r.kind === "absence"
              ? r.localCode
              : lang === "kz" ? "Белгіленбеген" : "Не отмечен";
      return [
        i + 1,
        r.fullName,
        input.className,
        formatSubgroupLabel(r.subgroup, lang) || "",
        formatGenderShort(r.gender, lang),
        r.localCode,
        r.bilimCode,
        statusText,
      ]
        .map(escapeBilimCsvCell)
        .join(";");
    }),
  ];

  return {
    className: input.className,
    subgroupLabel,
    subject: input.subject,
    date: input.date,
    dateDdMm: ddMm,
    dateDdMmYyyy: ddMmYyyy,
    summary: {
      total: rows.length,
      boys,
      girls,
      unknownGender,
      present,
      absentTotal,
      excused,
      unexcused,
      sick,
      unmarked,
      gradedCount: scores.length,
      avgScore,
      actionsCount: actionRows.length,
      unsyncedCount,
    },
    rows,
    actionRows,
    batches,
    clipboardText,
    csvText: "\uFEFF" + csvLines.join("\n"),
  };
}
