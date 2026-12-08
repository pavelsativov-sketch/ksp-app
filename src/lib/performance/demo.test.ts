import { describe, expect, it } from "vitest";
import { buildDemoRecords, DEMO_PLANTED } from "./demo";
import { attentionList, filterRecords, masteryByStudent, rootCauses, topicRanking, trendOf } from "./engine";
import { normalizeRecord } from "./repo";
import { studentKeyOf } from "./types";

const TODAY = new Date(process.env.DEMO_TODAY ?? "2026-12-11T10:00:00Z");
const records = buildDemoRecords("u1", null, TODAY);
const math7a = filterRecords(records, { className: "7А", subject: "Математика" });

describe("buildDemoRecords", () => {
  it("is deterministic and every record passes normalizeRecord", () => {
    expect(buildDemoRecords("u1", null, TODAY)).toEqual(records);
    expect(records.length).toBeGreaterThan(2000);
    expect(records.every((r) => normalizeRecord(r) !== null)).toBe(true);
    expect(records.every((r) => r.date <= TODAY.toISOString().slice(0, 10) && r.source === "demo")).toBe(true);
  });

  it("makes «Проценты» the hardest math topic in 7А", () => {
    expect(topicRanking(math7a)[0]!.topic).toBe(DEMO_PLANTED.hardestMathTopic);
  });

  it("reproduces the example student from the task", () => {
    const me = masteryByStudent(math7a).find((s) => s.studentName === DEMO_PLANTED.exampleStudent)!;
    const pct = Object.fromEntries(me.topics.map((t) => [t.topic, t.pct]));
    expect(pct["Обыкновенные дроби"]).toBeCloseTo(85, -1);
    expect(pct["Десятичные дроби"]).toBeCloseTo(75, -1);
    expect(pct["Проценты"]).toBeLessThan(50);
    expect(pct["Уравнения"]).toBeGreaterThanOrEqual(85);
  });

  it("finds «Десятичные дроби» as the root cause of weak «Проценты»", () => {
    for (const name of DEMO_PLANTED.weakDecimals) {
      const causes = rootCauses(math7a, studentKeyOf(name));
      expect(causes, name).toContainEqual(expect.objectContaining({ topic: "Проценты", cause: "Десятичные дроби" }));
    }
  });

  it("flags exactly the planted decliners as declining", () => {
    const declining = attentionList(records)
      .filter((a) => a.reasons.some((r) => r.kind === "decline"))
      .map((a) => a.studentName)
      .sort();
    expect(declining).toEqual([...DEMO_PLANTED.declining].sort());
    const one = records.filter((r) => r.studentName === DEMO_PLANTED.declining[0]);
    expect(trendOf(one).declining).toBe(true);
  });

  it("flags the planted unexcused absences", () => {
    const item = attentionList(records).find((a) => a.studentName === DEMO_PLANTED.truant)!;
    expect(item.reasons).toContainEqual({ kind: "absences", count: 4 });
  });
});
