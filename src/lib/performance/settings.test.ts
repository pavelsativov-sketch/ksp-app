import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/mongo", () => ({ COL: {}, getDb: vi.fn() }));

import { DEFAULT_SETTINGS, performanceSettingsSchema, thresholdsOf } from "./settings";
import { classSummary, topicRanking } from "./engine";
import { DEFAULT_THRESHOLDS, type PerformanceRecord } from "./types";

const rec = (studentName: string, scorePct: number): PerformanceRecord => ({
  ownerId: "t", className: "7А", subject: "Математика", studentName, studentKey: studentName.toLowerCase(),
  topic: "Дроби", kind: "current", scorePct, date: "2026-10-01", source: "manual",
});

describe("performance settings", () => {
  it("defaults reproduce the built-in thresholds", () => {
    expect(thresholdsOf(DEFAULT_SETTINGS)).toEqual(DEFAULT_THRESHOLDS);
  });

  it("validates ranges: gap 30–60, attention from gap + 5 up to 85", () => {
    expect(performanceSettingsSchema.safeParse({ gap: 40, attention: 45, decline: "high" }).success).toBe(true);
    expect(performanceSettingsSchema.safeParse({ gap: 25, attention: 70, decline: "normal" }).success).toBe(false);
    expect(performanceSettingsSchema.safeParse({ gap: 50, attention: 52, decline: "normal" }).success).toBe(false);
    expect(performanceSettingsSchema.safeParse({ gap: 50, attention: 90, decline: "normal" }).success).toBe(false);
    expect(performanceSettingsSchema.safeParse({ gap: 50, attention: 70, decline: "x" }).success).toBe(false);
  });

  it("custom thresholds change grouping, not scores", () => {
    const records = [rec("А", 45), rec("Б", 58)];
    const strict = thresholdsOf({ gap: 60, attention: 80, decline: "normal" });
    expect(topicRanking(records)[0]!.studentsBelowGap).toBe(1);
    expect(topicRanking(records, strict)[0]!.studentsBelowGap).toBe(2);
    expect(topicRanking(records, strict)[0]!.avgPct).toBe(topicRanking(records)[0]!.avgPct);
    expect(classSummary(records, strict).gapShare).toBe(100);
  });
});
