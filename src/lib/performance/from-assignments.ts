/**
 * Результаты доп. практики (онлайн-выдачи из «Назначить доп. задания») → единая карта.
 * Класс и тема берутся из названия выдачи, которое задаёт assign-practice: так
 * после сдачи ДЗ результат попадает в аналитику без новой схемы выдач.
 */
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

export function attemptToRecord(
  ownerId: string,
  assignment: Pick<AssignmentDoc, "title" | "subject">,
  attempt: Pick<AttemptDoc, "student_name" | "score" | "max_score" | "created_at"> & { _id?: { toString(): string } },
): PerformanceRecord | null {
  const parsed = parsePracticeTitle(assignment.title);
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
      .collection<AssignmentDoc>(COL.assignments)
      .find({ owner_id: ownerId, title: { $regex: "^(Доп\\. практика|Қосымша жаттығу): " }, attempts_count: { $gt: 0 } })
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
