/**
 * Interactive classroom tasks attached to lesson stages.
 *
 * Tasks live inside `KspContent.stages[*].tasks` (JSON inside `lesson_plans.content`).
 * Future phases (student assignment / BilimClass sync) will add a separate
 * `interactive_task_attempts` table; the task shape here is designed to port.
 */

import type { ReusableBlockProvenance } from "@/lib/types/provenance";

export type DifferentiationLevel = "A" | "B" | "C";

export type TaskType =
  | "MCQ" // single-choice multiple-choice
  | "TRUE_FALSE"
  | "SHORT_ANSWER"
  | "FILL_BLANK"
  | "MATCHING"
  | "ORDERING"
  | "NUMERIC";

export interface BaseTask {
  id: string;
  type: TaskType;
  question: string;
  hint?: string;
  points: number;
  objectiveCode?: string;
  /** Exact criterion texts selected in the KSP; optional for legacy tasks. */
  criterionTexts?: string[];
  /** Уровень дифференциации: A (базовый) / B (средний) / C (продвинутый). */
  differentiationLevel?: DifferentiationLevel;
  /** Teacher-only provenance; public learner tasks are projected without these flags. */
  aiGenerated?: boolean;
  /** Explicit human review; any subsequent teacher edit resets this to false. */
  aiReviewed?: boolean;
  /** Source metadata for a teacher-owned copy from another KSP. */
  copiedFrom?: ReusableBlockProvenance;
  /** Optional per-task timer in seconds. When > 0, player shows countdown. */
  timeLimitSec?: number;
  /** When true, MCQ options are shuffled on each render for the student. */
  shuffle?: boolean;
}

export interface McqTask extends BaseTask {
  type: "MCQ";
  options: string[];
  /** Index of the correct option in `options`. */
  correctIndex: number;
}

export interface TrueFalseTask extends BaseTask {
  type: "TRUE_FALSE";
  correct: boolean;
}

export interface ShortAnswerTask extends BaseTask {
  type: "SHORT_ANSWER";
  /** Accepted answers (case-insensitive, trimmed, any match wins). */
  acceptedAnswers: string[];
}

export interface FillBlankTask extends BaseTask {
  type: "FILL_BLANK";
  /** Full sentence with `___` placeholders marking the blanks. */
  template: string;
  /** Ordered expected fillers (one per blank, case-insensitive). */
  answers: string[];
}

export interface MatchingTask extends BaseTask {
  type: "MATCHING";
  left: string[];
  right: string[];
  /** Mapping from left-index to right-index (correct pairing). */
  pairs: Array<{ leftIndex: number; rightIndex: number }>;
}

export interface OrderingTask extends BaseTask {
  type: "ORDERING";
  items: string[];
  /** Correct order expressed as indices into `items`. */
  correctOrder: number[];
}

export interface NumericTask extends BaseTask {
  type: "NUMERIC";
  /** Correct numeric value. */
  answer: number;
  /** Allowed absolute tolerance (|student - answer| ≤ tolerance). Default 0. */
  tolerance: number;
  /** Optional unit label shown next to the input (e.g. “км/ч”, “кг”). */
  unit?: string;
}

export type InteractiveTask =
  | McqTask
  | TrueFalseTask
  | ShortAnswerTask
  | FillBlankTask
  | MatchingTask
  | OrderingTask
  | NumericTask;

export type TaskAnswer =
  | { type: "MCQ"; selectedIndex: number | null }
  | { type: "TRUE_FALSE"; selected: boolean | null }
  | { type: "SHORT_ANSWER"; text: string }
  | { type: "FILL_BLANK"; fillers: string[] }
  | { type: "MATCHING"; pairs: Array<{ leftIndex: number; rightIndex: number }> }
  | { type: "ORDERING"; order: number[] }
  | { type: "NUMERIC"; value: number | null };

export interface TaskResult {
  isCorrect: boolean;
  score: number;
  maxScore: number;
  feedback: string;
}

function norm(s: string): string {
  return s.trim().toLocaleLowerCase("ru-RU").replace(/\s+/g, " ");
}

/** Тексты проверки: ученик видит их на языке интерфейса. */
const FEEDBACK = {
  ru: {
    badFormat: "Неверный формат ответа",
    correct: "Верно!",
    trueLabel: "Верно",
    falseLabel: "Неверно",
    wrongAnswer: (answer: string) => `Неверно. Правильный ответ: «${answer}».`,
    wrongExpected: (answer: string) => `Неверно. Ожидаемый ответ: ${answer}.`,
    fillAll: "Заполните все пропуски",
    blanksOk: "Все пропуски заполнены верно!",
    blanksPartial: (ok: number, total: number, expected: string) => `Правильно: ${ok} из ${total}. Ожидалось: ${expected}.`,
    pairsOk: "Все пары соотнесены верно!",
    pairsPartial: (ok: number, total: number) => `Правильно соотнесено: ${ok} из ${total}.`,
    orderOk: "Правильная последовательность!",
    orderPartial: (ok: number, total: number) => `На своих местах: ${ok} из ${total}.`,
    enterNumber: "Введите число",
  },
  kk: {
    badFormat: "Жауап пішімі қате",
    correct: "Дұрыс!",
    trueLabel: "Дұрыс",
    falseLabel: "Қате",
    wrongAnswer: (answer: string) => `Қате. Дұрыс жауап: «${answer}».`,
    wrongExpected: (answer: string) => `Қате. Күтілген жауап: ${answer}.`,
    fillAll: "Барлық бос орындарды толтырыңыз",
    blanksOk: "Барлық бос орын дұрыс толтырылды!",
    blanksPartial: (ok: number, total: number, expected: string) => `Дұрысы: ${total} ішінен ${ok}. Күтілгені: ${expected}.`,
    pairsOk: "Барлық жұп дұрыс сәйкестендірілді!",
    pairsPartial: (ok: number, total: number) => `Дұрыс сәйкестендірілгені: ${total} ішінен ${ok}.`,
    orderOk: "Реттілік дұрыс!",
    orderPartial: (ok: number, total: number) => `Өз орнында: ${total} ішінен ${ok}.`,
    enterNumber: "Санды енгізіңіз",
  },
} as const;

export function evaluateTask(task: InteractiveTask, answer: TaskAnswer, locale: "ru" | "kk" = "ru"): TaskResult {
  const f = FEEDBACK[locale];
  const maxScore = Math.max(1, task.points);
  if (task.type !== answer.type) {
    return {
      isCorrect: false,
      score: 0,
      maxScore,
      feedback: f.badFormat,
    };
  }

  switch (task.type) {
    case "MCQ": {
      const a = answer as Extract<TaskAnswer, { type: "MCQ" }>;
      const ok = a.selectedIndex === task.correctIndex;
      return {
        isCorrect: ok,
        score: ok ? maxScore : 0,
        maxScore,
        feedback: ok
          ? f.correct
          : f.wrongAnswer(task.options[task.correctIndex] ?? ""),
      };
    }
    case "TRUE_FALSE": {
      const a = answer as Extract<TaskAnswer, { type: "TRUE_FALSE" }>;
      const ok = a.selected === task.correct;
      return {
        isCorrect: ok,
        score: ok ? maxScore : 0,
        maxScore,
        feedback: ok ? f.correct : f.wrongAnswer(task.correct ? f.trueLabel : f.falseLabel),
      };
    }
    case "SHORT_ANSWER": {
      const a = answer as Extract<TaskAnswer, { type: "SHORT_ANSWER" }>;
      const user = norm(a.text);
      const ok = task.acceptedAnswers.some((x) => norm(x) === user);
      return {
        isCorrect: ok,
        score: ok ? maxScore : 0,
        maxScore,
        feedback: ok
          ? f.correct
          : f.wrongExpected(`«${task.acceptedAnswers[0] ?? ""}»`),
      };
    }
    case "FILL_BLANK": {
      const a = answer as Extract<TaskAnswer, { type: "FILL_BLANK" }>;
      if (a.fillers.length !== task.answers.length) {
        return {
          isCorrect: false,
          score: 0,
          maxScore,
          feedback: f.fillAll,
        };
      }
      const correct = task.answers.filter((exp, i) => norm(exp) === norm(a.fillers[i] ?? "")).length;
      const ok = correct === task.answers.length;
      const score = Math.round((correct / task.answers.length) * maxScore);
      return {
        isCorrect: ok,
        score,
        maxScore,
        feedback: ok
          ? f.blanksOk
          : f.blanksPartial(correct, task.answers.length, task.answers.map((x) => `«${x}»`).join(", ")),
      };
    }
    case "MATCHING": {
      const a = answer as Extract<TaskAnswer, { type: "MATCHING" }>;
      const expected = new Map(task.pairs.map((p) => [p.leftIndex, p.rightIndex]));
      const matched = a.pairs.filter((p) => expected.get(p.leftIndex) === p.rightIndex).length;
      const ok = matched === task.pairs.length && a.pairs.length === task.pairs.length;
      const score = Math.round((matched / Math.max(1, task.pairs.length)) * maxScore);
      return {
        isCorrect: ok,
        score,
        maxScore,
        feedback: ok
          ? f.pairsOk
          : f.pairsPartial(matched, task.pairs.length),
      };
    }
    case "ORDERING": {
      const a = answer as Extract<TaskAnswer, { type: "ORDERING" }>;
      const ok =
        a.order.length === task.correctOrder.length &&
        a.order.every((v, i) => v === task.correctOrder[i]);
      const correctPlaces = task.correctOrder.reduce(
        (acc, v, i) => acc + (a.order[i] === v ? 1 : 0),
        0,
      );
      const score = Math.round((correctPlaces / Math.max(1, task.correctOrder.length)) * maxScore);
      return {
        isCorrect: ok,
        score,
        maxScore,
        feedback: ok
          ? f.orderOk
          : f.orderPartial(correctPlaces, task.correctOrder.length),
      };
    }
    case "NUMERIC": {
      const a = answer as Extract<TaskAnswer, { type: "NUMERIC" }>;
      if (a.value === null || Number.isNaN(a.value)) {
        return {
          isCorrect: false,
          score: 0,
          maxScore,
          feedback: f.enterNumber,
        };
      }
      const tol = Math.abs(task.tolerance ?? 0);
      const ok = Math.abs(a.value - task.answer) <= tol;
      const unit = task.unit ? ` ${task.unit}` : "";
      return {
        isCorrect: ok,
        score: ok ? maxScore : 0,
        maxScore,
        feedback: ok
          ? f.correct
          : f.wrongExpected(`${task.answer}${unit}${tol > 0 ? ` (±${tol})` : ""}`),
      };
    }
  }
}

export function emptyTask(type: TaskType): InteractiveTask {
  const id = `t_${Math.random().toString(36).slice(2, 10)}`;
  const base = { id, points: 1 as number };
  switch (type) {
    case "MCQ":
      return { ...base, type, question: "", options: ["", "", "", ""], correctIndex: 0 };
    case "TRUE_FALSE":
      return { ...base, type, question: "", correct: true };
    case "SHORT_ANSWER":
      return { ...base, type, question: "", acceptedAnswers: [""] };
    case "FILL_BLANK":
      return { ...base, type, question: "", template: "Пример: сумма чисел 2 и 3 равна ___.", answers: [""] };
    case "MATCHING":
      return { ...base, type, question: "", left: ["", ""], right: ["", ""], pairs: [{ leftIndex: 0, rightIndex: 0 }, { leftIndex: 1, rightIndex: 1 }] };
    case "ORDERING":
      return { ...base, type, question: "", items: ["", "", ""], correctOrder: [0, 1, 2] };
    case "NUMERIC":
      return { ...base, type, question: "", answer: 0, tolerance: 0 };
  }
}

const TASK_TYPE_LABELS_KK: Record<TaskType, string> = {
  MCQ: "Бір жауапты таңдау",
  TRUE_FALSE: "Дұрыс / қате",
  SHORT_ANSWER: "Қысқа жауап",
  FILL_BLANK: "Бос орынды толтыр",
  MATCHING: "Сәйкестендіру",
  ORDERING: "Ретімен орналастыру",
  NUMERIC: "Сандық жауап",
};

export function taskTypeLabel(t: TaskType, locale: "ru" | "kk" = "ru"): string {
  if (locale === "kk") return TASK_TYPE_LABELS_KK[t];
  switch (t) {
    case "MCQ": return "Выбор одного ответа";
    case "TRUE_FALSE": return "Верно / неверно";
    case "SHORT_ANSWER": return "Короткий ответ";
    case "FILL_BLANK": return "Заполни пропуск";
    case "MATCHING": return "Соотнесение";
    case "ORDERING": return "Расстановка по порядку";
    case "NUMERIC": return "Числовой ответ";
  }
}

export function differentiationLevelLabel(level: DifferentiationLevel, locale: "ru" | "kk" = "ru"): string {
  if (locale === "kk") {
    switch (level) {
      case "A": return "А деңгейі — базалық";
      case "B": return "В деңгейі — орташа";
      case "C": return "С деңгейі — күрделі";
    }
  }
  switch (level) {
    case "A": return "Уровень A — базовый";
    case "B": return "Уровень B — средний";
    case "C": return "Уровень C — продвинутый";
  }
}

/** Бейдж-цвета Tailwind для differentiationLevel */
export function differentiationLevelBadgeClass(level: DifferentiationLevel): string {
  switch (level) {
    case "A": return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "B": return "bg-amber-50 text-amber-700 border-amber-200";
    case "C": return "bg-violet-50 text-violet-700 border-violet-200";
  }
}

export function differentiationLevelHint(level: DifferentiationLevel, locale: "ru" | "kk" = "ru"): string {
  if (locale === "kk") {
    switch (level) {
      case "A": return "Танып-білу және үлгі бойынша орындау";
      case "B": return "Алгоритмді қолдану және түсіндіру";
      case "C": return "Жаңа жағдаятқа көшіру, негіздеу";
    }
  }
  switch (level) {
    case "A": return "Репродуктивный: узнавание, по образцу";
    case "B": return "Продуктивный: применение алгоритма";
    case "C": return "Творческий: перенос, обоснование";
  }
}
