import { describe, expect, it } from "vitest";
import {
  attentionList,
  classSummary,
  miniGroups,
  rootCauses,
  studentProfile,
  topicRanking,
  trendOf,
  weekStart,
} from "./engine";
import { studentKeyOf, type PerformanceKind, type PerformanceRecord } from "./types";

function rec(studentName: string, topic: string, scorePct: number, date: string, kind: PerformanceKind = "current"): PerformanceRecord {
  return {
    ownerId: "t1",
    className: "7А",
    subject: "Математика",
    studentName,
    studentKey: studentKeyOf(studentName),
    topic,
    kind,
    scorePct,
    date,
    source: "demo",
  };
}

const SPEC_EXAMPLE = [
  rec("Ученик 01", "Обыкновенные дроби", 85, "2026-09-07"),
  rec("Ученик 01", "Десятичные дроби", 75, "2026-09-21"),
  rec("Ученик 01", "Проценты", 42, "2026-10-05"),
  rec("Ученик 01", "Уравнения", 90, "2026-10-19"),
];

describe("performance engine", () => {
  it("finds «Проценты» as the gap in the hackathon spec example", () => {
    const profile = studentProfile(SPEC_EXAMPLE, studentKeyOf("Ученик 01"))!;
    expect(profile.weakTopics.map((t) => t.topic)).toEqual(["Проценты"]);
    expect(profile.weakTopics[0]!.pct).toBe(42);
    expect(profile.weakTopics[0]!.evidence).toHaveLength(1);
  });

  it("weights СОЧ above current grades", () => {
    const rs = [rec("А", "Проценты", 100, "2026-10-05"), rec("А", "Проценты", 40, "2026-10-12", "soch")];
    expect(studentProfile(rs, studentKeyOf("А"))!.topics[0]!.pct).toBe(55);
  });

  it("ranks topics from hardest and counts students below 50%", () => {
    const rs = [
      rec("А", "Проценты", 40, "2026-10-05"),
      rec("Б", "Проценты", 45, "2026-10-05"),
      rec("В", "Проценты", 80, "2026-10-05"),
      rec("А", "Уравнения", 90, "2026-10-19"),
      rec("Б", "Уравнения", 70, "2026-10-19"),
    ];
    const [hardest] = topicRanking(rs);
    expect(hardest!.topic).toBe("Проценты");
    expect(hardest!.studentsBelowGap).toBe(2);
    expect(hardest!.shareBelowGap).toBeCloseTo(66.7, 1);
    expect(miniGroups(rs)[0]!.students.map((s) => s.studentName)).toEqual(["А", "Б"]);
  });

  it("detects a steady decline over weeks and not a single bad week", () => {
    const weeks = ["2026-09-07", "2026-09-14", "2026-09-21", "2026-09-28", "2026-10-05", "2026-10-12"];
    const declining = weeks.map((d, i) => rec("А", "Проценты", 85 - i * 6, d));
    const oneDip = weeks.map((d, i) => rec("Б", "Проценты", i === 3 ? 50 : 82, d));
    expect(trendOf(declining).declining).toBe(true);
    expect(trendOf(declining).slopePerWeek).toBeCloseTo(-6, 5);
    expect(trendOf(oneDip).declining).toBe(false);
    const attention = attentionList([...declining, ...oneDip]);
    expect(attention[0]!.studentName).toBe("А");
    expect(attention[0]!.reasons.some((r) => r.kind === "decline")).toBe(true);
  });

  it("links a weak topic to an earlier correlated weak topic (root cause)", () => {
    const rows: PerformanceRecord[] = [];
    const decimals = [40, 55, 60, 75, 85, 90];
    decimals.forEach((d, i) => {
      const name = `Ученик ${i}`;
      rows.push(rec(name, "Десятичные дроби", d, "2026-09-21"));
      rows.push(rec(name, "Проценты", d - 10, "2026-10-05"));
      rows.push(rec(name, "Уравнения", 80 - (i % 2) * 20, "2026-10-19"));
    });
    const causes = rootCauses(rows, studentKeyOf("Ученик 0"));
    expect(causes).toHaveLength(1);
    expect(causes[0]).toMatchObject({ topic: "Проценты", cause: "Десятичные дроби", n: 6 });
    expect(causes[0]!.correlation).toBeGreaterThan(0.9);
  });

  it("counts unexcused absences and class KPIs", () => {
    const rs: PerformanceRecord[] = [
      ...SPEC_EXAMPLE,
      ...["2026-09-08", "2026-09-09", "2026-09-10"].map((date) => ({
        ...rec("Ученик 01", "", 0, date, "attendance"),
        scorePct: null,
        attendance: "absent" as const,
      })),
    ];
    const summary = classSummary(rs);
    expect(summary.attendance.absent).toBe(3);
    expect(summary.students).toBe(1);
    expect(summary.gapShare).toBe(100);
    expect(attentionList(rs)[0]!.reasons.map((r) => r.kind)).toEqual(["gaps", "absences"]);
  });

  it("uses Monday as the week start", () => {
    expect(weekStart("2026-12-06")).toBe("2026-11-30");
    expect(weekStart("2026-12-07")).toBe("2026-12-07");
  });
});
