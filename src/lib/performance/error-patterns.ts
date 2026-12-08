/**
 * Повторяющиеся ошибки в онлайн-ДЗ: вопросы, на которых ошибается большинство
 * класса, и темы/цели, где ученик ошибается в нескольких выдачах подряд.
 * Источник — попытки выдач учителя (per_task: верно/неверно по каждому заданию).
 * Класс выдачи: из названия доп. практики (parsePracticeTitle), иначе — если
 * большинство сдавших есть в списке класса по оценкам.
 */
import { COL, getDb } from "@/lib/mongo";
import type { AssignmentDoc, AttemptDoc } from "@/lib/assignments";
import { parsePracticeTitle } from "./from-assignments";
import { studentKeyOf } from "./types";

export interface PatternAssignment {
  id: string;
  title: string;
  subject: string | null;
  tasks: { question: string; objectiveCode?: string | null }[];
}

export interface PatternAttempt {
  assignmentId: string;
  studentName: string;
  perTask: { correct: boolean }[];
}

export interface CommonMistake {
  assignmentId: string;
  assignmentTitle: string;
  taskIndex: number;
  question: string;
  label: string | null;
  n: number;
  wrong: number;
  wrongPct: number;
}

export interface RepeatedMistake {
  studentKey: string;
  studentName: string;
  /** Тема или код цели и число выдач, где ученик ошибся по ней. */
  topics: { label: string; assignments: number }[];
}

export interface ErrorPatterns {
  common: CommonMistake[];
  repeated: RepeatedMistake[];
}

const MIN_ROSTER_MATCH = 3;
const MAX_ASSIGNMENTS = 50;
const MAX_ATTEMPTS = 5000;
const MAX_COMMON = 10;

/** Метка задания для группировки: код цели, иначе тема доп. практики. */
function labelOf(a: PatternAssignment, taskIndex: number): string | null {
  return a.tasks[taskIndex]?.objectiveCode?.trim() || parsePracticeTitle(a.title)?.topic || null;
}

export function shortenQuestion(text: string, max = 120): string {
  const s = text.replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** Выдачи этого класса: по названию доп. практики или по совпадению сдавших со списком класса. */
export function classAssignments(
  assignments: PatternAssignment[],
  attempts: PatternAttempt[],
  className: string,
  subject: string,
  roster: Set<string>,
): PatternAssignment[] {
  return assignments.filter((a) => {
    if (a.subject !== subject) return false;
    const parsed = parsePracticeTitle(a.title);
    if (parsed) return parsed.className === className;
    const mine = attempts.filter((at) => at.assignmentId === a.id);
    const matched = mine.filter((at) => roster.has(studentKeyOf(at.studentName))).length;
    return matched >= MIN_ROSTER_MATCH && matched * 2 >= mine.length;
  });
}

/** Вопросы, где доля неверных ≥ minWrongPct при n ≥ minAttempts. */
export function commonMistakes(
  assignments: PatternAssignment[],
  attempts: PatternAttempt[],
  { minAttempts = 3, minWrongPct = 50 }: { minAttempts?: number; minWrongPct?: number } = {},
): CommonMistake[] {
  const out: CommonMistake[] = [];
  for (const a of assignments) {
    const mine = attempts.filter((at) => at.assignmentId === a.id);
    a.tasks.forEach((task, taskIndex) => {
      const answers = mine.map((at) => at.perTask[taskIndex]).filter((p) => p !== undefined);
      const wrong = answers.filter((p) => !p.correct).length;
      const wrongPct = answers.length ? Math.round((wrong / answers.length) * 100) : 0;
      if (answers.length < minAttempts || wrongPct < minWrongPct) return;
      out.push({ assignmentId: a.id, assignmentTitle: a.title, taskIndex, question: shortenQuestion(task.question), label: labelOf(a, taskIndex), n: answers.length, wrong, wrongPct });
    });
  }
  return out.sort((x, y) => y.wrongPct - x.wrongPct || y.n - x.n).slice(0, MAX_COMMON);
}

/** Темы/цели, где ученик верно решил меньше половины заданий в ≥ minAssignments разных выдачах. */
export function repeatedMistakes(assignments: PatternAssignment[], attempts: PatternAttempt[], minAssignments = 2): RepeatedMistake[] {
  const byId = new Map(assignments.map((a) => [a.id, a]));
  const failed = new Map<string, { name: string; labels: Map<string, Set<string>> }>();
  for (const at of attempts) {
    const a = byId.get(at.assignmentId);
    if (!a) continue;
    const perLabel = new Map<string, { ok: number; total: number }>();
    at.perTask.forEach((p, i) => {
      const label = labelOf(a, i);
      if (!label) return;
      const s = perLabel.get(label) ?? { ok: 0, total: 0 };
      perLabel.set(label, { ok: s.ok + (p.correct ? 1 : 0), total: s.total + 1 });
    });
    const key = studentKeyOf(at.studentName);
    for (const [label, s] of perLabel) {
      if (s.ok * 2 >= s.total) continue;
      const entry = failed.get(key) ?? { name: at.studentName.replace(/\s+/g, " ").trim(), labels: new Map() };
      entry.labels.set(label, (entry.labels.get(label) ?? new Set()).add(a.id));
      failed.set(key, entry);
    }
  }
  const out: RepeatedMistake[] = [];
  for (const [studentKey, { name, labels }] of failed) {
    const topics = [...labels]
      .filter(([, ids]) => ids.size >= minAssignments)
      .map(([label, ids]) => ({ label, assignments: ids.size }))
      .sort((x, y) => y.assignments - x.assignments || x.label.localeCompare(y.label, "ru"));
    if (topics.length) out.push({ studentKey, studentName: name, topics });
  }
  return out.sort((x, y) => y.topics.length - x.topics.length || x.studentName.localeCompare(y.studentName, "ru"));
}

export function analyzeErrorPatterns(
  assignments: PatternAssignment[],
  attempts: PatternAttempt[],
  className: string,
  subject: string,
  roster: Set<string>,
): ErrorPatterns {
  const mine = classAssignments(assignments, attempts, className, subject, roster);
  const ids = new Set(mine.map((a) => a.id));
  const classAttempts = attempts.filter((at) => ids.has(at.assignmentId));
  return { common: commonMistakes(mine, classAttempts), repeated: repeatedMistakes(mine, classAttempts) };
}

/** Загружает выдачи учителя по предмету и считает ошибки класса. Ошибки базы не пробрасывает. */
export async function loadErrorPatterns(ownerId: string, className: string, subject: string, roster: Set<string>): Promise<ErrorPatterns> {
  try {
    const db = await getDb();
    const docs = await db
      .collection<AssignmentDoc>(COL.assignments)
      .find({ owner_id: ownerId, subject, attempts_count: { $gt: 0 } })
      .project<Pick<AssignmentDoc, "_id" | "title" | "subject" | "tasks">>({ title: 1, subject: 1, "tasks.question": 1, "tasks.objectiveCode": 1 })
      .sort({ created_at: -1 })
      .limit(MAX_ASSIGNMENTS)
      .toArray();
    if (!docs.length) return { common: [], repeated: [] };
    const assignments: PatternAssignment[] = docs.map((d) => ({ id: d._id!.toHexString(), title: d.title, subject: d.subject, tasks: d.tasks ?? [] }));
    const rows = await db
      .collection<AttemptDoc>(COL.assignmentAttempts)
      .find({ owner_id: ownerId, assignment_id: { $in: assignments.map((a) => a.id) } })
      .project<Pick<AttemptDoc, "assignment_id" | "student_name" | "per_task">>({ assignment_id: 1, student_name: 1, per_task: 1 })
      .limit(MAX_ATTEMPTS)
      .toArray();
    const attempts = rows.map((r) => ({ assignmentId: r.assignment_id, studentName: r.student_name, perTask: r.per_task ?? [] }));
    return analyzeErrorPatterns(assignments, attempts, className, subject, roster);
  } catch (error) {
    console.error("[performance] error patterns failed:", error instanceof Error ? error.message : error);
    return { common: [], repeated: [] };
  }
}
