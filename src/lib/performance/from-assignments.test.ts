import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/mongo", () => ({ COL: {}, getDb: vi.fn() }));

import { attemptToRecord, parsePracticeTitle, practiceTitle } from "./from-assignments";

describe("practice results sync", () => {
  it("round-trips class and topic through the assignment title", () => {
    const title = practiceTitle("Проценты · часть 2", "7А", "ru");
    expect(parsePracticeTitle(title)).toEqual({ topic: "Проценты - часть 2", className: "7А" });
    expect(parsePracticeTitle(practiceTitle("Пайыз", "7Ә", "kk"))).toEqual({ topic: "Пайыз", className: "7Ә" });
    expect(parsePracticeTitle("ДЗ по теме")).toBeNull();
  });

  it("converts an attempt into a homework record for the owner", () => {
    const r = attemptToRecord(
      "t1",
      { title: practiceTitle("Проценты", "7А", "ru"), subject: "Математика" },
      { _id: { toString: () => "abc" }, student_name: "Иванов  Иван", score: 3, max_score: 4, created_at: new Date("2026-11-02T10:00:00Z") },
    )!;
    expect(r).toMatchObject({ ownerId: "t1", className: "7А", topic: "Проценты", kind: "homework", scorePct: 75, date: "2026-11-02", source: "assignment", sourceRef: "attempt:abc", studentName: "Иванов Иван" });
  });

  it("prefers explicit class/topic fields over the title (renamed assignment)", () => {
    const r = attemptToRecord(
      "t1",
      { title: "Мой вариант", subject: "Математика", performance_practice: { class_name: "7Б", topic: "Дроби" } },
      { student_name: "Иванов Иван", score: 1, max_score: 2, created_at: new Date("2026-11-02T10:00:00Z") },
    )!;
    expect(r).toMatchObject({ className: "7Б", topic: "Дроби", scorePct: 50 });
  });
});
