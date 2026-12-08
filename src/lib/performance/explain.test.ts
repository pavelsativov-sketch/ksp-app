import { describe, expect, it } from "vitest";
import { studentProfile } from "./engine";
import {
  allowedNumbers,
  buildStudentFacts,
  fallbackRecommendations,
  guardNumbers,
  makeFacts,
  numbersIn,
  restoreNames,
  verifyRecommendations,
} from "./explain";
import { studentKeyOf, type PerformanceKind, type PerformanceRecord } from "./types";

function rec(studentName: string, topic: string, scorePct: number, date: string, kind: PerformanceKind = "current"): PerformanceRecord {
  return { ownerId: "t1", className: "7А", subject: "Математика", studentName, studentKey: studentKeyOf(studentName), topic, kind, scorePct, date, source: "demo" };
}

// Десятичные дроби (раньше) и Проценты (позже) связаны по классу; у Ученика 01 обе темы слабые.
const CLASS = [
  ["Ученик 01", 55, 42],
  ["Ученик 02", 90, 92],
  ["Ученик 03", 80, 78],
  ["Ученик 04", 70, 66],
  ["Ученик 05", 60, 52],
].flatMap(([name, dec, pct]) => [
  rec(name as string, "Десятичные дроби", dec as number, "2026-09-21"),
  rec(name as string, "Проценты", pct as number, "2026-10-05", "sor"),
]);

const KEY = studentKeyOf("Ученик 01");

describe("facts pack", () => {
  it("builds verified facts with ids, class comparison and root cause", () => {
    const facts = buildStudentFacts(studentProfile(CLASS, KEY)!, "Математика", "ru");
    expect(facts[0]!.id).toBe("F1");
    const texts = facts.map((f) => f.text).join("\n");
    expect(texts).toContain("Тема «Проценты»: 42% по 1 работе (СОР 42%); средний по классу 66%");
    expect(texts).toMatch(/Более ранняя тема «Десятичные дроби»: 55%.*r=[\d,]+ \(n=5 учеников\)/);
    expect(texts).not.toContain("Ученик 01");
  });

  it("does not send student names", () => {
    const facts = buildStudentFacts(studentProfile(CLASS, KEY)!, "Математика", "kk");
    expect(facts.some((f) => f.text.includes("Ученик"))).toBe(false);
  });
});

describe("number guard", () => {
  const facts = makeFacts([{ text: "Тема «Проценты»: 42% по 3 работам; класс 71%" }, { text: "связь r=0,71 (n=14), тренд −2,4 п.п./нед" }]);
  const allowed = allowedNumbers(facts);

  it("normalizes commas and ignores fact/student labels", () => {
    expect(numbersIn("F3 и S12: 0,71 и 42%")).toEqual(["0.71", "42"]);
    expect(allowed.has("2.4")).toBe(true);
  });

  it("keeps sentences with numbers from facts and drops invented ones", () => {
    const g = guardNumbers("Проценты освоены на 42%, в классе 71%. Ученик решил 65% задач. Повторите тему.", allowed);
    expect(g.text).toBe("Проценты освоены на 42%, в классе 71%. Повторите тему.");
    expect(g.removed).toBe(1);
  });

  it("drops items without known basedOn and items whose action is all invented", () => {
    const { result, guard } = verifyRecommendations(
      {
        summary: "Средний 42%. Рост на 15% за месяц.",
        items: [
          { topic: "Проценты", priority: 1, action: "Повторить проценты (42%).", exercises: ["Найдите 15% от 80"], teacherTip: "", basedOn: ["F1", "F99"] },
          { topic: "X", priority: 2, action: "Повторить X.", exercises: [], teacherTip: "", basedOn: ["F42"] },
          { topic: "Y", priority: 3, action: "У 9 из 10 ошибка.", exercises: [], teacherTip: "", basedOn: ["F2"] },
        ],
        plan: [{ week: 1, focus: "Проценты", activities: [] }],
      },
      facts,
    );
    expect(result.summary).toBe("Средний 42%.");
    expect(result.items).toHaveLength(1);
    expect(result.items[0]!.basedOn).toEqual(["F1"]);
    // Упражнения — учебный материал, их числа не сверяются.
    expect(result.items[0]!.exercises).toEqual(["Найдите 15% от 80"]);
    expect(guard.droppedItems).toBe(2);
  });
});

describe("fallback recommendations", () => {
  it("puts the earlier root topic first and cites facts", () => {
    const profile = studentProfile(CLASS, KEY)!;
    const facts = buildStudentFacts(profile, "Математика", "ru");
    const rec = fallbackRecommendations(profile, facts, "ru");
    expect(rec.items.map((i) => i.topic)).toEqual(["Десятичные дроби", "Проценты"]);
    expect(rec.items.every((i) => i.basedOn.length > 0)).toBe(true);
    expect(rec.plan).toHaveLength(3);
  });

  it("restores names only for the teacher", () => {
    expect(restoreNames("S2 и S1, F1", ["Аня", "Болат"])).toBe("Болат и Аня, F1");
  });
});

describe("recommendation focus", () => {
  it("keeps only weak or root-cause topics, root first, and renumbers priority", async () => {
    const { keepFocusItems } = await import("./recommend");
    const items = [
      { topic: "Обыкновенные дроби", priority: 1 },
      { topic: "уравнения", priority: 2 },
      { topic: "Проценты", priority: 3 },
      { topic: "«Десятичные дроби»", priority: 4 },
    ];
    const kept = keepFocusItems(items, ["Десятичные дроби", "Проценты"]);
    expect(kept.map((i) => [i.topic, i.priority])).toEqual([["«Десятичные дроби»", 1], ["Проценты", 2]]);
  });
});
