import { beforeEach, describe, expect, it, vi } from "vitest";

const enqueue = vi.fn();
vi.mock("@/lib/notifications", () => ({ enqueueNotifications: (...args: unknown[]) => enqueue(...args) }));

let stored: PerformanceRecord[] = [];
vi.mock("./repo", () => ({
  listRecords: async (_owner: string, f: { className: string; subject: string }) =>
    stored.filter((r) => r.className === f.className && r.subject === f.subject),
}));
const thresholds = vi.fn(async () => DEFAULT_THRESHOLDS);
vi.mock("./settings", () => ({ getThresholds: () => thresholds() }));

import { gapDedupeKey, gapNotices, notifyGapsAfterImport } from "./notify";
import { DEFAULT_THRESHOLDS } from "./types";
import { studentKeyOf, type PerformanceRecord } from "./types";

function rec(className: string, subject: string, studentName: string, topic: string, scorePct: number): PerformanceRecord {
  return { ownerId: "t1", className, subject, studentName, studentKey: studentKeyOf(studentName), topic, kind: "current", scorePct, date: "2026-10-05", source: "excel" };
}

const RECORDS = [
  rec("7А", "Математика", "А", "Проценты", 40),
  rec("7А", "Математика", "Б", "Проценты", 45),
  rec("7А", "Математика", "В", "Проценты", 90),
  rec("7А", "Математика", "А", "Дроби", 30),
  rec("7А", "Математика", "Б", "Дроби", 80),
  rec("7Б", "Математика", "Г", "Проценты", 95),
  rec("8А", "Физика", "Д", "Сила", 20),
];

describe("gap notifications", () => {
  beforeEach(() => {
    enqueue.mockReset();
    stored = [];
    thresholds.mockImplementation(async () => DEFAULT_THRESHOLDS);
  });

  it("builds one notice per class × subject with gaps, picking the widest gap", () => {
    const notices = gapNotices(RECORDS);
    expect(notices.map((n) => `${n.className}/${n.subject}/${n.topic}/${n.studentsBelowGap}`)).toEqual([
      "7А/Математика/Проценты/2",
      "8А/Физика/Сила/1",
    ]);
    expect(notices[0]!.href).toBe(`/analytics?class=${encodeURIComponent("7А")}&subject=${encodeURIComponent("Математика")}`);
  });

  it("enqueues one notification per class × subject with class, subject, topic and counts but no names", async () => {
    await notifyGapsAfterImport("t1", RECORDS);
    expect(enqueue).toHaveBeenCalledTimes(1);
    const batch = enqueue.mock.calls[0]![0] as { user_id: string; kind: string; href: string; dedupe_key: string; params: Record<string, unknown> }[];
    expect(batch).toHaveLength(2);
    expect(batch.every((n) => n.user_id === "t1" && n.kind === "performance_gap")).toBe(true);
    expect(Object.keys(batch[0]!).sort()).toEqual(["dedupe_key", "href", "kind", "params", "user_id"]);
    expect(batch[0]!.params).toEqual({ className: "7А", subject: "Математика", topic: "Проценты", students: 2, avgPct: expect.any(Number) });
    const text = JSON.stringify(batch);
    for (const name of ["\"А\"", "\"Б\"", "\"В\"", "\"Г\"", "\"Д\""]) expect(text).not.toContain(name);
  });

  it("never throws", async () => {
    enqueue.mockRejectedValueOnce(new Error("db down"));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(notifyGapsAfterImport("t1", RECORDS)).resolves.toBeUndefined();
    err.mockRestore();
  });

  it("counts gaps over all class records, not only the uploaded batch", async () => {
    stored = [...RECORDS];
    // Новая пачка — один ученик; пробел «Проценты» у двоих виден только по всему классу.
    await notifyGapsAfterImport("t1", [rec("7А", "Математика", "Б", "Проценты", 45)]);
    const batch = enqueue.mock.calls[0]![0] as { params: Record<string, unknown> }[];
    expect(batch).toHaveLength(1);
    expect(batch[0]!.params).toMatchObject({ className: "7А", topic: "Проценты", students: 2 });
  });

  it("respects the teacher's gap threshold", async () => {
    stored = [...RECORDS];
    thresholds.mockImplementation(async () => ({ ...DEFAULT_THRESHOLDS, gap: 35, attention: 70 }));
    await notifyGapsAfterImport("t1", RECORDS);
    const batch = enqueue.mock.calls[0]![0] as { params: Record<string, unknown> }[];
    expect(batch.map((n) => `${n.params.className}/${n.params.topic}/${n.params.students}`)).toEqual(["7А/Дроби/1", "8А/Сила/1"]);
  });

  it("dedupes per class × subject × topic × day, independent of the average", () => {
    const a = gapDedupeKey({ className: "7А", subject: "Математика", topic: "Проценты" }, "2026-12-10");
    expect(gapDedupeKey({ className: "7А", subject: "Математика", topic: "Проценты" }, "2026-12-10")).toBe(a);
    expect(gapDedupeKey({ className: "7А", subject: "Математика", topic: "Проценты" }, "2026-12-11")).not.toBe(a);
  });
});
