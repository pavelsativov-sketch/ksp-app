import { layoutCrossword } from "./crossword";
import { illustrateFlashcards, illustrateWorksheetTasks } from "./images";
import { isAnyProviderConfigured } from "@/lib/ai/providers";
import { HandoutQuotaError } from "@/lib/billing/quota-error";
import { buildLocalCrossword, buildLocalFlashcards } from "./local-flashcards";
import { buildLocalWorksheet } from "./local-worksheet";
import { log } from "@/lib/logger";
import type { Crossword, FlashcardSet, Handout, HandoutInput, Worksheet, WorksheetTask } from "./types";
import { EXACT_STRUCTURE, GENERAL_STRUCTURE, chatJson, crosswordSchema, flashcardsSchema, isExactSubject, worksheetSchema } from "./generate-prompts";
import { clueRevealsWord, enforceTenPoints, normalizeWorksheetTasks, validateCrossword, validateFlashcards, validateWorksheet } from "./generate-validate";
import { topUpWorksheetTasks } from "./generate-topup";

// Публичный API модуля не меняется: части живут в generate-prompts, generate-validate и generate-topup.
export { isExactSubject } from "./generate-prompts";
export { clueRevealsWord, enforceTenPoints, withoutTerm } from "./generate-validate";
export { regenerateWorksheetTask, type RegenTaskInput } from "./generate-topup";

/**
 * Генерация раздаточного материала по теме урока.
 *
 * Использует общий набор текстовых AI-провайдеров. Если они недоступны,
 * применяет локальный конструктор с явной отметкой о необходимости проверки.
 */
export async function generateHandout(input: HandoutInput): Promise<Handout> {
  // Локальная версия остаётся полезной и честно помеченной как degraded.
  // Она не выдаёт шаблон за результат AI и не списывает AI-квоту.
  if (!isAnyProviderConfigured() && !process.env.OPENAI_API_KEY) {
    if (input.kind === "worksheet") {
      const sheet: Worksheet = { kind: "worksheet", language: input.language, ...buildLocalWorksheet(input), degraded: true, learningObjectives: input.kspContext?.learningObjectives };
      // Preserve requested card layout in the local fallback too; image
      // generation stays an independent opt-in feature.
      if (input.cardLayout || input.withImages || input.generateImages) {
        sheet.cardLayout = true;
      }
      if (input.withImages || input.generateImages) {
        const { items, created } = await illustrateWorksheetTasks(sheet.tasks, { topic: input.topic, subject: input.subject, grade: input.grade }, imageSlotReserver(input));
        sheet.tasks = items;
        sheet.imagesFailed = items.some((task) => task.imagePromptEn?.trim()) && created === 0;
      }
      return sheet;
    }
    if (input.kind === "flashcards") {
      const set = buildLocalFlashcards(input);
      if (input.withImages) {
        const { items, created } = await illustrateFlashcards(set.cards, { topic: input.topic, subject: input.subject, grade: input.grade, language: input.language }, imageSlotReserver(input));
        set.cards = items;
        set.imagesFailed = set.cards.length > 0 && created === 0;
      }
      return set;
    }
    const puzzle = buildLocalCrossword(input);
    if (puzzle.grid.length === 0) {
      throw new Error("Не удалось составить кроссворд: добавьте не менее трёх терминов из темы или целей урока.");
    }
    return puzzle;
  }
  // Слот за текстовую генерацию — до обращения к провайдерам.
  const genSlot = input.quota ? await input.quota.reserve("assist") : { ok: true as const };
  if (!genSlot.ok) {
    throw new HandoutQuotaError();
  }
  let keepGenerationSlot = true;
  try {
    const handout = await runGeneration(input);
    await genSlot.finalize?.(true);
    return handout;
  } catch (e) {
    // Не списать слот за неудачную генерацию.
    keepGenerationSlot = false;
    throw e;
  } finally {
    if (!keepGenerationSlot) await genSlot.finalize?.(false).catch(() => {});
  }
}

/** Резерв AI-операции отклонён — вызывающий роут превращает в 429. */
export { HandoutQuotaError } from "@/lib/billing/quota-error";

async function runGeneration(input: HandoutInput): Promise<Handout> {
  if (input.kind === "worksheet") {
    const sheet = await aiWorksheet(input);
    // Карточный режим без картинок возможен,
    // а картинки — только при явном withImages или generateImages.
    const wantImages = Boolean(input.withImages || input.generateImages);
    const cardLayout = Boolean(input.cardLayout || wantImages);
    if (cardLayout) {
      sheet.cardLayout = true;
    }
    if (wantImages) {
      const prepared = withIllustrationPrompt(sheet.tasks, input);
      const { items, created } = await illustrateWorksheetTasks(prepared, {
        topic: input.topic,
        subject: input.subject,
        grade: input.grade,
      }, imageSlotReserver(input));
      sheet.tasks = items;
      // Пометка ставится только когда провайдер не дал ни одной картинки.
      // Раньше сравнивалось `created < items.length`, где items — ВСЕ задания,
      // а иллюстрируются лишь те, у которых модель выдала imagePromptEn.
      // Если промпты были у 2 заданий из 6 и обе картинки пришли, учитель
      // получал в документе «сервис изображений временно недоступен» при
      // полном успехе — и не доверял материалу зря.
      const illustratable = items.filter((task) => task.imagePromptEn && task.imagePromptEn.trim()).length;
      sheet.imagesFailed = illustratable > 0 && created === 0;
    }
    if (input.cardLayout) {
      sheet.cardLayout = true;
    }
    if (input.kspContext?.learningObjectives) {
      sheet.learningObjectives = input.kspContext.learningObjectives;
    }
    return sheet;
  }
  if (input.kind === "flashcards") {
    const set = await flashcardsWithFallback(input);
    if (input.withImages) {
      const { items, created } = await illustrateFlashcards(set.cards, {
        topic: input.topic,
        subject: input.subject,
        grade: input.grade,
        language: input.language,
      }, imageSlotReserver(input));
      set.cards = items;
      // Для памяток промпт строится из самой карточки, поэтому иллюстрируются
      // все. Пометка ставится, когда провайдер не вернул ни одной картинки —
      // раньше она сравнивала created с числом карточек и срабатывала бы
      // при частичном успехе, а это норма, а не сбой.
      set.imagesFailed = items.length > 0 && created === 0;
    }
    return set;
  }
  return await crosswordWithFallback(input);
}

/** Модель часто забывает про картинку, а лист без неё не похож на образец: одна иллюстрация есть всегда. */
function withIllustrationPrompt(tasks: WorksheetTask[], input: HandoutInput): WorksheetTask[] {
  if (tasks.some((task) => task.imagePromptEn?.trim())) return tasks;
  const target = tasks.findIndex((task) => task.type === "match");
  const index = target >= 0 ? target : tasks.findIndex((task) => task.type !== "reflection");
  return tasks.map((task, i) => (i === index ? { ...task, imagePromptEn: `Colourful illustration of the school topic "${input.topic}" (${input.subject}), grade ${input.grade}.` } : task));
}

/** Резерватор слотов квоты изображений для генератора иллюстраций. */
function imageSlotReserver(input: HandoutInput) {
  return async () => {
    if (!input.quota) return { ok: true as const };
    return input.quota.reserve("image");
  };
}

async function aiWorksheet(input: HandoutInput): Promise<Worksheet> {
  const lang = input.language === "kz" ? "казахский" : "русский";
  // Эталон рабочего листа РК (см. _refimg image4..image9):
  // баннеры «Задание №N», таблицы с тёмно-синей рамкой и цветной шапкой,
  // персиковое облако-сценарий, кнопки-варианты ответа, блок «Ответы для учителя»,
  // дескрипторы и рефлексия-смайлики в конце.
  let contextBlock = "";
  if (input.kspContext) {
    const { learningObjectives, assessmentCriteria, stages } = input.kspContext;
    contextBlock = `
КОНТЕКСТ УРОКА (обязательно свяжи задания с этим!):
- Цели обучения: ${learningObjectives.join("; ")}
- Критерии оценивания: ${assessmentCriteria.join("; ")}
- Планируемые активности на уроке: 
  * Начало: ${stages.find(s => s.stage === "start")?.activities || "нет"}
  * Середина: ${stages.find(s => s.stage === "middle")?.activities || "нет"}
  * Конец: ${stages.find(s => s.stage === "end")?.activities || "нет"}`;
  }

  const exact = isExactSubject(input.subject);
  const structure = exact ? EXACT_STRUCTURE : GENERAL_STRUCTURE;
  const difficultyLabel = input.difficulty === "easy" ? "лёгкий" : input.difficulty === "hard" ? "сложный" : "средний";
  const user = `${input.language === "kz" ? "НАЗАР АУДАР: барлық мәтін табиғи қазақ тілінде болсын. Егер тақырып, пән немесе оқу мақсаты орысша берілсе, оларды мағынасын сақтап қазақшаға аудар. Орысша нұсқауларды, жауаптарды және бағалау атауларын қоспа. JSON өрістерінің атауларын өзгертпе." : ""}\nСоставь рабочий лист (worksheet) на ${lang} по теме «${input.topic}» для ${input.grade} класса (${input.subject}).${contextBlock}

Кол-во заданий: ${input.count}. Используй РАЗНЫЕ типы (не повторяй один тип подряд). Уровень сложности: ${difficultyLabel}.

ЭТАЛОН КАЧЕСТВА (обязательно, как в лучших листах учителей):
1. КОНКРЕТИКА ВМЕСТО АБСТРАКЦИИ. Каждое задание содержит реальные факты темы: термины, определения, числа, имена, даты, примеры. ЗАПРЕЩЕНЫ заглушки вида «Понятие 1», «Описание B», «Тема относится к предмету», «Ключевое понятие — _____» без контекста, повтор названия темы вместо ответа. Ученик должен работать с содержанием, а не с названием темы.
${structure}
3. ОСТАЛЬНЫЕ ТИПЫ — только с конкретным содержанием:
   - "multiple_choice": 4 варианта, каждый — факт/число/пример по теме (не «изучается в N классе»); correctIndex (0..3).
   - "fill_bank": prompt — ТОЛЬКО 3–6 пронумерованных предложений с "_____", каждое с новой строки; wordBank — 4–8 конкретных слов темы (1–2 лишних); expectedAnswer — предложения с вставленными словами.
   - "compare": таблица сравнения; compareColumns — шапка из 3 столбцов, compareRows — 3–5 критериев; expectedAnswer — заполненные строки.
   - "table_fix"/"scenario_fix": жизненная ситуация с 3–4 ошибками по теме; expectedAnswer — «ошибка → исправление».
   - "choice_buttons": 2–4 варианта-кнопки с данными; correctChoice + объяснение.
   - "fill": предложение с "_____" про конкретный факт (не «ключевое понятие темы»).
   - "true_false": конкретное проверяемое утверждение по теме (не «тема относится к предмету»).
   - "word_search": searchWords — 5–8 слов темы для поиска в сетке букв; expectedAnswer — список слов.
   - "ordering": orderItems — 4–6 элементов для упорядочивания (по времени, размеру, важности); expectedAnswer — правильная последовательность.
   - "odd_one_out": oddItems — 4–6 элементов, один лишний; oddIndex — индекс лишнего; oddReason — объяснение.
   - "categorize": categories — 2–3 категории; categoryItems — 6–10 элементов для распределения; expectedAnswer — разбивка по категориям.
4. СТИЛЬ: игровые формулировки («Помоги герою…», «Расследуй…», «Представь, что ты…»), современный язык для ${input.grade} класса, но без воды — каждое слово про тему.
5. ГЕНЕРАЦИЯ ИЛЛЮСТРАЦИЙ: для 2–3 самых визуальных заданий заполни imagePromptEn — детальный английский промпт без текста на картинке (No text, no words). Для остальных — null.
6. ЭТАПЫ: каждому заданию укажи stage — "start" (1–2 лёгких, 2–3 балла), "middle" (основная работа, 5–6 баллов), "end" (закрепление/рефлексия, 2–3 балла). Порядок в массиве: start → middle → end. Если заданий ≥ 5, ПОСЛЕДНИМ сделай "reflection" (points 0, reflectionOptions — ровно 3).
7. БАЛЛЫ И МЕТА: каждый task имеет criterion (проверяемое действие), descriptor (наблюдаемый результат), points. Сумма points ровно 10 (reflection — 0). Укажи intro (1–2 предложения про тему, не «демо») и metaLine ("ФИО ученика: ____ Класс: ${input.grade} Дата: ____").
8. ОТВЕТЫ УЧИТЕЛЮ: обязательно заполни expectedAnswer (open/fill/fill_bank/sort/checklist/case_study/table_fix/scenario_fix/choice_buttons/creative/interactive/word_search/ordering/odd_one_out/categorize), correctIndex (multiple_choice/true_false), correctChoice (choice_buttons), correctFlags (checklist), oddIndex+oddReason (odd_one_out). Без ключей лист считается браком.
9. СЛОЖНОСТЬ: каждому заданию укажи difficulty — "easy", "medium" или "hard" в соответствии с уровнем.
10. ФИНАЛЬНОЕ ЗАДАНИЕ: последним (перед reflection) добавь "creative" с коротким призывом и местом для ответа — «Придумай пример …:», «Составь свой …:». В лист оно печатается отдельной курсивной строкой внизу, поэтому не дублируй длинные инструкции.
12. ВИЗУАЛЬНАЯ СТРУКТУРА ЛИСТА: короткий заголовок по теме, место для имени/класса/даты, отдельные хорошо различимые задания. Если тему можно изучать через изображения, добавь одно наблюдательное задание с 3–5 разными объектами/примерами и вопросом на определение или классификацию; для него заполни imagePromptEn. Добавь отдельное задание на сопоставление конкретных примеров с типами/категориями и одно задание с достаточным местом для письменного объяснения. Даже без сгенерированной иллюстрации задания должны оставаться полностью понятными по тексту.`;

  const schema = worksheetSchema();
  // Парсинг и валидация внутри executeWithFallback: битый JSON/структура
  // считается ошибкой попытки и переключает провайдера на следующего.
  let parsed: Omit<Worksheet, "kind">;
  try {
    parsed = await chatJson("generation", "worksheet", schema, user, 0.6, (content) =>
      validateWorksheet(input, content),
    );
  } catch (err) {
    // Последний рубеж: AI недоступен (503/429/пустой ответ), но учитель всё
    // равно должен получить рабочий лист, а не 500. Отдаём методический
    // шаблон по той же схеме и с той же раскладкой баллов.
    log.warn("AI-лист недоступен, собираем локальный шаблон", {
      topic: input.topic,
      reason: err instanceof Error ? err.message : String(err),
    });
    return {
      kind: "worksheet",
      language: input.language,
      ...buildLocalWorksheet(input),
      degraded: true,
    };
  }

  // Добивка: модель часто отдаёт меньше заданий, чем просили (длинный JSON
  // обрывается, часть заданий не проходит валидацию). Без этого учитель
  // выбирал «5 заданий» и получал 2. Просим по одному недостающему, пока
  // не наберётся нужное количество.
  const target = Math.max(3, Math.min(input.count, 10));
  let filled: WorksheetTask[] = [];
  try {
    filled = await topUpWorksheetTasks(input, parsed.tasks);
  } catch (err) {
    // Добивка тоже может упасть: провайдер ушёл в 429 посреди задачи.
    // Раньше эта ошибка вылетала наружу и учитель получал 500 вместо листа,
    // хотя первую часть AI уже вернул и она годна к печати.
    log.warn("Добивка заданий не удалась, отдаём то, что есть", {
      topic: input.topic,
      reason: err instanceof Error ? err.message : String(err),
    });
  }

  if (filled.length < target) {
    if (filled.length >= 3) {
      // Трёх заданий достаточно для рабочего листа: предупреждаем и
      // печатаем, вместо того чтобы отнимать материал целиком.
      log.warn("Лист неполон", { topic: input.topic, have: filled.length, target });
      return {
        kind: "worksheet",
        language: input.language,
        ...parsed,
        tasks: enforceTenPoints(normalizeWorksheetTasks(filled)),
        degraded: true,
      };
    }
    // Меньше трёх — это не лист. Отдаём локальный шаблон: он гарантированно
    // собирается и печатается.
    log.warn("AI вернул слишком мало заданий, собираем локальный шаблон", {
      topic: input.topic,
      have: filled.length,
    });
    return {
      kind: "worksheet",
      language: input.language,
      ...buildLocalWorksheet(input),
      degraded: true,
    };
  }
  return { kind: "worksheet", language: input.language, ...parsed, tasks: enforceTenPoints(normalizeWorksheetTasks(filled)) };
}

async function aiFlashcards(input: HandoutInput): Promise<FlashcardSet> {
  const lang = input.language === "kz" ? "казахский" : "русский";
  const objectives = (input.kspContext?.learningObjectives ?? []).filter((o) => o.trim());
  const user = `${input.language === "kz" ? "Барлық карточка мәтінін қазақша жаз. Орысша тақырып берілсе, оны қазақшаға аудар." : ""}\nСоставь опорные карточки на ${lang} по теме «${input.topic}» для ${input.grade} класса (${input.subject}). Карточки печатают, вырезают, и ученик вклеивает их в тетрадь: это конспект, к которому он возвращается на уроке и дома.
Количество карточек: РОВНО ${input.count}.
Каждая карточка умещается в 1/6 листа A4:
- front: термин или правило, 1–5 слов;
- back: определение или правило, не больше 2 коротких предложений;
- example: один конкретный пример или образец решения;
- checkQuestion: короткий вопрос для самопроверки.
Карточки должны отличаться по роли: определение, пример, сравнение, правило, применение, частая ошибка, мини-задача. Не повторяй одну мысль разными словами. Не пиши «Понятие 1», «важный термин», «пример из жизни» без конкретики. Текст должен быть коротким, живым и понятным ученику ${input.grade} класса.${objectives.length ? `\nОпирайся на цели урока:\n${objectives.map((o) => `• ${o}`).join("\n")}` : ""}`;
  const parsed = await chatJson("generation", "flashcards", flashcardsSchema(), user, 0.5, (content) => validateFlashcards(content, input.language));
  return { kind: "flashcards", language: input.language, ...parsed };
}

/**
 * Карточки с запасным путём.
 *
 * Отказ AI раньше заканчивался 500: учитель остался без памяток, хотя тема
 * и цели урока были известны. Теперь комплект собирается из слов темы, а
 * `degraded` честно сообщает интерфейсу, что формулировки нужно уточнить.
 */
async function flashcardsWithFallback(input: HandoutInput): Promise<FlashcardSet> {
  try {
    return await aiFlashcards(input);
  } catch (err) {
    log.warn("AI-памятки недоступны, собираем по словам темы", {
      topic: input.topic,
      reason: err instanceof Error ? err.message : String(err),
    });
    return buildLocalFlashcards(input);
  }
}

async function aiCrossword(input: HandoutInput): Promise<Crossword> {
  const objectives = (input.kspContext?.learningObjectives ?? []).filter((o) => o.trim());
  // Свои слова учителя: без AI, только нормализация и раскладка.
  if (input.customWords && input.customWords.length > 0) {
    const content = JSON.stringify({
      title: `${input.language === "kz" ? "Сөзжұмбақ" : "Кроссворд"}: ${input.topic}`,
      intro: "",
      words: input.customWords,
    });
    const parsed = validateCrossword(content, input.language);
    return { ...layoutCrossword(parsed.words, parsed.title, parsed.intro), language: input.language };
  }
  const user = `${input.language === "kz" ? "Кроссвордтың сөздері мен барлық анықтамаларын қазақша жаз. Қазақ әліпбиіндегі Ә, Ғ, Қ, Ң, Ө, Ұ, Ү, Һ, І әріптерін дұрыс сақта." : ""}\nПодбери ${input.count} ключевых слов по теме «${input.topic}» (${input.subject}, ${input.grade} класс) для кроссворда.
Слова — ОДНО существительное в именительном падеже, длина 3–12 букв, БЕЗ пробелов и дефисов, не склеивай два слова. Желательно с общими буквами для пересечений.
Для каждого — короткое определение-подсказка (clue) на ${input.language === "kz" ? "казахском" : "русском"}. В подсказке нет самого слова и однокоренных слов.${objectives.length ? `\nСлова должны отражать цели урока:\n${objectives.map((o) => `• ${o}`).join("\n")}` : ""}`;
  const parsed = await chatJson("generation", "crossword_words", crosswordSchema(), user, 0.5, (content) => validateCrossword(content, input.language));
  // Подсказка «Приведение дробей» к слову ПРИВЕДЕНИЕ ничего не загадывает.
  const fair = parsed.words.filter((word) => !clueRevealsWord(word));
  return { ...layoutCrossword(fair.length >= 3 ? fair : parsed.words, parsed.title, parsed.intro), language: input.language };
}

/**
 * Кроссворд с запасным путём.
 *
 * Пустой кроссворд учителю бесполезен, поэтому если из темы не набирается
 * трёх слов, возвращается понятная ошибка с подсказкой, а не документ с
 * одним заголовком. Всё остальное собирается и печатается.
 */
async function crosswordWithFallback(input: HandoutInput): Promise<Crossword> {
  try {
    return await aiCrossword(input);
  } catch (err) {
    const fallback = buildLocalCrossword(input);
    if (fallback.grid.length === 0) {
      throw new Error(
        input.language === "kz"
          ? `Кроссворд собрать не удалось: в теме «${input.topic}» меньше трёх слов длиной от 3 букв. Укажите слова самостоятельно.`
          : `Не удалось собрать кроссворд: в теме «${input.topic}» меньше трёх слов длиной от 3 букв. Укажите слова самостоятельно.`,
      );
    }
    log.warn("AI-кроссворд недоступен, собираем по словам темы", {
      topic: input.topic,
      reason: err instanceof Error ? err.message : String(err),
      words: fallback.placed.length,
    });
    return { ...fallback, degraded: true };
  }
}
