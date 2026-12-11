import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildOfflineWorkHtml, type OfflineWorkSpec } from "./offline-work-html";

const SPEC: OfflineWorkSpec = {
  workId: "w1",
  title: "Дроби <проверка>",
  topic: "Сложение дробей",
  subject: "Математика",
  grade: 5,
  className: "5А",
  kind: "test",
  language: "ru",
  feedbackMode: "correct_only",
  durationMinutes: 20,
  tasks: [
    { task: { id: "t1", type: "MCQ", question: "$\\frac{1}{2}+\\frac{1}{2}$ = ?", options: ["1", "2"], correctIndex: 0, points: 1 } as never },
    { stageTitle: "Часть B", task: { id: "t2", type: "MULTI_SELECT", question: "Выберите", options: ["a", "b", "c"], correctIndices: [0, 2], points: 2 } },
  ],
};

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

describe("buildOfflineWorkHtml", () => {
  // Вынос CSS и рантайма в отдельные модули не должен менять ни байта вывода.
  it("output stays byte-identical for a fixture", () => {
    const ru = buildOfflineWorkHtml(SPEC);
    const kk = buildOfflineWorkHtml({ ...SPEC, language: "kz", feedbackMode: "none" });
    expect({ ru: [ru.length, sha(ru)], kk: [kk.length, sha(kk)] }).toMatchSnapshot();
    expect(ru).toContain("Дроби &lt;проверка&gt;");
    expect(ru).toContain("<style>\n*,*::before");
  });
});
