/**
 * «Единая база»: оценки, которые учитель уже ставит в Mekty (личный электронный журнал
 * и школьные оценки/посещаемость), попадают в аналитику без повторного ввода.
 * Тема урока берётся из КТП школы (curriculum.lessons по дате), иначе из примечания.
 */
import { COL, getDb, toObjectId } from "@/lib/mongo";
import type { JournalEntryDoc, JournalStudentDoc } from "@/lib/journal";
import type { AttendanceRecord, CurriculumDoc, GradeRecord } from "@/lib/school-analytics";
import { schoolIdFor } from "./ingest";
import { notifyGapsAfterImport } from "./notify";
import { deleteRecords, MAX_IMPORT_ROWS, normalizeRecord, saveRecords } from "./repo";
import type { AttendanceMark, PerformanceRecord } from "./types";

export const NO_TOPIC = "Тема не указана";

const lessonKey = (className: string, subject: string, date: string) =>
  [className.trim().toLocaleLowerCase("ru"), subject.trim().toLocaleLowerCase("ru"), date].join("\u0001");

/** Тема урока по классу × предмету × дате из КТП учителя (фактическая дата важнее плановой). */
export function lessonTopicIndex(docs: Pick<CurriculumDoc, "class_name" | "subject" | "lessons">[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const doc of docs) {
    for (const l of doc.lessons ?? []) {
      if (!l.topic?.trim() || l.status === "skipped") continue;
      if (l.planned_date) index.set(lessonKey(doc.class_name, doc.subject, l.planned_date), l.topic.trim());
    }
    // Второй проход: фактическая дата перекрывает плановую другого урока.
    for (const l of doc.lessons ?? []) {
      if (l.topic?.trim() && l.actual_date) index.set(lessonKey(doc.class_name, doc.subject, l.actual_date), l.topic.trim());
    }
  }
  return index;
}

export function resolveTopic(index: Map<string, string>, className: string, subject: string, date: string, fallback?: string | null): string {
  return index.get(lessonKey(className, subject, date)) || fallback?.trim() || NO_TOPIC;
}

const JOURNAL_ATTENDANCE: Record<NonNullable<JournalEntryDoc["attendance"]>, AttendanceMark> = {
  present: "present",
  unexcused: "absent",
  excused: "excused",
  sick: "sick",
};

/** Запись личного журнала (балл 1–10 или отметка пропуска) → единая карта. */
export function journalEntryToRecord(
  ownerId: string,
  schoolId: string | null,
  entry: Pick<JournalEntryDoc, "_id" | "subject" | "date" | "score" | "attendance" | "note" | "assignment_id">,
  student: Pick<JournalStudentDoc, "full_name" | "class_name">,
  topics: Map<string, string>,
): PerformanceRecord | null {
  const hasScore = typeof entry.score === "number" && Number.isFinite(entry.score);
  const attendance = !hasScore && entry.attendance ? JOURNAL_ATTENDANCE[entry.attendance] ?? null : null;
  if (!hasScore && !attendance) return null;
  return normalizeRecord({
    ownerId,
    schoolId,
    className: student.class_name,
    subject: entry.subject,
    studentName: student.full_name,
    topic: resolveTopic(topics, student.class_name, entry.subject, entry.date, entry.note),
    kind: hasScore ? (entry.assignment_id ? "homework" : "current") : "attendance",
    scorePct: hasScore ? entry.score! * 10 : null,
    rawScore: hasScore ? entry.score : null,
    maxScore: hasScore ? 10 : null,
    attendance,
    date: entry.date,
    source: "manual",
    sourceRef: `journal:${entry._id}`,
  });
}

/** Школьная оценка (текущая/СОР/СОЧ) учителя → единая карта; sourceRef хранит id ученика школы. */
export function schoolGradeToRecord(
  ownerId: string,
  grade: Pick<GradeRecord, "student_id" | "student_name" | "class_name" | "subject" | "type" | "score" | "max_score" | "topic" | "date" | "school_id">,
  studentName: string | null | undefined,
  topics: Map<string, string>,
): PerformanceRecord | null {
  if (!(grade.max_score > 0) || !Number.isFinite(grade.score)) return null;
  return normalizeRecord({
    ownerId,
    schoolId: grade.school_id ?? null,
    className: grade.class_name,
    subject: grade.subject,
    studentName: studentName || grade.student_name,
    topic: grade.topic?.trim() || resolveTopic(topics, grade.class_name, grade.subject, grade.date),
    kind: grade.type === "sor" || grade.type === "soch" ? grade.type : "current",
    scorePct: (grade.score / grade.max_score) * 100,
    rawScore: grade.score,
    maxScore: grade.max_score,
    date: String(grade.date).slice(0, 10),
    source: "manual",
    sourceRef: `student:${grade.student_id}:grade:${grade.type}:${String(grade.date).slice(0, 10)}`,
  });
}

const SCHOOL_ATTENDANCE: Partial<Record<AttendanceRecord["status"], AttendanceMark>> = {
  absent_unexcused: "absent",
  absent_excused: "excused",
  late: "late",
};

/** Пропуск/опоздание из школьной посещаемости; «присутствовал» не переносим — как и личный журнал. */
export function schoolAttendanceToRecord(
  ownerId: string,
  a: Pick<AttendanceRecord, "student_id" | "student_name" | "class_name" | "subject" | "status" | "date" | "school_id">,
  studentName: string | null | undefined,
  topics: Map<string, string>,
): PerformanceRecord | null {
  const mark = SCHOOL_ATTENDANCE[a.status];
  if (!mark || !a.subject) return null;
  return normalizeRecord({
    ownerId,
    schoolId: a.school_id ?? null,
    className: a.class_name,
    subject: a.subject,
    studentName: studentName || a.student_name,
    topic: resolveTopic(topics, a.class_name, a.subject, a.date),
    kind: "attendance",
    scorePct: null,
    attendance: mark,
    date: String(a.date).slice(0, 10),
    source: "manual",
    sourceRef: `student:${a.student_id}:attendance:${String(a.date).slice(0, 10)}`,
  });
}

/** Ключ «ученик × предмет × дата», как у записи журнала: зеркальные копии в школьных коллекциях пропускаем. */
const mirrorKey = (studentId: string, subject: string, date: string) => `${studentId}:${subject.toLowerCase()}:${date}`;

export interface JournalSyncResult {
  journal: number;
  schoolGrades: number;
  attendance: number;
  total: number;
  saved: number;
  updated: number;
  deleted: number;
}

/**
 * Пересобирает записи источника "manual" учителя из журнала Mekty и школьных оценок.
 * Уведомление о пробелах дедуплицируется по содержанию — повторная синхронизация без
 * новых пробелов ничего не присылает.
 */
export async function syncJournalForOwner(ownerId: string): Promise<JournalSyncResult> {
  const db = await getDb();
  const [students, entries, curriculum, grades, attendance, schoolId] = await Promise.all([
    db.collection<JournalStudentDoc>(COL.journalStudents).find({ owner_id: ownerId }).limit(MAX_IMPORT_ROWS).toArray(),
    db.collection<JournalEntryDoc>(COL.journalEntries).find({ owner_id: ownerId }).limit(MAX_IMPORT_ROWS).toArray(),
    db.collection<CurriculumDoc>(COL.curriculum).find({ teacher_id: ownerId }).limit(200).toArray(),
    db.collection<GradeRecord>(COL.schoolGrades).find({ teacher_id: ownerId }).limit(MAX_IMPORT_ROWS).toArray(),
    db.collection<AttendanceRecord>(COL.attendance)
      .find({ recorded_by: ownerId, status: { $ne: "present" } })
      .limit(MAX_IMPORT_ROWS)
      .toArray(),
    schoolIdFor(ownerId),
  ]);
  const topics = lessonTopicIndex(curriculum);

  const byStudent = new Map(students.map((s) => [s._id!.toString(), s]));
  const journalKeys = new Set(entries.map((e) => mirrorKey(e.student_id, e.subject, e.date)));
  const journal = entries
    .map((e) => {
      const st = byStudent.get(e.student_id);
      return st ? journalEntryToRecord(ownerId, st.school_id ?? schoolId, e, st, topics) : null;
    })
    .filter((r): r is PerformanceRecord => r !== null);

  const ownGrades = grades.filter((g) => !(g.type === "current" && journalKeys.has(mirrorKey(g.student_id, g.subject, g.date))));
  const ownAttendance = attendance.filter((a) => !journalKeys.has(mirrorKey(a.student_id, a.subject ?? "", a.date)));
  const schoolIds = [...new Set([...ownGrades, ...ownAttendance].map((g) => g.student_id))]
    .map(toObjectId)
    .filter((id): id is NonNullable<typeof id> => id !== null);
  const names = new Map(
    schoolIds.length
      ? (await db
          .collection<{ full_name?: string }>(COL.students)
          .find({ _id: { $in: schoolIds } }, { projection: { full_name: 1 } })
          .toArray()).map((s) => [s._id.toString(), s.full_name])
      : [],
  );
  const gradeRecords = ownGrades
    .map((g) => schoolGradeToRecord(ownerId, g, names.get(g.student_id), topics))
    .filter((r): r is PerformanceRecord => r !== null);
  const attendanceRecords = ownAttendance
    .map((a) => schoolAttendanceToRecord(ownerId, a, names.get(a.student_id), topics))
    .filter((r): r is PerformanceRecord => r !== null);

  const records = [...journal, ...gradeRecords, ...attendanceRecords].slice(0, MAX_IMPORT_ROWS);
  const deleted = await deleteRecords(ownerId, { source: "manual" });
  const saved = await saveRecords(ownerId, records);
  void notifyGapsAfterImport(ownerId, records);
  return {
    journal: journal.length,
    schoolGrades: gradeRecords.length,
    attendance: attendanceRecords.length,
    total: records.length,
    ...saved,
    deleted,
  };
}

/** Дешёвая проверка для панели: есть ли в журнале/школьных оценках изменения позже последней синхронизации. */
export async function journalHasNewGrades(ownerId: string): Promise<boolean> {
  const db = await getDb();
  const last = await db
    .collection<{ updated_at: Date }>(COL.performanceResults)
    .find({ owner_id: ownerId, source: "manual" }, { projection: { updated_at: 1 } })
    .sort({ updated_at: -1 })
    .limit(1)
    .next();
  const since = last?.updated_at ?? new Date(0);
  const [entry, grade] = await Promise.all([
    db.collection(COL.journalEntries).findOne({ owner_id: ownerId, updated_at: { $gt: since } }, { projection: { _id: 1 } }),
    db.collection(COL.schoolGrades).findOne({ teacher_id: ownerId, created_at: { $gt: since } }, { projection: { _id: 1 } }),
  ]);
  return Boolean(entry || grade);
}
