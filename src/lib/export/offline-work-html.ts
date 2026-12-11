/**
 * Self-contained offline HTML generator for tests, homework, SOR/SOCH, ENT/MODO,
 * and lesson interactive tasks.
 *
 * Works via double-click (`file://`) with zero external dependencies or network.
 * Features:
 *  - Student Name / Full Name (ФИ / ФИО) + Class entry screen
 *  - Multi-student support on a single school PC (accumulates class results locally)
 *  - Built-in LaTeX math renderer ($...$, $$...$$, \frac, \sqrt, Greek, powers)
 *  - All 8 task types: MCQ, MULTI_SELECT (0/1/2 NCT RK), TRUE_FALSE, SHORT_ANSWER,
 *    FILL_BLANK, MATCHING (drag + click/select), ORDERING, NUMERIC
 *  - Context passages (ENT/MODO) & exam mode (feedbackMode: "none" vs "correct_only")
 *  - Automatic calculation of 10-point FO grade and knowledge gaps by objective/topic
 *  - Export of student result (.json), whole-PC class bundle (.json), CSV, or copyable code
 *    for automatic import back into Mekty (grades + gaps + journal).
 */

import type { LessonPlanRow } from "@/lib/types/ksp";
import type { InteractiveTask } from "@/lib/ksp/tasks";
import type { SorSochWork } from "@/lib/ai/sor-soch-generator";
import type { EntModoWork } from "@/lib/ai/ent-modo-models";
import { OFFLINE_CSS } from "./offline-work-css";
import { OFFLINE_RUNTIME_JS } from "./offline-work-runtime";

export type OfflineWorkKind = "test" | "homework" | "sor" | "soch" | "current";

export interface OfflineMultiSelectTask {
  id: string;
  type: "MULTI_SELECT";
  question: string;
  options: string[];
  correctIndices: number[];
  points: number;
  hint?: string;
  objectiveCode?: string;
  criterionTexts?: string[];
  timeLimitSec?: number;
}

export type OfflineTask = InteractiveTask | OfflineMultiSelectTask;

export interface OfflineWorkTaskItem {
  stageTitle?: string;
  topic?: string;
  contextTitle?: string;
  contextPassage?: string;
  task: OfflineTask;
}

export interface OfflineWorkSpec {
  workId?: string;
  assignmentId?: string;
  assignmentCode?: string;
  planId?: string;
  title: string;
  topic: string;
  subject: string;
  grade: number | null;
  className?: string;
  kind: OfflineWorkKind;
  language: "ru" | "kz";
  feedbackMode: "none" | "correct_only";
  durationMinutes?: number | null;
  tasks: OfflineWorkTaskItem[];
}

function escapeHtml(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function jsonSafe(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function safeDownloadFileName(raw: string, ext: string): string {
  const cleaned = String(raw || "work")
    .trim()
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 90)
    .trim();
  return `${cleaned || "work"}.${ext.replace(/^\./, "")}`;
}

export function planToOfflineSpec(
  plan: LessonPlanRow,
  options?: { subject?: string },
): OfflineWorkSpec {
  const stages = plan.content.stages;
  const isKz = plan.language === "kz";
  const stageLabels: Array<["beginning" | "middle" | "end", string]> = isKz
    ? [
        ["beginning", "Сабақтың басы"],
        ["middle", "Сабақтың ортасы"],
        ["end", "Сабақтың соңы"],
      ]
    : [
        ["beginning", "Начало урока"],
        ["middle", "Середина урока"],
        ["end", "Конец урока"],
      ];

  const tasks: OfflineWorkTaskItem[] = [];
  for (const [key, label] of stageLabels) {
    for (const task of stages[key]?.tasks ?? []) {
      tasks.push({
        stageTitle: label,
        topic: task.objectiveCode || plan.content.topic || plan.title,
        task,
      });
    }
  }

  return {
    planId: plan.id,
    workId: `plan:${plan.id}`,
    title: plan.title || plan.content.topic || "Интерактивные задания",
    topic: plan.content.topic || plan.title,
    subject: options?.subject || "Предмет",
    grade: plan.grade ?? null,
    className: plan.content.header?.grade || (plan.grade ? `${plan.grade} класс` : ""),
    kind: "homework",
    language: isKz ? "kz" : "ru",
    feedbackMode: "correct_only",
    tasks,
  };
}

export function sorSochVariantToOfflineSpec(
  work: SorSochWork,
  variant: 1 | 2,
  options?: {
    workId?: string;
    assignmentId?: string;
    assignmentCode?: string;
  },
): OfflineWorkSpec {
  const isKz = work.language === "kz";
  const variantTasks = variant === 1 ? work.variant1 : work.variant2;
  const descriptorByNum = new Map(work.descriptors.map((d) => [d.taskNumber, d]));
  const isSoch = /соч|тжб/i.test(work.workType);
  const varLabel = isKz ? `${variant}-нұсқа` : `Вариант ${variant}`;

  const tasks: OfflineWorkTaskItem[] = variantTasks.map((t, idx) => {
    const desc = descriptorByNum.get(t.number);
    const rawKey = (variant === 1 ? desc?.answerVariant1 : desc?.answerVariant2) ?? "";
    const objectiveLine = work.learningObjectives[idx % Math.max(1, work.learningObjectives.length)] ?? "";
    const codeMatch = objectiveLine.match(/\b\d+\.\d+\.\d+\.\d+\b/);
    const objectiveCode = codeMatch ? codeMatch[0] : undefined;
    const criterion = desc?.criterion?.trim();
    const levelLabel =
      t.level === "knowledge"
        ? isKz ? "Білу және түсіну" : "Знание и понимание"
        : t.level === "application"
          ? isKz ? "Қолдану" : "Применение"
          : isKz ? "Жоғары деңгей дағдылары" : "Навыки высокого порядка";

    const cleanOptions = (t.options ?? []).map((o) => o.trim()).filter(Boolean);
    if (t.taskType === "mcq" && cleanOptions.length >= 2) {
      let correctIndex = 0;
      const letterMatch = rawKey.trim().match(/^([АБВГДЕABCDEF])\b/i);
      if (letterMatch) {
        const idxMap: Record<string, number> = {
          А: 0, Б: 1, В: 2, Г: 3, Д: 4, Е: 5,
          A: 0, B: 1, C: 2, D: 3, E: 4, F: 5,
        };
        const found = idxMap[letterMatch[1]!.toUpperCase()];
        if (found !== undefined && found < cleanOptions.length) correctIndex = found;
      } else if (rawKey.trim()) {
        const lowerKey = rawKey.trim().toLowerCase();
        const byText = cleanOptions.findIndex(
          (o) => lowerKey.includes(o.toLowerCase()) || o.toLowerCase().includes(lowerKey),
        );
        if (byText >= 0) correctIndex = byText;
      }
      return {
        stageTitle: levelLabel,
        topic: criterion || objectiveLine || work.sectionOrTopic || work.title,
        task: {
          id: `sor-v${variant}-${t.number}`,
          type: "MCQ",
          question: t.prompt,
          options: cleanOptions,
          correctIndex,
          points: t.points,
          ...(objectiveCode ? { objectiveCode } : {}),
          ...(criterion ? { criterionTexts: [criterion] } : {}),
        },
      };
    }

    const numericMatch = rawKey.trim().match(/^-?\d+(?:[.,]\d+)?$/);
    if (numericMatch) {
      return {
        stageTitle: levelLabel,
        topic: criterion || objectiveLine || work.sectionOrTopic || work.title,
        task: {
          id: `sor-v${variant}-${t.number}`,
          type: "NUMERIC",
          question: t.prompt,
          answer: Number(numericMatch[0].replace(",", ".")),
          tolerance: 0.01,
          points: t.points,
          ...(objectiveCode ? { objectiveCode } : {}),
          ...(criterion ? { criterionTexts: [criterion] } : {}),
        },
      };
    }

    const accepted = rawKey
      .split(/\s*[;|]\s*/)
      .map((s) => s.trim())
      .filter(Boolean);

    return {
      stageTitle: levelLabel,
      topic: criterion || objectiveLine || work.sectionOrTopic || work.title,
      task: {
        id: `sor-v${variant}-${t.number}`,
        type: "SHORT_ANSWER",
        question: t.prompt,
        acceptedAnswers: accepted.length > 0 ? accepted : [rawKey.trim() || "—"],
        points: t.points,
        ...(objectiveCode ? { objectiveCode } : {}),
        ...(criterion ? { criterionTexts: [criterion] } : {}),
      },
    };
  });

  return {
    workId: options?.workId ? `${options.workId}:v${variant}` : `sor:${work.subject}:${work.grade}:v${variant}`,
    assignmentId: options?.assignmentId,
    assignmentCode: options?.assignmentCode,
    title: `${work.workType}: ${work.subject} (${work.grade} ${isKz ? "сынып" : "класс"}) — ${varLabel}`,
    topic: work.sectionOrTopic || work.title,
    subject: work.subject,
    grade: work.grade,
    className: `${work.grade} ${isKz ? "сынып" : "класс"}`,
    kind: isSoch ? "soch" : "sor",
    language: work.language,
    feedbackMode: "none",
    durationMinutes: work.durationMinutes,
    tasks,
  };
}

export function entModoToOfflineSpec(
  work: EntModoWork,
  options?: {
    workId?: string;
    assignmentId?: string;
    assignmentCode?: string;
  },
): OfflineWorkSpec {
  const isKz = work.language === "kz";
  const tasks: OfflineWorkTaskItem[] = [];

  for (const q of work.partA) {
    tasks.push({
      stageTitle: isKz ? "А бөлімі (1 жауап)" : "Часть А (1 из 4)",
      topic: q.objectiveCode || work.subject,
      task: {
        id: `ent-a-${q.number}`,
        type: "MCQ",
        question: q.prompt,
        options: q.options,
        correctIndex: q.correctIndex,
        points: 1,
        ...(q.objectiveCode ? { objectiveCode: q.objectiveCode } : {}),
        ...(q.explanation ? { hint: q.explanation } : {}),
      },
    });
  }

  for (const q of work.contextBlock.questions) {
    tasks.push({
      stageTitle: isKz ? "Б бөлімі (Контекст)" : "Часть Б (Контекст)",
      topic: q.objectiveCode || work.contextBlock.title,
      contextTitle: work.contextBlock.title,
      contextPassage: work.contextBlock.passage,
      task: {
        id: `ent-b-${q.number}`,
        type: "MCQ",
        question: q.prompt,
        options: q.options,
        correctIndex: q.correctIndex,
        points: 1,
        ...(q.objectiveCode ? { objectiveCode: q.objectiveCode } : {}),
        ...(q.explanation ? { hint: q.explanation } : {}),
      },
    });
  }

  for (const q of work.partC) {
    tasks.push({
      stageTitle: isKz ? "С бөлімі (1–3 жауап, 2 б.)" : "Часть В (1–3 ответа, 2 б.)",
      topic: q.objectiveCode || work.subject,
      task: {
        id: `ent-c-${q.number}`,
        type: "MULTI_SELECT",
        question: q.prompt,
        options: q.options,
        correctIndices: q.correctIndices,
        points: 2,
        ...(q.objectiveCode ? { objectiveCode: q.objectiveCode } : {}),
        ...(q.explanation ? { hint: q.explanation } : {}),
      },
    });
  }

  return {
    workId: options?.workId || `ent:${work.examKind}:${work.subject}:${work.grade}`,
    assignmentId: options?.assignmentId,
    assignmentCode: options?.assignmentCode,
    title: work.title,
    topic: work.title,
    subject: work.subject,
    grade: work.grade,
    className: `${work.grade} ${isKz ? "сынып" : "класс"}`,
    kind: "test",
    language: work.language,
    feedbackMode: "correct_only",
    durationMinutes: work.durationMinutes,
    tasks,
  };
}

export function buildOfflineWorkHtml(spec: OfflineWorkSpec): string {
  const lang = spec.language === "kz" ? "kk" : "ru";
  const maxScore = spec.tasks.reduce((sum, item) => sum + Math.max(1, item.task.points || 1), 0);
  const payload = {
    work: {
      workId: spec.workId || spec.assignmentId || spec.planId || "offline-work",
      assignmentId: spec.assignmentId || null,
      assignmentCode: spec.assignmentCode || null,
      planId: spec.planId || null,
      title: spec.title,
      topic: spec.topic || spec.title,
      subject: spec.subject || (lang === "kk" ? "Пән" : "Предмет"),
      grade: spec.grade ?? null,
      className: spec.className || (spec.grade ? `${spec.grade} ${lang === "kk" ? "сынып" : "класс"}` : ""),
      kind: spec.kind,
      language: spec.language,
      feedbackMode: spec.feedbackMode,
      durationMinutes: spec.durationMinutes ?? null,
      maxScore,
    },
    tasks: spec.tasks.map((item, index) => ({
      n: index + 1,
      stageTitle: item.stageTitle || (lang === "kk" ? "Тапсырмалар" : "Задания"),
      topic: item.topic || item.task.objectiveCode || spec.topic || spec.title,
      contextTitle: item.contextTitle || null,
      contextPassage: item.contextPassage || null,
      task: item.task,
    })),
  };

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(spec.title)} — Mekty Офлайн</title>
<style>${OFFLINE_CSS}</style>
</head>
<body>
<div class="shell">
  <header class="hdr">
    <div class="hdr-main">
      <div class="eyebrow">${lang === "kk" ? "ОФЛАЙН ЖҰМЫС · ИНТЕРНЕТСІЗ ЖҰМЫС ІСТЕЙДІ" : "ОФЛАЙН-РАБОТА · РАБОТАЕТ БЕЗ ИНТЕРНЕТА"}</div>
      <h1>${escapeHtml(spec.title)}</h1>
      <div class="sub">${escapeHtml([spec.subject, spec.grade ? `${spec.grade} ${lang === "kk" ? "сынып" : "класс"}` : "", spec.topic && spec.topic !== spec.title ? spec.topic : ""].filter(Boolean).join(" · "))}</div>
    </div>
    <div class="hdr-right">
      <div class="pill" id="student-pill" hidden></div>
      <div class="pill pill-timer" id="work-timer" hidden></div>
      <div class="score-box" id="score-box" hidden>
        <div class="score-label">${lang === "kk" ? "Балл" : "Баллы"}</div>
        <div class="score-val"><span id="score-cur">0</span> / <span id="score-max">${maxScore}</span></div>
      </div>
    </div>
  </header>

  <main id="app"></main>

  <footer class="ftr">
    <span class="ftr-note">${lang === "kk" ? "Жауаптар құрылғыда сақталады. Аяқтаған соң нәтиже файлын (.json) жүктеп мұғалімге жіберіңіз." : "Ответы сохраняются локально на устройстве. После завершения скачайте файл результата (.json) и передайте учителю."}</span>
  </footer>
</div>
<div id="confetti-layer"></div>
<script>window.__MEKTY_WORK__ = ${jsonSafe(payload)};</script>
<script>${OFFLINE_RUNTIME_JS}</script>
</body>
</html>`;
}
