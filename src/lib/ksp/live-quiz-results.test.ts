import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/mongo", () => ({ COL: {}, getDb: vi.fn(), toObjectId: vi.fn() }));

import { quizAnswersToRecords } from "./live-quiz-results";
import { correctSummary } from "./live-quiz";

const OPTS = { ownerId: "u1", schoolId: null, className: "7а", subject: "Математика", topic: "Дроби", date: "2026-12-10" };

describe("quizAnswersToRecords", () => {
  it("makes one test record per student per answered question", () => {
    const records = quizAnswersToRecords(
      {
        code: "123456",
        students: { s_a: { name: "Алия  К." }, s_b: { name: "Ерлан" } },
        answers: { "0": { s_a: 1, s_b: 0 }, "1": { s_a: 0 } },
      },
      OPTS,
    );
    expect(records).toHaveLength(3);
    expect(records[0]).toMatchObject({
      className: "7А",
      studentName: "Алия К.",
      studentKey: "алия к",
      kind: "test",
      source: "quiz",
      scorePct: 100,
      sourceRef: "quiz:123456:q1",
    });
    expect(records.find((r) => r.studentName === "Ерлан")?.scorePct).toBe(0);
    expect(records.filter((r) => r.studentName === "Алия К.").map((r) => r.sourceRef)).toEqual([
      "quiz:123456:q1",
      "quiz:123456:q2",
    ]);
  });

  it("skips legacy marks and students without a name", () => {
    const records = quizAnswersToRecords(
      { code: "123456", students: { s_a: { name: "Алия" }, s_b: {} }, answers: { "0": { s_a: true, s_b: 1 } } },
      OPTS,
    );
    expect(records).toEqual([]);
  });
});

describe("correctSummary", () => {
  it("speaks Kazakh when asked", () => {
    const task = { id: "t", type: "TRUE_FALSE", question: "?", points: 1, correct: true } as const;
    expect(correctSummary(task as never)).toBe("Правильный ответ: Верно");
    expect(correctSummary(task as never, "kk")).toBe("Дұрыс жауап: Дұрыс");
  });
});
