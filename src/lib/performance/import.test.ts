import { describe, expect, it } from "vitest";
import {
  parseAttendance,
  parseDate,
  parsePerformanceRows,
  parseScore,
  parseTemplateObjects,
  TEMPLATE_ROWS,
} from "./import";

const base = { ownerId: "u1", schoolId: null, source: "excel" as const, today: new Date("2026-12-08T00:00:00Z") };

describe("cell parsers", () => {
  it("parses dates in all supported forms", () => {
    expect(parseDate("15.09.2026")).toBe("2026-09-15");
    expect(parseDate("2026-09-15")).toBe("2026-09-15");
    expect(parseDate("5/9/26")).toBe("2026-09-05");
    expect(parseDate("46280")).toBe("2026-09-15"); // Excel serial
    expect(parseDate("01.09", base.today)).toBe("2026-09-01");
    expect(parseDate("15.01", base.today)).toBe("2027-01-15");
    expect(parseDate("31.02.2026")).toBeNull();
    expect(parseDate("завтра")).toBeNull();
  });

  it("parses scores: grade, percent, fraction, score with max", () => {
    expect(parseScore("8")).toMatchObject({ scorePct: 80 });
    expect(parseScore("85%")).toMatchObject({ scorePct: 85 });
    expect(parseScore("85")).toMatchObject({ scorePct: 85 });
    expect(parseScore("15/20")).toMatchObject({ scorePct: 75, rawScore: 15, maxScore: 20 });
    expect(parseScore("7,5", "10")).toMatchObject({ scorePct: 75 });
    expect(parseScore("25", "20")).toBe("invalid");
    expect(parseScore("abc")).toBe("invalid");
    expect(parseScore("")).toBeNull();
  });

  it("maps journal attendance marks", () => {
    expect(parseAttendance("Н")).toBe("absent");
    expect(parseAttendance("н/б")).toBe("absent");
    expect(parseAttendance("Б")).toBe("sick");
    expect(parseAttendance("П")).toBe("excused");
    expect(parseAttendance("ОП")).toBe("late");
    expect(parseAttendance("x")).toBe("invalid");
  });
});

describe("parsePerformanceRows — long template", () => {
  it("parses the downloadable template", () => {
    const res = parsePerformanceRows(TEMPLATE_ROWS, base);
    expect(res.layout).toBe("long");
    expect(res.errors).toEqual([]);
    expect(res.records).toHaveLength(3);
    expect(res.records[0]).toMatchObject({ className: "7А", subject: "Математика", kind: "current", scorePct: 80, date: "2026-09-15" });
    expect(res.records[1]).toMatchObject({ kind: "sor", scorePct: 70, rawScore: 14, maxScore: 20 });
    expect(res.records[2]).toMatchObject({ kind: "attendance", attendance: "absent", scorePct: null });
  });

  it("accepts Kazakh headers, class defaults and reports bad rows", () => {
    const rows = [
      ["Оқушының аты-жөні", "Пән", "Тақырып", "Жұмыс түрі", "Күні", "Ұпай", "Ең жоғары балл"],
      ["Сапаров Ерлан", "Математика", "Пропорция", "БЖБ", "2026-10-02", "18", "20"],
      ["", "Математика", "Пропорция", "БЖБ", "2026-10-02", "18", "20"],
      ["Сапаров Ерлан", "Математика", "Пропорция", "ТЖБ", "32.13.2026", "18", "20"],
    ];
    const res = parsePerformanceRows(rows, { ...base, className: "7Б" });
    expect(res.records).toHaveLength(1);
    expect(res.records[0]).toMatchObject({ className: "7Б", kind: "sor", scorePct: 90 });
    expect(res.errors.map((e) => e.row)).toEqual([3, 4]);
  });
});

describe("parsePerformanceRows — wide journal", () => {
  const journal = [
    ["Журнал 7А, математика"],
    ["№", "ФИО", "01.09", "03.09", "СОР", "05.09"],
    ["", "Тема", "Обыкновенные дроби", "Обыкновенные дроби", "Обыкновенные дроби", "Десятичные дроби"],
    ["1", "Ахметов Алихан", "8", "Н", "15/20", "Б"],
    ["2", "Борисова Анна", "", "9", "", "ОП"],
  ];

  it("turns date columns into grades and attendance with topics", () => {
    const res = parsePerformanceRows(journal, { ...base, className: "7А", subject: "Математика" });
    expect(res.layout).toBe("wide");
    expect(res.errors).toEqual([]);
    const a = res.records.filter((r) => r.studentName === "Ахметов Алихан");
    expect(a).toHaveLength(4);
    expect(a[0]).toMatchObject({ date: "2026-09-01", kind: "current", scorePct: 80, topic: "Обыкновенные дроби" });
    expect(a[1]).toMatchObject({ kind: "attendance", attendance: "absent" });
    expect(a[2]).toMatchObject({ kind: "sor", date: "2026-09-03", scorePct: 75 });
    expect(a[3]).toMatchObject({ attendance: "sick", topic: "Десятичные дроби" });
    expect(res.records.filter((r) => r.studentName === "Борисова Анна")).toHaveLength(2);
  });

  it("requires class and subject from the form", () => {
    const res = parsePerformanceRows(journal, base);
    expect(res.records).toEqual([]);
    expect(res.errors[0]!.message).toMatch(/класс и предмет/);
  });
});

describe("parseTemplateObjects", () => {
  it("parses JSON rows with enum kinds and numeric scores", () => {
    const res = parseTemplateObjects(
      [
        { className: "7А", studentName: "Ли Анна", subject: "Физика", topic: "Давление", kind: "soch", date: "2026-12-01", score: 7, maxScore: 10 },
        { className: "7А", studentName: "Ли Анна", subject: "Физика", date: "2026-12-01", attendance: "absent" },
        { className: "7А", studentName: "Ли Анна", subject: "Физика", date: "вчера", score: 5 },
      ],
      { ...base, source: "api" },
    );
    expect(res.records.map((r) => [r.kind, r.scorePct, r.attendance])).toEqual([
      ["soch", 70, null],
      ["attendance", null, "absent"],
    ]);
    expect(res.errors).toEqual([{ row: 3, message: expect.stringMatching(/дата/) }]);
  });
});

describe("template file round trip", () => {
  it("parses the generated .xlsx template through the office parser", async () => {
    const { buildXlsx } = await import("./xlsx");
    const { extractRowsFromOfficeFile } = await import("@/lib/office-table-import");
    const bytes = await buildXlsx([{ name: "Оценки", rows: TEMPLATE_ROWS }]);
    const rows = await extractRowsFromOfficeFile(bytes, "template.xlsx");
    const res = parsePerformanceRows(rows, base);
    expect(res.errors).toEqual([]);
    expect(res.records).toHaveLength(3);
  });
});

describe("dedupe by content for file imports", () => {
  it("same rows in a different order give the same dedupe keys (no new records)", async () => {
    const { dedupeKeyOf } = await import("./repo");
    const [head, ...rows] = TEMPLATE_ROWS;
    const first = parsePerformanceRows([head!, ...rows], base).records.map(dedupeKeyOf);
    const resorted = parsePerformanceRows([head!, ...[...rows].reverse()], base).records.map(dedupeKeyOf);
    expect(new Set(resorted)).toEqual(new Set(first));
    expect(new Set([...first, ...resorted]).size).toBe(first.length);
  });

  it("journal refs stay part of the key (real ids)", async () => {
    const { dedupeKeyOf } = await import("./repo");
    const r = parsePerformanceRows(TEMPLATE_ROWS, { ...base, source: "manual" }).records[0]!;
    expect(dedupeKeyOf({ ...r, sourceRef: "journal:a" })).not.toBe(dedupeKeyOf({ ...r, sourceRef: "journal:b" }));
  });

  it("normalizes class names", async () => {
    const { normalizeClassName } = await import("./types");
    for (const v of ["7А", "7-А", "7а", "7 «А»", "7A", " 7 a "]) expect(normalizeClassName(v)).toBe("7А");
    expect(normalizeClassName("10 класс")).toBe("10 класс");
  });
});
