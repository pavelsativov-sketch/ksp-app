/**
 * Offline HTML export for interactive lesson tasks.
 *
 * Delegates to the unified offline work generator (`offline-work-html.ts`)
 * so every exported `interactive.html` supports Student Name / ФИО entry,
 * math rendering, offline result download (.json), and automatic import
 * back into Mekty for grades and knowledge gaps.
 */

import type { LessonPlanRow } from "@/lib/types/ksp";
import type { InteractiveTask } from "@/lib/ksp/tasks";
import { buildOfflineWorkHtml, planToOfflineSpec } from "./offline-work-html";

interface FlatTask {
  stageKey: "beginning" | "middle" | "end";
  stageTitle: string;
  task: InteractiveTask;
}

export function flattenTasks(plan: LessonPlanRow): FlatTask[] {
  const stages = plan.content.stages;
  const out: FlatTask[] = [];
  for (const [key, title] of [
    ["beginning", "Начало урока"],
    ["middle", "Середина урока"],
    ["end", "Конец урока"],
  ] as const) {
    for (const task of stages[key].tasks ?? []) {
      out.push({ stageKey: key, stageTitle: title, task });
    }
  }
  return out;
}

export function buildInteractiveHtml(
  plan: LessonPlanRow,
  options?: { watermark?: boolean; subject?: string },
): string {
  return buildOfflineWorkHtml(planToOfflineSpec(plan, options));
}

/** README for the zip, instructing the teacher how to open the package. */
export function buildReadme(plan: LessonPlanRow, extraLines?: string[]): string {
  const fileLines = [
    "- plan.docx              — краткосрочный план (открывается в Word / Google Docs)",
    ...(extraLines ?? []),
    "- interactive.html       — офлайн-работа/тест для учеников (сохраняет результат по ФИО в .json)",
    "- README.txt             — этот файл",
  ].join("\n");

  return `КСП: ${plan.title}
Тема: ${plan.content.topic}
Класс: ${plan.grade}

Содержимое комплекта урока:
${fileLines}

Инструкция для учителя:
1. Распакуйте архив полностью (не запускайте файлы из zip напрямую).
2. Откройте документы .docx в Microsoft Word / Google Docs и при необходимости распечатайте рабочие листы, вариант ООП и карточки.
3. Откройте presentation.pptx в PowerPoint или presentation.html в любом браузере без интернета.
4. Передайте interactive.html ученикам — он работает без интернета в любом браузере. Ученик вводит ФИО, выполняет задания и скачивает файл результата (.json).
5. Загрузите файлы результатов (.json) в Mekty (Журнал оценок или Умная аналитика → Загрузка данных) — оценки (1–10) и пробелы по темам заполнятся автоматически.
`;
}
