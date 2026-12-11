import { describe, expect, it, vi } from "vitest";
import type { PerformanceRecord } from "@/lib/performance/types";
import { sorWorksFrom } from "@/lib/school/analytics-prefill";

vi.mock("server-only", () => ({}));
const { subjectQuality, pickOption } = await import("@/lib/school-report");

const rec = (p: Partial<PerformanceRecord>): PerformanceRecord => ({
  ownerId: "t1",
  className: "7А",
  subject: "Алгебра",
  studentName: "Имя",
  studentKey: "s1",
  topic: "Дроби",
  kind: "sor",
  scorePct: 50,
  date: "2026-11-10",
  source: "excel",
  ...p,
});

describe("отчёт школы: качество по предметам", () => {
  it("считает долю учеников со средним ≥ 70 % и скрывает группы меньше 5", () => {
    const five = [0.9, 0.8, 0.7, 0.5, 0.3].map((avg) => ({ subject: "Алгебра", avg }));
    const [algebra, small] = subjectQuality([...five, { subject: "Физика", avg: 1 }]);
    expect(algebra).toMatchObject({ subject: "Алгебра", students: 5, qualityShare: 0.6 });
    expect(small).toMatchObject({ subject: "Физика", students: 1, qualityShare: null, avgRatio: null });
  });

  it("принимает фильтр только из списка школы", () => {
    expect(pickOption("7А", ["7А"])).toBe("7А");
    expect(pickOption("{$ne:1}", ["7А"])).toBeUndefined();
  });
});

describe("СОР/СОЧ из аналитики", () => {
  it("группирует работу по виду, дате и теме и отдаёт сырые баллы без имён", () => {
    const works = sorWorksFrom([
      rec({ studentKey: "a", rawScore: 18, maxScore: 20, scorePct: 90 }),
      rec({ studentKey: "b", rawScore: 0, maxScore: 20, scorePct: 0 }),
      rec({ studentKey: "a", kind: "current", scorePct: 40, topic: "Степени" }),
    ]);
    const sor = works.find((w) => w.kind === "sor")!;
    expect(sor).toMatchObject({ maxScore: 20, topic: "Дроби" });
    expect(sor.scores).toEqual([18, 0]);
    expect(JSON.stringify(works)).not.toContain("Имя");
    // Последняя строка — средний процент за период по каждому ученику.
    expect(works.at(-1)).toMatchObject({ kind: "all", maxScore: 100, scores: [65, 0] });
  });

  it("при разных максимумах переходит на проценты", () => {
    const [sor] = sorWorksFrom([
      rec({ studentKey: "a", rawScore: 9, maxScore: 10, scorePct: 90 }),
      rec({ studentKey: "b", rawScore: 10, maxScore: 20, scorePct: 50 }),
    ]);
    expect(sor).toMatchObject({ maxScore: 100, scores: [90, 50] });
  });
});
