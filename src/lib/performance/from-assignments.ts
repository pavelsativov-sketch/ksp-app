/**
 * Результаты доп. практики (онлайн-выдачи из «Назначить доп. задания») → единая карта.
 * Класс и тема — из явного поля performance_practice выдачи (пишет assign-practice);
 * для старых выдач — из названия «Доп. практика: <тема> · <класс>».
 */
import { ObjectId } from "mongodb";
import { COL, getDb } from "@/lib/mongo";
import type { AssignmentDoc, AttemptDoc } from "@/lib/assignments";
import { normalizeRecord, saveRecords } from "./repo";
import type { PerformanceRecord } from "./types";

const PREFIX = { ru: "Доп. практика", kk: "Қосымша жаттығу" } as const;
const SEP = " · ";
const TITLE_RE = /^(?:Доп\. практика|Қосымша жаттығу): (.+) · ([^·]+)$/;
const MAX_ASSIGNMENTS = 50;

export function practiceTitle(topic: string, className: string, lang: "ru" | "kk"): string {
  return `${PREFIX[lang]}: ${topic.replace(/·/g, "-")}${SEP}${className}`.slice(0, 200);
}

export function parsePracticeTitle(title: string): { topic: string; className: string } | null {
  const m = TITLE_RE.exec(title);
  return m ? { topic: m[1]!.trim(), className: m[2]!.trim() } : null;
}

/** Явная привязка выдачи доп. практики к классу и теме. */
export interface PracticeTag {
  class_name: string;
  topic: string;
}
type PracticeAssignment = Pick<AssignmentDoc, "title" | "subject"> & { performance_practice?: PracticeTag | null };

export async function tagPracticeAssignment(ownerId: string, assignmentId: string, tag: { className: string; topic: string }): Promise<void> {
  if (!ObjectId.isValid(assignmentId)) return;
  const performance_practice: PracticeTag = { class_name: tag.className.slice(0, 40), topic: tag.topic.slice(0, 240) };
  await (await getDb())
    .collection(COL.assignments)
    .updateOne({ _id: new ObjectId(assignmentId), owner_id: ownerId }, { $set: { performance_practice } });
}

function practiceOf(a: PracticeAssignment): { topic: string; className: string } | null {
  const tag = a.performance_practice;
  if (tag?.class_name && tag.topic) return { className: tag.class_name, topic: tag.topic };
  return parsePracticeTitle(a.title);
}

export function attemptToRecord(
  ownerId: string,
  assignment: PracticeAssignment,
  attempt: Pick<AttemptDoc, "student_name" | "score" | "max_score" | "created_at"> & { _id?: { toString(): string } },
): PerformanceRecord | null {
  const parsed = practiceOf(assignment);
  if (!parsed || !assignment.subject || !(attempt.max_score > 0)) return null;
  return normalizeRecord({
    ownerId,
    className: parsed.className,
    subject: assignment.subject,
    studentName: attempt.student_name,
    topic: parsed.topic,
    kind: "homework",
    scorePct: (attempt.score / attempt.max_score) * 100,
    rawScore: attempt.score,
    maxScore: attempt.max_score,
    // Дата первой сдачи стабильна: повторная синхронизация обновляет запись, а не дублирует.
    date: new Date(attempt.created_at).toISOString().slice(0, 10),
    source: "assignment",
    sourceRef: attempt._id ? `attempt:${attempt._id.toString()}` : null,
  });
}

/** Подтягивает сданные доп. задания учителя в performance_results. Ошибки не пробрасывает. */
export async function syncPracticeResults(ownerId: string): Promise<number> {
  try {
    const db = await getDb();
    const assignments = await db
      .collection<AssignmentDoc & { performance_practice?: PracticeTag | null }>(COL.assignments)
      .find({
        owner_id: ownerId,
        attempts_count: { $gt: 0 },
        $or: [{ "performance_practice.class_name": { $type: "string" } }, { title: { $regex: "^(Доп\\. практика|Қосымша жаттығу): " } }],
      })
      .sort({ created_at: -1 })
      .limit(MAX_ASSIGNMENTS)
      .toArray();
    if (!assignments.length) return 0;
    const byId = new Map(assignments.map((a) => [a._id!.toHexString(), a]));
    const attempts = await db
      .collection<AttemptDoc>(COL.assignmentAttempts)
      .find({ owner_id: ownerId, assignment_id: { $in: [...byId.keys()] } })
      .toArray();
    const records = attempts
      .map((at) => attemptToRecord(ownerId, byId.get(at.assignment_id)!, at))
      .filter((r): r is PerformanceRecord => r !== null);
    if (!records.length) return 0;
    await saveRecords(ownerId, records);
    return records.length;
  } catch (error) {
    console.error("[performance] practice sync failed:", error instanceof Error ? error.message : error);
    return 0;
  }
}
