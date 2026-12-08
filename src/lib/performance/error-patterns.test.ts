import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/mongo", () => ({ COL: {}, getDb: vi.fn() }));

import { analyzeErrorPatterns, classAssignments, commonMistakes, repeatedMistakes, shortenQuestion, type PatternAssignment, type PatternAttempt } from "./error-patterns";
import { practiceTitle } from "./from-assignments";

const task = (question: string, objectiveCode: string | null = null) => ({ question, objectiveCode });
const att = (assignmentId: string, studentName: string, ...correct: boolean[]): PatternAttempt => ({
  assignmentId,
  studentName,
  perTask: correct.map((c) => ({ correct: c })),
});

const a1: PatternAssignment = { id: "a1", title: practiceTitle("Дроби", "7А", "ru"), subject: "Математика", tasks: [task("1/2 + 1/3 = ?"), task("Сократите 4/8")] };
const a2: PatternAssignment = { id: "a2", title: practiceTitle("Дроби", "7А", "ru"), subject: "Математика", tasks: [task("2/3 − 1/6 = ?")] };
const other: PatternAssignment = { id: "b1", title: practiceTitle("Дроби", "7Б", "ru"), subject: "Математика", tasks: [task("x")] };
const free: PatternAssignment = { id: "f1", title: "ДЗ после урока", subject: "Математика", tasks: [task("q", "7.1.2.1")] };

describe("error patterns", () => {
  it("matches assignments to the class by practice title or by roster overlap", () => {
    const attempts = [att("f1", "Иванов Иван", true), att("f1", "Петров Пётр", false), att("f1", "Сидоров Сидор", false)];
    const roster = new Set(["иванов иван", "петров петр", "сидоров сидор"]);
    const ids = classAssignments([a1, other, free, { ...a2, subject: "Физика" }], attempts, "7А", "Математика", roster).map((a) => a.id);
    expect(ids).toEqual(["a1", "f1"]);
    expect(classAssignments([free], attempts, "7А", "Математика", new Set(["иванов иван"]))).toEqual([]);
  });

  it("finds questions most of the class got wrong, with at least 3 answers", () => {
    const attempts = [att("a1", "А", false, true), att("a1", "Б", false, true), att("a1", "В", true, false)];
    const common = commonMistakes([a1], attempts);
    expect(common).toHaveLength(1);
    expect(common[0]).toMatchObject({ taskIndex: 0, n: 3, wrong: 2, wrongPct: 67, label: "Дроби" });
    expect(commonMistakes([a1], attempts.slice(0, 2))).toEqual([]);
  });

  it("flags a student who fails the same topic in two different assignments", () => {
    const attempts = [att("a1", "Иванов  Иван", false, false), att("a2", "Иванов Иван", false), att("a1", "Петров Пётр", false, true), att("a2", "Петров Пётр", false)];
    const repeated = repeatedMistakes([a1, a2], attempts);
    expect(repeated).toEqual([{ studentKey: "иванов иван", studentName: "Иванов Иван", topics: [{ label: "Дроби", assignments: 2 }] }]);
  });

  it("combines both analyses for the selected class only", () => {
    const attempts = [att("a1", "А", false, false), att("a1", "Б", false, false), att("a1", "В", false, true), att("b1", "Г", false)];
    const r = analyzeErrorPatterns([a1, other], attempts, "7А", "Математика", new Set());
    expect(r.common.map((c) => c.assignmentId)).toEqual(["a1", "a1"]);
    expect(r.repeated).toEqual([]);
  });

  it("shortens long questions", () => {
    expect(shortenQuestion("a  b\n c")).toBe("a b c");
    expect(shortenQuestion("x".repeat(200), 10)).toBe(`${"x".repeat(9)}…`);
  });
});
