import { describe, expect, it } from "vitest";
import {
  buildOfflineWorkHtml,
  entModoToOfflineSpec,
  sorSochVariantToOfflineSpec,
} from "@/lib/export/offline-work-html";
import { buildOfflineDeckHtml } from "@/lib/export/offline-deck-html";
import { parseOfflineResultInputs } from "@/lib/export/offline-results";
import type { SorSochWork } from "@/lib/ai/sor-soch-generator";
import type { EntModoWork } from "@/lib/ai/ent-modo-models";
import type { DeckSlide } from "@/lib/materials/deck-types";

describe("Offline HTML work exporter", () => {
  it("generates self-contained offline HTML with safe script escaping and student ФИО flow", () => {
    const html = buildOfflineWorkHtml({
      workId: "w-1",
      assignmentId: "507f1f77bcf86cd799439011",
      assignmentCode: "123456",
      title: 'Тест </script><script>alert(1)</script> по алгебре',
      topic: "Квадратные уравнения",
      subject: "Алгебра",
      grade: 8,
      className: "8А",
      kind: "test",
      language: "ru",
      feedbackMode: "correct_only",
      durationMinutes: 20,
      tasks: [
        {
          stageTitle: "Середина урока",
          topic: "8.2.2.1",
          task: {
            id: "t1",
            type: "MCQ",
            question: "Решите $x^2 = 9$",
            options: ["3", "-3", "±3", "9"],
            correctIndex: 2,
            points: 2,
            objectiveCode: "8.2.2.1",
          },
        },
      ],
    });

    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("window.__MEKTY_WORK__");
    expect(html).toContain("mekty-offline-result");
    expect(html).toContain("st-name");
    // Ensure </script> inside title was escaped and cannot break out of inline JSON
    expect(html).not.toContain("</script><script>alert(1)</script>");
    expect(html).toContain("\\u003c/script\\u003e");
  });

  it("converts SOR/SOCH variants into exam-mode offline specs with criteria and objective codes", () => {
    const work: SorSochWork = {
      title: "СОР №1 по алгебре",
      subject: "Алгебра",
      grade: 8,
      quarter: 1,
      workType: "СОР №1",
      language: "ru",
      durationMinutes: 25,
      maxPoints: 5,
      sectionOrTopic: "Квадратные корни",
      learningObjectives: ["8.1.1.1 знать понятия иррационального числа", "8.1.2.1 применять свойства корня"],
      thinkingLevels: { knowledgePercent: 40, applicationPercent: 40, higherOrderPercent: 20 },
      variant1: [
        { number: 1, level: "knowledge", taskType: "mcq", prompt: "Какое число иррациональное?", options: ["4", "√2", "9", "0"], points: 2 },
        { number: 2, level: "application", taskType: "short", prompt: "Вычислите √16", points: 2 },
        { number: 3, level: "higher_order", taskType: "extended", prompt: "Упростите √8/√2", points: 1 },
      ],
      variant2: [
        { number: 1, level: "knowledge", taskType: "mcq", prompt: "Какое число иррациональное?", options: ["1", "√3", "16", "25"], points: 2 },
        { number: 2, level: "application", taskType: "short", prompt: "Вычислите √25", points: 2 },
        { number: 3, level: "higher_order", taskType: "extended", prompt: "Упростите √18/√2", points: 1 },
      ],
      descriptors: [
        { taskNumber: 1, criterion: "Распознаёт иррациональные числа", steps: ["Выбирает число (2 б.)"], points: 2, answerVariant1: "Б) √2", answerVariant2: "Б) √3" },
        { taskNumber: 2, criterion: "Вычисляет квадратный корень", steps: ["Находит значение (2 б.)"], points: 2, answerVariant1: "4", answerVariant2: "5" },
        { taskNumber: 3, criterion: "Применяет свойства корней", steps: ["Делит подкоренные (1 б.)"], points: 1, answerVariant1: "2", answerVariant2: "3" },
      ],
      rubric: [{ criterion: "Корни", low: "Низкий", medium: "Средний", high: "Высокий" }],
    };

    const spec = sorSochVariantToOfflineSpec(work, 1, { workId: "sor1" });
    expect(spec.kind).toBe("sor");
    expect(spec.feedbackMode).toBe("none");
    expect(spec.tasks).toHaveLength(3);
    expect(spec.tasks[0]?.task.type).toBe("MCQ");
    if (spec.tasks[0]?.task.type === "MCQ") {
      expect(spec.tasks[0].task.correctIndex).toBe(1);
    }
    expect(spec.tasks[1]?.task.type).toBe("NUMERIC");
    expect(spec.tasks[0]?.task.objectiveCode).toBe("8.1.1.1");
  });

  it("converts ENT/MODO works preserving context passages and native MULTI_SELECT tasks", () => {
    const ent: EntModoWork = {
      title: "ЕНТ 11 класс — История",
      examKind: "ent_11",
      subject: "История Казахстана",
      grade: 11,
      language: "ru",
      durationMinutes: 45,
      maxPoints: 7,
      partA: [
        { number: 1, objectiveCode: "11.1.1.1", prompt: "Год образования ханства?", options: ["1465", "1450", "1500", "1400"], correctIndex: 0, points: 1, explanation: "" },
        { number: 2, objectiveCode: "11.1.1.1", prompt: "Основатели?", options: ["Керей и Жанибек", "Абылай", "Касым", "Тауке"], correctIndex: 0, points: 1, explanation: "" },
        { number: 3, objectiveCode: "11.1.1.2", prompt: "Столица?", options: ["Сыганак", "Отырар", "Тараз", "Алмалык"], correctIndex: 0, points: 1, explanation: "" },
      ],
      contextBlock: {
        title: "Жеты Жаргы",
        passage: "Свод законов Тауке хана регулировал общественные и правовые отношения в Казахском ханстве.",
        questions: [
          { number: 4, objectiveCode: "11.2.1.1", prompt: "При каком хане принят?", options: ["Тауке", "Касым", "Хакназар", "Есим"], correctIndex: 0, points: 1, explanation: "" },
          { number: 5, objectiveCode: "11.2.1.1", prompt: "Что регулировал свод?", options: ["Правовые отношения", "Торговлю с Китаем", "Налоги", "Военный устав"], correctIndex: 0, points: 1, explanation: "" },
        ],
      },
      partC: [
        { number: 6, objectiveCode: "11.3.1.1", prompt: "Выберите биев", options: ["Толе би", "Казыбек би", "Айтеке би", "Иван IV", "Пётр I", "Чингисхан"], correctIndices: [0, 1, 2], points: 2, explanation: "" },
      ],
    };

    const spec = entModoToOfflineSpec(ent);
    expect(spec.tasks).toHaveLength(6);
    expect(spec.tasks[3]?.contextPassage).toContain("Тауке хана");
    expect(spec.tasks[5]?.task.type).toBe("MULTI_SELECT");
    const html = buildOfflineWorkHtml(spec);
    expect(html).toContain("MULTI_SELECT");
  });
});

describe("Offline HTML presentation exporter", () => {
  it("builds a standalone offline deck HTML with embedded images and safe JSON", () => {
    const slides: DeckSlide[] = [
      {
        id: "s1",
        kind: "title",
        title: "Закон Ома $I = \\frac{U}{R}$",
        lead: "8 класс · Физика",
        steps: [],
        points: [],
        takeaway: "",
        options: [],
        correctIndex: null,
        notes: "Вводная речь",
        imagePrompt: "",
        imageDataUri: "data:image/png;base64,iVBORw0KGgo=",
      },
      {
        id: "s2",
        kind: "quiz",
        title: "Единица сопротивления?",
        lead: "",
        steps: [],
        points: [],
        takeaway: "",
        options: ["Ом", "Вольт", "Ампер", "Ватт"],
        correctIndex: 0,
        notes: "",
        imagePrompt: "",
        imageDataUri: "",
      },
    ];
    const html = buildOfflineDeckHtml({ title: "Закон Ома", theme: "lavender", slides, language: "ru" });
    expect(html).toContain("window.__MEKTY_DECK__");
    expect(html).toContain("data:image/png;base64,iVBORw0KGgo=");
    expect(html).toContain("Заметки");
  });
});

describe("Offline result parser for automatic grades & gaps", () => {
  it("parses multi-student bundles, recomputes scores, scales 1-10 grades, and emits per-objective gap records", () => {
    const bundle = {
      format: "mekty-offline-result",
      schemaVersion: 1,
      exportedAt: "2026-12-08T10:00:00.000Z",
      work: {
        workId: "sor-alg-8",
        assignmentId: "507f1f77bcf86cd799439011",
        assignmentCode: "654321",
        title: "СОР №1: Алгебра (8 класс)",
        topic: "Квадратные корни",
        subject: "Алгебра",
        grade: 8,
        className: "8А",
        kind: "sor",
        maxScore: 10,
        language: "ru",
      },
      submissions: [
        {
          studentName: "Иванов Иван",
          className: "8А",
          submittedAt: "2026-12-08T10:15:00.000Z",
          score: 999, // intentionally inflated — parser must recompute from tasks!
          maxScore: 10,
          tasks: [
            { index: 0, question: "Q1", type: "MCQ", objectiveCode: "8.1.1.1", criterion: "Иррациональные числа", correct: true, omitted: false, score: 5, maxScore: 5 },
            { index: 1, question: "Q2", type: "NUMERIC", objectiveCode: "8.1.2.1", criterion: "Свойства корня", correct: false, omitted: false, score: 1, maxScore: 5 },
          ],
          gaps: [],
        },
        {
          studentName: "Ахметова Алия",
          className: "8А",
          submittedAt: "2026-12-08T10:20:00.000Z",
          score: 9,
          maxScore: 10,
          tasks: [
            { index: 0, question: "Q1", type: "MCQ", objectiveCode: "8.1.1.1", criterion: "Иррациональные числа", correct: true, omitted: false, score: 5, maxScore: 5 },
            { index: 1, question: "Q2", type: "NUMERIC", objectiveCode: "8.1.2.1", criterion: "Свойства корня", correct: true, omitted: false, score: 4, maxScore: 5 },
          ],
          gaps: [],
        },
      ],
    };

    const parsed = parseOfflineResultInputs(
      [
        { name: "class_8a.json", text: JSON.stringify(bundle) },
        { name: "broken.json", text: "{not json" },
      ],
      { ownerId: "teacher-1", schoolId: "school-1" },
    );

    expect(parsed.errors).toHaveLength(1);
    expect(parsed.errors[0]?.file).toBe("broken.json");
    expect(parsed.rows).toHaveLength(2);

    const ivan = parsed.rows[0]!;
    expect(ivan.score).toBe(6); // recomputed from 5 + 1, not inflated 999
    expect(ivan.maxScore).toBe(10);
    expect(ivan.scorePct).toBe(60);
    expect(ivan.grade10).toBe(6);
    expect(ivan.gaps.find((g) => g.objectiveCode === "8.1.2.1")?.level).toBe("gap");
    expect(ivan.gaps.find((g) => g.objectiveCode === "8.1.1.1")?.level).toBe("ok");

    const aliya = parsed.rows[1]!;
    expect(aliya.score).toBe(9);
    expect(aliya.grade10).toBe(9);

    // Performance records include overall work + 2 objective sub-records per student = 6 total
    expect(parsed.performanceRecords).toHaveLength(6);
    expect(parsed.performanceRecords.every((r) => r.source === "offline")).toBe(true);
    const gapRec = parsed.performanceRecords.find(
      (r) => r.studentName === "Иванов Иван" && r.topic.includes("8.1.2.1"),
    );
    expect(gapRec?.scorePct).toBe(20);
  });
});
