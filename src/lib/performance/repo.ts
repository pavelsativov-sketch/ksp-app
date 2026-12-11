/**
 * Хранилище единой карты результатов (коллекция performance_results).
 * Учитель видит и меняет только свои записи (owner_id), администрация школы —
 * только агрегаты по school_id (см. listSchoolRecords).
 */
import { createHash } from "node:crypto";
import { COL, getDb } from "@/lib/mongo";
import { filterRecords, type RecordFilter } from "./engine";
import {
  ATTENDANCE_MARKS,
  PERFORMANCE_KINDS,
  PERFORMANCE_SOURCES,
  normalizeClassName,
  studentKeyOf,
  type PerformanceRecord,
  type PerformanceSource,
} from "./types";

/** Сколько записей принимает одна загрузка и сколько читает одна выборка. */
export const MAX_IMPORT_ROWS = 20_000;
const MAX_READ_ROWS = 50_000;

interface PerformanceDoc {
  owner_id: string;
  school_id: string | null;
  class_name: string;
  subject: string;
  student_name: string;
  student_key: string;
  topic: string;
  section: string | null;
  kind: PerformanceRecord["kind"];
  score_pct: number | null;
  raw_score: number | null;
  max_score: number | null;
  attendance: PerformanceRecord["attendance"];
  date: string;
  source: PerformanceSource;
  source_ref: string | null;
  dedupe_key: string;
  /** Загрузка (performance_imports), последней записавшая эту оценку. */
  import_id?: string | null;
  updated_at: Date;
}

/**
 * Источники, где sourceRef — настоящий id (запись журнала, попытка ДЗ). У файлов/API/демо
 * sourceRef — номер строки: пересортированный файл не должен дублировать оценки,
 * поэтому там ключ строится только по содержанию, а sourceRef остаётся для «Почему?».
 */
const ID_REF_SOURCES = new Set<PerformanceSource>(["manual", "assignment", "quiz"]);

/** Одна и та же оценка, загруженная повторно (тот же файл, повторная синхронизация), не дублируется. */
export function dedupeKeyOf(r: PerformanceRecord): string {
  const ref = ID_REF_SOURCES.has(r.source) ? (r.sourceRef ?? "") : "";
  return createHash("sha256")
    .update([r.className, r.subject, r.studentKey, r.topic, r.kind, r.date, r.source, ref].join("\u0001"))
    .digest("hex")
    .slice(0, 32);
}

const clampPct = (v: number) => Math.min(100, Math.max(0, Math.round(v * 10) / 10));

/** Приводит запись к безопасному виду: обрезает строки, проверяет перечисления и дату. Ошибка — null. */
export function normalizeRecord(input: Omit<PerformanceRecord, "studentKey"> & { studentKey?: string }): PerformanceRecord | null {
  const className = normalizeClassName(String(input.className ?? "")).slice(0, 40);
  const subject = String(input.subject ?? "").trim().slice(0, 120);
  const studentName = String(input.studentName ?? "").trim().replace(/\s+/g, " ").slice(0, 160);
  const topic = String(input.topic ?? "").trim().replace(/\s+/g, " ").slice(0, 240);
  const date = String(input.date ?? "").slice(0, 10);
  if (!className || !subject || !studentName || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (!(PERFORMANCE_KINDS as readonly string[]).includes(input.kind)) return null;
  if (!(PERFORMANCE_SOURCES as readonly string[]).includes(input.source)) return null;
  const attendance =
    input.attendance && (ATTENDANCE_MARKS as readonly string[]).includes(input.attendance) ? input.attendance : null;
  const scorePct = typeof input.scorePct === "number" && Number.isFinite(input.scorePct) ? clampPct(input.scorePct) : null;
  if (scorePct === null && !attendance) return null;
  if (scorePct !== null && !topic && input.kind !== "attendance") return null;
  return {
    ownerId: input.ownerId,
    schoolId: input.schoolId ?? null,
    className,
    subject,
    studentName,
    studentKey: studentKeyOf(studentName),
    topic,
    section: input.section ? String(input.section).trim().slice(0, 240) : null,
    kind: input.kind,
    scorePct,
    rawScore: typeof input.rawScore === "number" && Number.isFinite(input.rawScore) ? input.rawScore : null,
    maxScore: typeof input.maxScore === "number" && Number.isFinite(input.maxScore) ? input.maxScore : null,
    attendance,
    date,
    source: input.source,
    sourceRef: input.sourceRef ? String(input.sourceRef).slice(0, 200) : null,
  };
}

function toDoc(r: PerformanceRecord): PerformanceDoc {
  return {
    owner_id: r.ownerId,
    school_id: r.schoolId ?? null,
    class_name: r.className,
    subject: r.subject,
    student_name: r.studentName,
    student_key: r.studentKey,
    topic: r.topic,
    section: r.section ?? null,
    kind: r.kind,
    score_pct: r.scorePct,
    raw_score: r.rawScore ?? null,
    max_score: r.maxScore ?? null,
    attendance: r.attendance ?? null,
    date: r.date,
    source: r.source,
    source_ref: r.sourceRef ?? null,
    dedupe_key: dedupeKeyOf(r),
    updated_at: new Date(),
  };
}

function fromDoc(d: PerformanceDoc): PerformanceRecord {
  return {
    ownerId: d.owner_id,
    schoolId: d.school_id,
    className: d.class_name,
    subject: d.subject,
    studentName: d.student_name,
    studentKey: d.student_key,
    topic: d.topic,
    section: d.section,
    kind: d.kind,
    scorePct: d.score_pct,
    rawScore: d.raw_score,
    maxScore: d.max_score,
    attendance: d.attendance,
    date: d.date,
    source: d.source,
    sourceRef: d.source_ref,
  };
}

export interface SaveResult {
  saved: number;
  updated: number;
}

/** Сохраняет записи учителя. Повторная загрузка той же оценки обновляет её, а не дублирует. */
export async function saveRecords(ownerId: string, records: PerformanceRecord[], importId?: string): Promise<SaveResult> {
  const own = records.filter((r) => r.ownerId === ownerId).slice(0, MAX_IMPORT_ROWS);
  if (!own.length) return { saved: 0, updated: 0 };
  const col = (await getDb()).collection<PerformanceDoc>(COL.performanceResults);
  const ops = own.map((r) => {
    const doc = { ...toDoc(r), ...(importId ? { import_id: importId } : {}) };
    return { updateOne: { filter: { owner_id: ownerId, dedupe_key: doc.dedupe_key }, update: { $set: doc }, upsert: true } };
  });
  const res = await col.bulkWrite(ops, { ordered: false });
  return { saved: res.upsertedCount, updated: res.modifiedCount };
}

function mongoFilter(base: Record<string, unknown>, f: RecordFilter): Record<string, unknown> {
  const q: Record<string, unknown> = { ...base };
  if (f.className) q.class_name = f.className;
  if (f.subject) q.subject = f.subject;
  if (f.from || f.to) q.date = { ...(f.from ? { $gte: f.from } : {}), ...(f.to ? { $lte: f.to } : {}) };
  return q;
}

export async function listRecords(ownerId: string, f: RecordFilter = {}): Promise<PerformanceRecord[]> {
  const col = (await getDb()).collection<PerformanceDoc>(COL.performanceResults);
  const docs = await col
    .find(mongoFilter({ owner_id: ownerId }, f), { projection: { _id: 0, dedupe_key: 0, updated_at: 0, import_id: 0 } })
    .sort({ date: 1 })
    .limit(MAX_READ_ROWS)
    .toArray();
  return filterRecords(docs.map(fromDoc), f);
}

/** Последний класс и предмет ученика у учителя (для перехода со старых страниц по ФИО). */
export async function findStudentPlacement(ownerId: string, studentKey: string): Promise<{ className: string; subject: string } | null> {
  const col = (await getDb()).collection<PerformanceDoc>(COL.performanceResults);
  const doc = await col.findOne(
    { owner_id: ownerId, student_key: studentKey },
    { projection: { class_name: 1, subject: 1 }, sort: { date: -1 } },
  );
  return doc ? { className: doc.class_name, subject: doc.subject } : null;
}

/** Записи школы для сводки администрации. ФИО учеников вызывающий код наружу не отдаёт. */
export async function listSchoolRecords(schoolId: string, f: RecordFilter = {}): Promise<PerformanceRecord[]> {
  const col = (await getDb()).collection<PerformanceDoc>(COL.performanceResults);
  const docs = await col
    .find(mongoFilter({ school_id: schoolId }, f), { projection: { _id: 0, dedupe_key: 0, updated_at: 0, import_id: 0 } })
    .limit(MAX_READ_ROWS)
    .toArray();
  return docs.map(fromDoc);
}

export interface PerformanceFacets {
  classes: { className: string; subjects: string[]; students: number; records: number }[];
  total: number;
}

/** Какие классы и предметы есть у учителя — для переключателей панели. */
export async function listFacets(ownerId: string): Promise<PerformanceFacets> {
  const col = (await getDb()).collection<PerformanceDoc>(COL.performanceResults);
  const rows = await col
    .aggregate<{ _id: string; subjects: string[]; students: string[]; records: number }>([
      { $match: { owner_id: ownerId } },
      { $group: { _id: "$class_name", subjects: { $addToSet: "$subject" }, students: { $addToSet: "$student_key" }, records: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ])
    .toArray();
  const classes = rows.map((r) => ({
    className: r._id,
    subjects: [...r.subjects].sort((a, b) => a.localeCompare(b, "ru")),
    students: r.students.length,
    records: r.records,
  }));
  return { classes, total: classes.reduce((s, c) => s + c.records, 0) };
}

/** Удаляет записи учителя: все, одного источника (например, демо) и/или класса. */
export async function deleteRecords(ownerId: string, f: { source?: PerformanceSource; className?: string } = {}): Promise<number> {
  const col = (await getDb()).collection<PerformanceDoc>(COL.performanceResults);
  const q: Record<string, unknown> = { owner_id: ownerId };
  if (f.source) q.source = f.source;
  if (f.className) q.class_name = f.className;
  const res = await col.deleteMany(q);
  return res.deletedCount;
}
