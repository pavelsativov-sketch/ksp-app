import { describe, expect, it } from "vitest";
import {
  buildBilimClassSyncPlan,
  inferStudentGender,
  type BilimClassSyncStudent,
} from "@/lib/bilimclass-sync";
import { parseStudentsFromRows } from "@/lib/office-table-import";

describe("buildBilimClassSyncPlan", () => {
  const students: BilimClassSyncStudent[] = [
    { id: "1", fullName: "Алиев Санжар", className: "7А", gender: "M", subgroup: "1" },
    { id: "2", fullName: "Ахметова Айгерим", className: "7А", gender: "F", subgroup: "1" },
    { id: "3", fullName: "Беков Данияр", className: "7А", gender: "M", subgroup: "1" },
    { id: "4", fullName: "Каримова Диана", className: "7А", gender: "F", subgroup: "1" },
    { id: "5", fullName: "Сериков Арман", className: "7А", gender: "M", subgroup: "1" },
    { id: "6", fullName: "Нурлан Али", className: "7А", gender: null, subgroup: "1" },
  ];

  it("точно маппит оценки (1–10), присутствие и пропуски в коды BilimClass (П / Н / Б)", () => {
    const plan = buildBilimClassSyncPlan({
      className: "7А",
      subgroup: "1",
      subject: "Информатика",
      date: "2026-12-08",
      students,
      entries: [
        { studentId: "1", score: 9, attendance: null },
        { studentId: "2", score: null, attendance: "present" },
        { studentId: "3", score: null, attendance: "excused" },
        { studentId: "4", score: null, attendance: "unexcused" },
        { studentId: "5", score: null, attendance: "sick" },
      ],
      markLessonConducted: true,
    });

    expect(plan.dateDdMm).toBe("08.12");
    expect(plan.dateDdMmYyyy).toBe("08.12.2026");
    expect(plan.subgroupLabel).toBe("1 подгруппа");

    expect(plan.summary).toMatchObject({
      total: 6,
      boys: 3,
      girls: 2,
      unknownGender: 1,
      present: 2, // Алиев (оценка 9) + Ахметова (present)
      absentTotal: 3,
      excused: 1,
      unexcused: 1,
      sick: 1,
      unmarked: 1,
      gradedCount: 1,
      avgScore: 9,
      actionsCount: 4, // 1 оценка + 3 пропуска
    });

    expect(plan.rows.map((r) => [r.fullName, r.localCode, r.bilimCode, r.kind])).toEqual([
      ["Алиев Санжар", "9", "9", "grade"],
      ["Ахметова Айгерим", "✓", "", "present"],
      ["Беков Данияр", "УП", "П", "absence"],
      ["Каримова Диана", "НП", "Н", "absence"],
      ["Сериков Арман", "Б", "Б", "absence"],
      ["Нурлан Али", "", "", "unmarked"],
    ]);

    expect(plan.batches).toHaveLength(1);
    const prompt = plan.batches[0]!.prompt;
    expect(prompt).toContain("7А (1 подгруппа)");
    expect(prompt).toContain("08.12.2026");
    expect(prompt).toContain("Алиев Санжар — оценка 9");
    expect(prompt).toContain("Беков Данияр — П (уважительная причина)");
    expect(prompt).toContain("Каримова Диана — Н (без уважительной причины)");
    expect(prompt).toContain("Сериков Арман — Б (болел)");
    expect(prompt).toContain("Провести урок");
    expect(prompt).toContain("явного подтверждения");
    expect(prompt).not.toContain("Ахметова Айгерим —");
  });

  it("использует казахские локальные коды (ДС / ДЖ / А), сохраняя официальные коды BilimClass (П / Н / Б)", () => {
    const plan = buildBilimClassSyncPlan({
      className: "7Ә",
      subject: "Математика",
      date: "2026-12-08",
      students: students.slice(2, 5),
      entries: [
        { studentId: "3", score: null, attendance: "excused" },
        { studentId: "4", score: null, attendance: "unexcused" },
        { studentId: "5", score: null, attendance: "sick" },
      ],
      lang: "kz",
    });

    expect(plan.rows.map((r) => [r.localCode, r.bilimCode])).toEqual([
      ["ДС", "П"],
      ["ДЖ", "Н"],
      ["А", "Б"],
    ]);
  });

  it("разбивает большой класс на безопасные пакеты строго короче 4000 символов", () => {
    const manyStudents: BilimClassSyncStudent[] = Array.from({ length: 38 }, (_, i) => ({
      id: String(i + 1),
      fullName: `Абдрахманов-Толегенов Мухамеджан Серикбайулы ${i + 1}`,
      className: "10А",
      gender: i % 2 === 0 ? "M" : "F",
      subgroup: i < 19 ? "1" : "2",
    }));
    const manyEntries = manyStudents.map((s, i) => ({
      studentId: s.id,
      score: (i % 10) + 1,
      attendance: null,
    }));

    const plan = buildBilimClassSyncPlan({
      className: "10А",
      subject: "Информатика и искусственный интеллект",
      date: "2026-12-08",
      students: manyStudents,
      entries: manyEntries,
      markLessonConducted: true,
    });

    expect(plan.batches.length).toBeGreaterThanOrEqual(3);
    let covered = 0;
    for (const batch of plan.batches) {
      expect(batch.prompt.length).toBeLessThanOrEqual(3800);
      covered += batch.rows.length;
    }
    expect(covered).toBe(38);
  });

  it("защищает CSV-экспорт BilimClass от formula injection", () => {
    const plan = buildBilimClassSyncPlan({
      className: "7А",
      subject: "Алгебра",
      date: "2026-12-08",
      students: [{ id: "1", fullName: "=CMD('calc')", className: "7А", gender: "M", subgroup: "1" }],
      entries: [{ studentId: "1", score: 10, attendance: null }],
    });
    expect(plan.csvText).toContain("'=CMD('calc')");
  });
});

describe("inferStudentGender и импорт пола/подгруппы из таблиц", () => {
  it("распознаёт типичные русские и казахские фамилии/отчества и не гадает на нейтральных", () => {
    expect(inferStudentGender("Алиев Санжар")).toBe("M");
    expect(inferStudentGender("Ахметова Айгерим")).toBe("F");
    expect(inferStudentGender("Абай Ерланұлы")).toBe("M");
    expect(inferStudentGender("Аружан Нұрланқызы")).toBe("F");
    expect(inferStudentGender("Абай Нурлан")).toBeNull();
  });

  it("извлекает колонки «Пол» и «Подгруппа» из таблиц Excel/CSV", () => {
    const parsed = parseStudentsFromRows(
      [
        ["№", "ФИО ученика", "Класс", "Пол", "Подгруппа"],
        ["1", "Алиев Санжар", "7А", "М", "1 подгруппа"],
        ["2", "Ахметова Айгерим", "7А", "Ж", "2 п/гр"],
        ["3", "Нурлан Ерлан", "7А", "ұл", "1"],
        ["4", "Болат Аружан", "7А", "қыз", "2"],
      ],
      "7А",
    );

    expect(parsed).toEqual([
      { fullName: "Алиев Санжар", className: "7А", gender: "M", subgroup: "1" },
      { fullName: "Ахметова Айгерим", className: "7А", gender: "F", subgroup: "2" },
      { fullName: "Нурлан Ерлан", className: "7А", gender: "M", subgroup: "1" },
      { fullName: "Болат Аружан", className: "7А", gender: "F", subgroup: "2" },
    ]);
  });
});
