/** Добивка рабочего листа до нужного числа заданий и точечная замена одного задания. */
import type { HandoutInput, WorksheetTask, WorksheetTaskType } from "./types";
import { chatJson, worksheetSchema } from "./generate-prompts";
import { normalizeWorksheetTasks, validateWorksheet } from "./generate-validate";

/** Ключ задания для дедупликации при добивке. */
function taskKey(t: WorksheetTask): string {
  return `${t.type}:${t.prompt.toLowerCase().slice(0, 120)}`;
}

/**
 * Добирает недостающие задания по одному, не повторяя уже полученные.
 *
 * Отдельный вызов на задание вместо одного запроса «ещё N»: у модели
 * сбивается нумерация этапов и类型, а одиночная генерация (тем же
 * кодом, что regenerateWorksheetTask) даёт стабильный результат.
 */
export async function topUpWorksheetTasks(
  input: HandoutInput,
  existing: WorksheetTask[],
): Promise<WorksheetTask[]> {
  const target = Math.max(3, Math.min(input.count, 10));
  const out = [...existing];
  const seen = new Set(out.map(taskKey));
  const attemptsLeft = target - out.length;
  if (attemptsLeft <= 0) return out;

  // Две дополнительные попытки компенсируют повторы, но ограничивают расход.
  let budget = Math.min(attemptsLeft + 2, 10);
  while (out.length < target && budget > 0) {
    budget -= 1;
    const avoid = out.map((t) => t.prompt).slice(-9);
    try {
      const single = await regenerateWorksheetTask({
        topic: input.topic,
        subject: input.subject,
        grade: input.grade,
        language: input.language,
        // Тип из этапа, который ещё не заполнен: распределяем по слотам.
        type: pickMissingType(out, target),
        stage: pickMissingStage(out, target),
        points: 0,
        kspContext: input.kspContext,
        avoidPrompts: avoid,
      });
      const key = taskKey(single);
      if (seen.has(key)) continue;
      seen.add(key);
      // Стартовая доля от бюджета 10 баллов; точную сумму доведёт
      // enforceTenPoints ниже. Ставить 0 нельзя: enforceTenPoints считает
      // points <= 0 «неоцениваемыми» и задание осталось бы без баллов.
      out.push({ ...single, points: Math.max(1, Math.round(10 / target)) });
    } catch {
      // Провайдер не смог — прекращаем добивку, отдаём что есть.
      break;
    }
  }
  return out;
}

/** Тип задания, которого в листе пока меньше всего. */
function pickMissingType(tasks: WorksheetTask[], target: number): WorksheetTaskType {
  const order: WorksheetTaskType[] = ["open", "multiple_choice", "match", "checklist", "fill_bank", "sort"];
  const quota = Math.ceil(target / order.length);
  for (const type of order) {
    if (tasks.filter((t) => t.type === type).length < quota) return type;
  }
  return order[0];
}

/** Этап, которого в листе пока меньше всего. */
function pickMissingStage(tasks: WorksheetTask[], target: number): "start" | "middle" | "end" {
  const stages = ["start", "middle", "end"] as const;
  const quota = Math.ceil(target / stages.length);
  for (const stage of stages) {
    if (tasks.filter((t) => t.stage === stage).length < quota) return stage;
  }
  return "middle";
}

export interface RegenTaskInput {
  topic: string;
  subject: string;
  grade: number;
  language: "ru" | "kz";
  type: WorksheetTaskType;
  stage: "start" | "middle" | "end";
  /** Баллы сохраняются как у заменяемого задания — сумма листа не меняется. */
  points: number;
  kspContext?: HandoutInput["kspContext"];
  /** Промпты соседних заданий — чтобы не повторяться. */
  avoidPrompts?: string[];
}

/**
 * Точечная замена одного задания: генерирует РОВНО ОДНО задание заданного
 * типа/этапа с готовыми ключами. Баллы и этап фиксируются вызывающим кодом.
 */
export async function regenerateWorksheetTask(input: RegenTaskInput): Promise<WorksheetTask> {
  const lang = input.language === "kz" ? "казахский" : "русский";
  const avoid = (input.avoidPrompts ?? []).map((p) => p.trim()).filter(Boolean).slice(0, 9);
  const user = `${input.language === "kz" ? "Барлық адам оқитын мәтінді қазақша жаз. Орысша тақырып берілсе, оны аудар." : ""}\nСоставь РОВНО ОДНО задание (tasks: массив из 1 элемента) типа "${input.type}" на ${lang} по теме «${input.topic}» для ${input.grade} класса (${input.subject}), этап урока "${input.stage}".
Правила качества: только конкретные факты темы (термины, числа, примеры) — без заглушек вида «Понятие 1», «Описание А». Обязательно: prompt, criterion (проверяемое действие), descriptor (наблюдаемый результат), все ключи типа (expectedAnswer / correctIndex / correctChoice / correctFlags / options+pairs / wordBank / groups+items / situation — что применимо), imagePromptEn — null. Для "interactive": link — null. Для "reflection": reflectionOptions — ровно 3.${avoid.length ? `\nНе повторяй эти соседние задания:\n${avoid.map((p) => `• ${p.slice(0, 200)}`).join("\n")}` : ""}
title/intro/metaLine — короткие нейтральные строки (не используются).`;
  const parsed = await chatJson("generation", "worksheet_single", worksheetSchema(), user, 0.7, (content) =>
    validateWorksheet(
      { kind: "worksheet", topic: input.topic, subject: input.subject, grade: input.grade, language: input.language, count: 1, kspContext: input.kspContext },
      content,
    ),
  );
  const task = parsed.tasks.find((t) => t.type === input.type) ?? parsed.tasks[0];
  if (!task) throw new Error("AI не вернул задание");
  return { ...normalizeWorksheetTasks([task])[0], points: input.points, stage: input.stage };
}
