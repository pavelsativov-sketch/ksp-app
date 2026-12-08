import { describe, expect, it } from "vitest";
import { reasonText } from "./attention-list";
import { fmtPct, fmtSigned } from "./perf-ui";

describe("формат причин «Требует внимания»", () => {
  it("пишет снижение с минусом и запятой", () => {
    expect(reasonText({ kind: "decline", slopePerWeek: -3.1, deltaPct: -15.5, weeks: 6 }, false)).toBe(
      "снижение −3,1 п.п./нед за 6 нед. (−15,5 п.п.)",
    );
  });

  it("показывает не больше трёх тем-пробелов и остаток", () => {
    const topics = [
      { topic: "Проценты", pct: 42 },
      { topic: "Дроби", pct: 45.5 },
      { topic: "Уравнения", pct: 47 },
      { topic: "Степени", pct: 49 },
    ];
    expect(reasonText({ kind: "gaps", topics }, false)).toBe("пробелы: Проценты 42%, Дроби 45,5%, Уравнения 47% и ещё 1");
  });

  it("числа: запятая, прочерк для пустого, знак", () => {
    expect(fmtPct(null)).toBe("—");
    expect(fmtPct(71.25)).toBe("71,3%");
    expect(fmtSigned(2)).toBe("+2");
    expect(fmtSigned(0)).toBe("0");
  });
});
