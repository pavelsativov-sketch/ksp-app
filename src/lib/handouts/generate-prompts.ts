/** Промпты, JSON-схемы ответов и вызов модели для раздаточных материалов. */
import { executeWithFallback, getResponseFormat, isAnyProviderConfigured } from "@/lib/ai/providers";
import OpenAI from "openai";

const SYSTEM = `Ты методист РК, готовящий раздаточные материалы по теме урока.
Уровень — соответствующий классу. Вопросы и задания привязаны к теме, без воды. Язык — строго язык, заданный пользователем: все подписи, инструкции, критерии, дескрипторы, варианты ответов, ключи и введение пиши на нём. Не смешивай русский и казахский. Перед выдачей проверь, что каждое задание решается по конкретным знаниям темы и соответствует указанной цели обучения.
Текст заданий не содержит разметки markdown: ни звёздочек, ни таблиц с символом |. Таблицы только через поля compare и table_fix.
Отвечай строго в JSON по схеме, без markdown и без пояснений.`;

const EXACT_SUBJECT = /математ|алгебр|геометр|физик|хими/i;

/** Математика, физика и химия: лист про вычисления. Общая структура давала им «перечисли свойства». */
export function isExactSubject(subject: string): boolean {
  return EXACT_SUBJECT.test(subject);
}

export const EXACT_STRUCTURE = `2. ОБЯЗАТЕЛЬНАЯ СТРУКТУРА: на этом предмете ученик РЕШАЕТ, а не рассуждает о теме.
   - Первое задание: "fill_bank" или "multiple_choice", разминка с 3–4 короткими примерами.
   - 2–3 задания "open": столбик из 4–6 конкретных примеров с числами («Вычисли: 3/8 + 2/8 = ____»), от простых к сложным. expectedAnswer содержит ответы и ход решения.
   - Одно задание "match": options это выражения, pairs это их результаты.
   - Одно задание "table_fix" («Найди ошибку в решении»): 2–3 решения с типичными ошибками, expectedAnswer это «ошибка → исправление».
   - Одно задание "case_study": задача из жизни с числами, expectedAnswer это решение по шагам.
   ЗАПРЕЩЕНЫ задания «перечисли свойства», «распредели термины», «нарисуй инфографику». Первому заданию заполни imagePromptEn: красочная иллюстрация темы без текста и чисел. Каждый ответ получи вычислением и проверь.`;

export const GENERAL_STRUCTURE = `2. ОБЯЗАТЕЛЬНАЯ СТРУКТУРА (как на образце учителя, при count ≥ 5):
   - Задание 1 "match": prompt «Соотнеси термин и его определение». options это 6–8 терминов темы, pairs их настоящие определения В ТОМ ЖЕ порядке и БЕЗ самого термина (перемешивает программа). expectedAnswer перечисляет пары. Обязательно заполни imagePromptEn: широкая красочная иллюстрация темы без текста.
   - Задание 2 "fill_bank": prompt это ТОЛЬКО 5 пронумерованных предложений с "_____" в начале или середине, каждое с новой строки. wordBank это нужные слова и 1 лишнее. expectedAnswer это предложения с ответами.
   - Задание 3 "open": prompt это 2 вопроса «Что такое …?», каждый с новой строки, с номером. expectedAnswer это определения.
   - Задание 4 "compare": prompt «Сравни …». compareColumns: ["Критерий сравнения", "что сравниваем 1", "что сравниваем 2"]. compareRows это 4–5 критериев. expectedAnswer заполняет таблицу строками «критерий: значение 1 / значение 2».
   - Задание 5 "interactive": prompt «Отсканируй QR-код или перейди по ссылке». link только null, учитель вставит ссылку сам.
   - Остальные задания при count > 5 выбирай по теме: "sort", "case_study", "multiple_choice", "odd_one_out", "ordering". Последним при count ≥ 6 поставь "reflection".`;

/** Лист на шесть заданий модель пишет десятки секунд: общий таймаут задач в 12 с его обрывал. */
const HANDOUT_TIMEOUT_MS = 45_000;
/**
 * Все попытки вместе укладываются в лимит функции (120 с): в проде Mercury вернул
 * битый JSON, два MXR ушли в таймаут, и функцию убили без ответа учителю.
 */
const HANDOUT_BUDGET_MS = 95_000;

export async function chatJson<T>(
  // Цепочка КСП: после Mercury быстрый Groq, а не медленный MXR цепочки агента.
  task: "generation",
  name: string,
  schema: Record<string, unknown>,
  user: string,
  temperature: number,
  validate: (content: string) => T,
): Promise<T> {
  if (isAnyProviderConfigured()) {
    return executeWithFallback(task, async (client, model, config) => {
      const response = await client.chat.completions.create({
        model,
        temperature,
        // Бюджет ответа берём у провайдера: без него Groq считает по своему
        // дефолту и отвечает 429, если модель лимитирована по OTPM.
        max_completion_tokens: config.maxTokens ?? 8192,
        messages: [{ role: "system", content: `${SYSTEM}\nJSON Schema: ${JSON.stringify(schema)}` }, { role: "user", content: user }],
        response_format: getResponseFormat(config, { name, schema }),
      });
      // Валидация здесь → ошибка структуры срывает попытку этого провайдера
      // и запускает следующий, а не доходит до рендера как «успех».
      return validate(response.choices[0]?.message.content ?? "");
    }, { timeoutMs: HANDOUT_TIMEOUT_MS, budgetMs: HANDOUT_BUDGET_MS });
  }

  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const response = await client.chat.completions.create({
    model: process.env.OPENAI_MODEL ?? "gpt-4o-mini", temperature,
    messages: [{ role: "system", content: `${SYSTEM}\nJSON Schema: ${JSON.stringify(schema)}` }, { role: "user", content: user }],
    response_format: { type: "json_schema", json_schema: { name, schema, strict: true } },
  });
  return validate(response.choices[0]?.message.content ?? "");
}

/**
 * Схема задания рабочего листа. Для strict-режима OpenAI все свойства должны
 * быть перечислены в `required` (необязательные — через тип ["…", "null"]),
 * поэтому nullable-поля эталонных типов тоже в required.
 */
const WORKSHEET_TASK_FIELDS = [
  "compareColumns",
  "compareRows",
  "type",
  "prompt",
  "criterion",
  "descriptor",
  "points",
  "options",
  "pairs",
  "correctIndex",
  "expectedAnswer",
  "wordBank",
  "tableHeaders",
  "tableRows",
  "situation",
  "errorsCount",
  "choices",
  "correctChoice",
  "reflectionOptions",
  "teacherNote",
  "stage",
  "link",
  "imagePromptEn",
  "groups",
  "items",
  "correctFlags",
  "difficulty",
  "searchWords",
  "letterGrid",
  "orderItems",
  "correctOrder",
  "oddItems",
  "oddIndex",
  "oddReason",
  "categories",
  "categoryItems",
  "categoryAnswer",
] as const;

export function worksheetSchema(): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    required: ["title", "intro", "metaLine", "tasks"],
    properties: {
      title: { type: "string" },
      intro: { type: "string" },
      metaLine: { type: "string" },
      tasks: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: [...WORKSHEET_TASK_FIELDS],
          properties: {
            type: { type: "string", enum: ["open", "fill", "multiple_choice", "match", "true_false", "sort", "checklist", "case_study", "fill_bank", "table_fix", "compare", "scenario_fix", "choice_buttons", "reflection", "interactive", "creative", "word_search", "ordering", "odd_one_out", "categorize"] },
            stage: { type: ["string", "null"], enum: ["start", "middle", "end", null] },
            prompt: { type: "string" },
            criterion: { type: "string" },
            descriptor: { type: "string" },
            points: { type: "integer", minimum: 0, maximum: 10 },
            options: { type: ["array", "null"], items: { type: "string" } },
            pairs: { type: ["array", "null"], items: { type: "string" } },
            correctIndex: { type: ["integer", "null"] },
            expectedAnswer: { type: ["string", "null"] },
            wordBank: { type: ["array", "null"], items: { type: "string" } },
            tableHeaders: { type: ["array", "null"], items: { type: "string" } },
            tableRows: { type: ["integer", "null"] },
            compareColumns: { type: ["array", "null"], items: { type: "string" } },
            compareRows: { type: ["array", "null"], items: { type: "string" } },
            situation: { type: ["string", "null"] },
            errorsCount: { type: ["integer", "null"] },
            choices: { type: ["array", "null"], items: { type: "string" } },
            correctChoice: { type: ["integer", "null"] },
            reflectionOptions: { type: ["array", "null"], items: { type: "string" } },
            teacherNote: { type: ["string", "null"] },
            link: { type: ["string", "null"] },
            imagePromptEn: { type: ["string", "null"], description: "Детальный английский промпт для генерации иллюстрации к заданию (если нужна)" },
            groups: { type: ["array", "null"], items: { type: "string" } },
            items: { type: ["array", "null"], items: { type: "string" } },
            correctFlags: { type: ["array", "null"], items: { type: "boolean" } },
            difficulty: { type: ["string", "null"], enum: ["easy", "medium", "hard", null] },
            searchWords: { type: ["array", "null"], items: { type: "string" } },
            letterGrid: { type: ["array", "null"], items: { type: "array", items: { type: "string" } } },
            orderItems: { type: ["array", "null"], items: { type: "string" } },
            correctOrder: { type: ["array", "null"], items: { type: "integer" } },
            oddItems: { type: ["array", "null"], items: { type: "string" } },
            oddIndex: { type: ["integer", "null"] },
            oddReason: { type: ["string", "null"] },
            categories: { type: ["array", "null"], items: { type: "string" } },
            categoryItems: { type: ["array", "null"], items: { type: "string" } },
            // Разбивка по категориям хранится как строки «категория: элемент»:
            // произвольный объект без additionalProperties:false Groq и другие
            // провайдеры со strict-схемой отвергали целиком — падал весь лист.
            categoryAnswer: { type: ["array", "null"], items: { type: "string" } },
          },
        },
      },
    },
  };
}

export function flashcardsSchema(): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    required: ["title", "intro", "cards"],
    properties: {
      title: { type: "string" },
      intro: { type: "string" },
      cards: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["front", "back", "example", "checkQuestion"],
          properties: {
            front: { type: "string" },
            back: { type: "string" },
            example: { type: "string" },
            checkQuestion: { type: "string" },
          },
        },
      },
    },
  };
}

export function crosswordSchema(): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    required: ["title", "intro", "words"],
    properties: {
      title: { type: "string" },
      intro: { type: "string" },
      words: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["word", "clue"],
          properties: {
            word: { type: "string" },
            clue: { type: "string" },
          },
        },
      },
    },
  };
}
