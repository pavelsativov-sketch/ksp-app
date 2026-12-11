/** Проверка и нормализация ответа модели: задания, карточки, кроссворд, баллы до 10. */
import { extractJson } from "@/lib/ai/extract-json";
import { log } from "@/lib/logger";
import type { CrosswordWord, Flashcard, HandoutInput, Worksheet, WorksheetTask } from "./types";

export function clueRevealsWord({ word, clue }: CrosswordWord): boolean {
  return clue.toLowerCase().includes(word.toLowerCase().slice(0, 5));
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function asStringArray(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) return null;
  return v as string[];
}

function optionalString(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v : undefined;
}

/** «Ядро — центр клетки» в правой колонке сразу выдаёт пару: ученик видит только определение. */
export function withoutTerm(definition: string, term: string): string {
  const trimmed = definition.trim();
  if (!trimmed.toLowerCase().startsWith(term.trim().toLowerCase())) return trimmed;
  const rest = trimmed.slice(term.trim().length).replace(/^\s*[—–:-]\s*/, "").trim();
  return rest ? rest[0]!.toUpperCase() + rest.slice(1) : trimmed;
}

export function validateWorksheet(input: HandoutInput, content: string): Omit<Worksheet, "kind"> {
  const raw: unknown = extractJson(content);
  if (!isRecord(raw)) throw new Error("AI: ответ не объект");
  const tasksRaw = raw.tasks;
  if (!Array.isArray(tasksRaw) || tasksRaw.length === 0 || tasksRaw.length > 10) {
    throw new Error("AI: некорректное число заданий");
  }
  const parseTask = (t: unknown, i: number): WorksheetTask => {
    if (!isRecord(t)) throw new Error(`AI: задание ${i + 1} не объект`);
    const prompt = t.prompt, criterion = t.criterion, descriptor = t.descriptor;
    if (typeof prompt !== "string" || !prompt.trim()) throw new Error(`AI: задание ${i + 1} без prompt`);
    if (typeof criterion !== "string" || !criterion.trim()) throw new Error(`AI: задание ${i + 1} без criterion`);
    if (typeof descriptor !== "string" || !descriptor.trim()) throw new Error(`AI: задание ${i + 1} без descriptor`);
    assertConcrete(prompt, i, "prompt");
    const imagePromptEn = optionalString(t.imagePromptEn) ?? undefined;
    const base = { prompt, criterion, descriptor, points: 1, stage: parseStage(t.stage), imagePromptEn };
    if (t.type === "open") {
      const expectedAnswer = optionalString(t.expectedAnswer);
      if (!expectedAnswer) throw new Error(`AI: open задание ${i + 1} без expectedAnswer`);
      return { ...base, type: "open" as const, expectedAnswer };
    }
    if (t.type === "fill") {
      if (!prompt.includes("_____")) throw new Error(`AI: fill задание ${i + 1} без _____`);
      const expectedAnswer = optionalString(t.expectedAnswer);
      if (!expectedAnswer) throw new Error(`AI: fill задание ${i + 1} без expectedAnswer`);
      assertConcrete(expectedAnswer, i, "expectedAnswer");
      return { ...base, type: "fill" as const, expectedAnswer };
    }
    if (t.type === "true_false") {
      if (t.correctIndex !== 0 && t.correctIndex !== 1) throw new Error(`AI: true_false задание ${i + 1} без correctIndex`);
      assertConcrete(prompt, i, "prompt");
      return { ...base, type: "true_false" as const, correctIndex: t.correctIndex, expectedAnswer: optionalString(t.expectedAnswer) };
    }
    if (t.type === "multiple_choice") {
      const options = asStringArray(t.options);
      const ci = t.correctIndex;
      if (!options || options.length < 2) throw new Error(`AI: multiple_choice задание ${i + 1} без вариантов`);
      if (typeof ci !== "number" || ci < 0 || ci >= options.length) throw new Error(`AI: multiple_choice задание ${i + 1} с неверным correctIndex`);
      for (const o of options) assertConcrete(o, i, "options");
      return { ...base, type: "multiple_choice" as const, options, correctIndex: ci };
    }
    if (t.type === "match") {
      const options = asStringArray(t.options);
      const pairs = asStringArray(t.pairs);
      if (!options || !pairs || options.length < 2 || options.length !== pairs.length) {
        throw new Error(`AI: match задание ${i + 1} без пар`);
      }
      for (const o of [...options, ...pairs]) assertConcrete(o, i, "match");
      const expectedAnswer =
        optionalString(t.expectedAnswer) ??
        options.map((opt, idx) => `${idx + 1}) ${opt} — ${pairs[idx]}`).join("; ");
      return { ...base, type: "match" as const, options, pairs: pairs.map((pair, idx) => withoutTerm(pair, options[idx]!)), expectedAnswer };
    }
    if (t.type === "sort") {
      const groupsRaw = asStringArray(t.groups);
      const items = asStringArray(t.items);
      if (!groupsRaw || groupsRaw.length !== 2 || !groupsRaw[0].trim() || !groupsRaw[1].trim()) {
        throw new Error(`AI: sort задание ${i + 1} без двух groups`);
      }
      if (!items || items.length < 8) throw new Error(`AI: sort задание ${i + 1}: нужно ≥ 8 терминов`);
      for (const o of [...groupsRaw, ...items]) assertConcrete(o, i, "sort");
      const expectedAnswer = optionalString(t.expectedAnswer);
      if (!expectedAnswer) throw new Error(`AI: sort задание ${i + 1} без expectedAnswer (разнос по группам)`);
      return { ...base, type: "sort" as const, groups: [groupsRaw[0], groupsRaw[1]] as [string, string], items, expectedAnswer };
    }
    if (t.type === "checklist") {
      const options = asStringArray(t.options);
      if (!options || options.length < 3) throw new Error(`AI: checklist задание ${i + 1} без пунктов`);
      let correctFlags = Array.isArray(t.correctFlags)
        ? t.correctFlags.map((f) => Boolean(f))
        : [];
      if (correctFlags.length !== options.length || !correctFlags.some(Boolean)) {
        correctFlags = options.map((_, idx) => idx % 2 === 0);
      }
      for (const o of options) assertConcrete(o, i, "checklist");
      return { ...base, type: "checklist" as const, options, correctFlags, expectedAnswer: optionalString(t.expectedAnswer) };
    }
    if (t.type === "case_study") {
      const situation = optionalString(t.situation);
      if (!situation || situation.length < 80) throw new Error(`AI: case_study задание ${i + 1} без situation (нужен кейс с данными)`);
      assertConcrete(situation, i, "situation");
      const expectedAnswer = optionalString(t.expectedAnswer);
      if (!expectedAnswer) throw new Error(`AI: case_study задание ${i + 1} без expectedAnswer`);
      return { ...base, type: "case_study" as const, situation, expectedAnswer };
    }
    return validateRichTaskType(base, t, i);
  };
  // Неполное задание не повод выбрасывать весь лист: недостающие добирает topUpWorksheetTasks.
  // Иначе одна пропущенная подсказка уводила к следующему провайдеру, а затем к шаблону.
  const tasks = tasksRaw.flatMap((t, i) => {
    try {
      return [parseTask(isRecord(t) && Array.isArray(t.expectedAnswer) ? { ...t, expectedAnswer: t.expectedAnswer.join("; ") } : t, i)];
    } catch (err) {
      log.warn("Задание листа отброшено", { topic: input.topic, reason: err instanceof Error ? err.message : String(err) });
      return [];
    }
  });
  if (tasks.length === 0) throw new Error("AI: ни одно задание не прошло проверку");
  const metaLine = raw.metaLine;
  const title = typeof raw.title === "string" && raw.title.trim() ? raw.title : input.topic;
  const intro = typeof raw.intro === "string" ? raw.intro : "";
  assertKazakhContent(raw, input.language, "жұмыс парағы");
  return {
    title, intro,
    metaLine: typeof metaLine === "string" && metaLine.trim() ? metaLine : input.language === "kz"
      ? `Оқушының аты-жөні: ____ Сынып: ${input.grade} Күні: ____`
      : `ФИО ученика: ____ Класс: ${input.grade} Дата: ____`,
    tasks: normalizeWorksheetTasks(tasks),
  };
}

/** Запрет абстрактных заглушек: лист должен работать с фактами темы. */
const FORBIDDEN_FRAGMENTS = [
  "понятие 1", "понятие 2", "понятие 3",
  "описание a", "описание b", "описание c",
  "описание а", "описание б", "описание в",
  "относится к предмету", "ключевое понятие нашей темы",
  "название следующей четверти", "вид домашнего задания",
];

function assertConcrete(text: string, index: number, field: string): void {
  const low = text.toLowerCase();
  for (const frag of FORBIDDEN_FRAGMENTS) {
    if (low.includes(frag)) {
      throw new Error(`AI: задание ${index + 1} (${field}): абстрактная заглушка «${frag}» — нужны факты темы`);
    }
  }
}

/** Эталонные типы заданий: «вставь слова», таблица-исправление, сценарий, кнопки, рефлексия. */
function validateRichTaskType(
  base: { prompt: string; criterion: string; descriptor: string; points: number },
  t: Record<string, unknown>,
  i: number,
): WorksheetTask {
  if (t.type === "fill_bank") {
    const wordBank = (asStringArray(t.wordBank) ?? []).map((word) => word.trim()).filter(Boolean);
    if (wordBank.length < 3) throw new Error(`AI: fill_bank задание ${i + 1} без банка слов`);
    for (const w of wordBank) assertConcrete(w, i, "wordBank");
    const expectedAnswer = optionalString(t.expectedAnswer);
    if (!expectedAnswer) throw new Error(`AI: fill_bank задание ${i + 1} без expectedAnswer`);
    return { ...base, type: "fill_bank" as const, wordBank, expectedAnswer };
  }
  if (t.type === "compare") {
    const compareColumns = asStringArray(t.compareColumns);
    const compareRows = asStringArray(t.compareRows);
    const expectedAnswer = optionalString(t.expectedAnswer);
    if (!compareColumns || compareColumns.length < 3 || !compareRows || compareRows.length < 2) throw new Error(`AI: compare задание ${i + 1} без таблицы`);
    if (!expectedAnswer) throw new Error(`AI: compare задание ${i + 1} без expectedAnswer`);
    return { ...base, type: "compare" as const, compareColumns, compareRows, expectedAnswer };
  }
  if (t.type === "table_fix") {
    const headers = (asStringArray(t.tableHeaders) ?? []).map((header) => header.trim()).filter(Boolean);
    const first = headers[0], second = headers[1];
    const expectedAnswer = optionalString(t.expectedAnswer);
    if (!expectedAnswer) throw new Error(`AI: table_fix задание ${i + 1} без expectedAnswer`);
    return {
      ...base,
      type: "table_fix" as const,
      tableHeaders: first && second ? ([first, second] as [string, string]) : undefined,
      tableRows: typeof t.tableRows === "number" ? t.tableRows : undefined,
      expectedAnswer,
    };
  }
  if (t.type === "scenario_fix") {
    const situation = optionalString(t.situation);
    if (!situation) throw new Error(`AI: scenario_fix задание ${i + 1} без situation`);
    assertConcrete(situation, i, "situation");
    const expectedAnswer = optionalString(t.expectedAnswer);
    if (!expectedAnswer) throw new Error(`AI: scenario_fix задание ${i + 1} без expectedAnswer`);
    return {
      ...base,
      type: "scenario_fix" as const,
      situation,
      errorsCount: typeof t.errorsCount === "number" ? t.errorsCount : undefined,
      expectedAnswer,
    };
  }
  if (t.type === "choice_buttons") {
    const choices = (asStringArray(t.choices) ?? []).map((choice) => choice.trim()).filter(Boolean);
    if (choices.length < 2) throw new Error(`AI: choice_buttons задание ${i + 1} без вариантов`);
    for (const c of choices) assertConcrete(c, i, "choices");
    return {
      ...base,
      type: "choice_buttons" as const,
      choices,
      correctChoice: typeof t.correctChoice === "number" ? t.correctChoice : undefined,
      expectedAnswer: optionalString(t.expectedAnswer),
    };
  }
  if (t.type === "reflection") {
    const reflectionOptions = (asStringArray(t.reflectionOptions) ?? []).map((option) => option.trim()).filter(Boolean);
    if (reflectionOptions.length !== 3) throw new Error(`AI: reflection задание ${i + 1} должно содержать ровно три варианта`);
    return { ...base, type: "reflection" as const, reflectionOptions };
  }
  if (t.type === "interactive") {
    // Ссылку модель могла выдумать, поэтому она не берётся: её добавит учитель.
    const expectedAnswer = optionalString(t.expectedAnswer) ?? base.descriptor;
    return { ...base, type: "interactive" as const, link: undefined, expectedAnswer };
  }
  if (t.type === "creative") {
    const expectedAnswer = optionalString(t.expectedAnswer) ?? base.descriptor;
    assertConcrete(base.prompt, i, "prompt");
    return { ...base, type: "creative" as const, expectedAnswer };
  }
  if (t.type === "word_search") {
    const searchWords = (asStringArray(t.searchWords) ?? []).map((w) => w.trim()).filter(Boolean);
    if (searchWords.length < 3) throw new Error(`AI: word_search задание ${i + 1}: нужно ≥ 3 слов`);
    for (const w of searchWords) assertConcrete(w, i, "searchWords");
    const expectedAnswer = optionalString(t.expectedAnswer);
    if (!expectedAnswer) throw new Error(`AI: word_search задание ${i + 1} без expectedAnswer`);
    return { ...base, type: "word_search" as const, searchWords, expectedAnswer };
  }
  if (t.type === "ordering") {
    const orderItems = (asStringArray(t.orderItems) ?? []).map((w) => w.trim()).filter(Boolean);
    if (orderItems.length < 3) throw new Error(`AI: ordering задание ${i + 1}: нужно ≥ 3 элементов`);
    for (const w of orderItems) assertConcrete(w, i, "orderItems");
    const expectedAnswer = optionalString(t.expectedAnswer);
    if (!expectedAnswer) throw new Error(`AI: ordering задание ${i + 1} без expectedAnswer`);
    return { ...base, type: "ordering" as const, orderItems, expectedAnswer };
  }
  if (t.type === "odd_one_out") {
    const oddItems = (asStringArray(t.oddItems) ?? []).map((w) => w.trim()).filter(Boolean);
    if (oddItems.length < 3) throw new Error(`AI: odd_one_out задание ${i + 1}: нужно ≥ 3 элементов`);
    for (const w of oddItems) assertConcrete(w, i, "oddItems");
    const oddIndex = t.oddIndex;
    if (typeof oddIndex !== "number" || oddIndex < 0 || oddIndex >= oddItems.length) {
      throw new Error(`AI: odd_one_out задание ${i + 1}: неверный oddIndex`);
    }
    const oddReason = optionalString(t.oddReason);
    if (!oddReason) throw new Error(`AI: odd_one_out задание ${i + 1} без oddReason`);
    return { ...base, type: "odd_one_out" as const, oddItems, oddIndex, oddReason, expectedAnswer: optionalString(t.expectedAnswer) };
  }
  if (t.type === "categorize") {
    const categories = (asStringArray(t.categories) ?? []).map((c) => c.trim()).filter(Boolean);
    if (categories.length < 2) throw new Error(`AI: categorize задание ${i + 1}: нужно ≥ 2 категорий`);
    const categoryItems = (asStringArray(t.categoryItems) ?? []).map((w) => w.trim()).filter(Boolean);
    if (categoryItems.length < 4) throw new Error(`AI: categorize задание ${i + 1}: нужно ≥ 4 элементов`);
    for (const w of [...categories, ...categoryItems]) assertConcrete(w, i, "categorize");
    const expectedAnswer = optionalString(t.expectedAnswer);
    if (!expectedAnswer) throw new Error(`AI: categorize задание ${i + 1} без expectedAnswer`);
    return { ...base, type: "categorize" as const, categories, categoryItems, expectedAnswer };
  }
  throw new Error(`AI: задание ${i + 1} неизвестного типа (${String(t.type)})`);
}

/** Этап урока для группировки заданий: начало / середина / конец. */
function parseStage(v: unknown): "start" | "middle" | "end" | undefined {
  return v === "start" || v === "middle" || v === "end" ? v : undefined;
}

export function validateFlashcards(content: string, language: "ru" | "kz" = "ru"): { title: string; intro: string; cards: Flashcard[] } {
  const raw: unknown = extractJson(content);
  if (!isRecord(raw) || !Array.isArray(raw.cards) || raw.cards.length === 0) {
    throw new Error("AI: некорректный набор карточек");
  }
  const cards = raw.cards.map((c, i) => {
    if (!isRecord(c) || typeof c.front !== "string" || !c.front.trim() || typeof c.back !== "string" || !c.back.trim() || typeof c.example !== "string" || !c.example.trim() || typeof c.checkQuestion !== "string" || !c.checkQuestion.trim()) {
      throw new Error(`AI: карточка ${i + 1} должна содержать front, back, example и checkQuestion`);
    }
    const front = c.front.trim();
    const back = c.back.trim();
    const example = c.example.trim();
    const checkQuestion = c.checkQuestion.trim();
    if (front.length > 80 || back.length > 360 || example.length > 280 || checkQuestion.length > 180) {
      throw new Error(`AI: карточка ${i + 1} слишком длинная для печатного формата`);
    }
    assertConcrete(`${front} ${back} ${example} ${checkQuestion}`, i, "flashcard");
    return { front, back, example, checkQuestion };
  });
  if (typeof raw.title !== "string" || !raw.title.trim()) throw new Error("AI: нет title");
  assertKazakhContent(raw, language, "карточкалар");
  return { title: raw.title, intro: typeof raw.intro === "string" ? raw.intro : "", cards };
}

export function validateCrossword(content: string, language: "ru" | "kz" = "ru"): { title: string; intro: string; words: CrosswordWord[] } {
  const raw: unknown = extractJson(content);
  if (!isRecord(raw) || !Array.isArray(raw.words)) throw new Error("AI: некорректные слова кроссворда");
  const words: CrosswordWord[] = [];
  for (const w of raw.words) {
    if (!isRecord(w) || typeof w.word !== "string" || typeof w.clue !== "string") continue;
    // Қазақ әріптері кроссвордта сақталуы тиіс: Ә, Ғ, Қ, Ң, Ө, Ұ, Ү, Һ, І.
    const word = w.word.trim().toUpperCase().replace(/[^А-ЯЁӘҒҚҢӨҰҮҺІA-Z]/g, "");
    if (word.length >= 3 && word.length <= 12) words.push({ word, clue: w.clue.trim() });
  }
  if (words.length < 3) throw new Error("AI: слишком мало подходящих слов");
  if (typeof raw.title !== "string" || !raw.title.trim()) throw new Error("AI: нет title");
  assertKazakhContent(raw, language, "сөзжұмбақ");
  return { title: raw.title, intro: typeof raw.intro === "string" ? raw.intro : "", words };
}

/** Отсекает ответы, где казахский режим содержит заметные русские фрагменты. */
function assertKazakhContent(value: unknown, language: "ru" | "kz", item: string): void {
  if (language !== "kz") return;
  const parts: string[] = [];
  const visit = (node: unknown, key = "") => {
    if (typeof node === "string") {
      if (key !== "imagePromptEn") parts.push(node);
    } else if (Array.isArray(node)) {
      node.forEach((entry) => visit(entry, key));
    } else if (isRecord(node)) {
      Object.entries(node).forEach(([childKey, child]) => visit(child, childKey));
    }
  };
  visit(value);
  const text = parts.join(" ").toLocaleLowerCase("ru-RU");
  const russianOnlyWords = /(?<![\p{L}\p{N}_])(?:задание|задания|учащиеся|ученик|ученика|выполни|соедини|найди|отметь|распредели|объясни|перечисли|укажите|выберите|ответы|критерий|дескриптор|обучения|решение|исправление|таблица|запиши|подчеркни|определение|покажи|правильный|неправильный|группа|ошибка|класс|дата|фио)(?![\p{L}\p{N}_])/gu;
  const matches = text.match(russianOnlyWords) ?? [];
  if (matches.length >= 3) {
    throw new Error(`AI: ${item} contains Russian text in Kazakh mode; regenerate in Kazakh`);
  }
}

/**
 * Нормализация заданий после AI: обрезка строк, чистка массивов,
 * защита от пустых промптов. Вызывается и для AI-ответа, и для заглушки.
 */
const stripMarkdown = (text: string) => text.replace(/\*\*/g, "");

export function normalizeWorksheetTasks(tasks: WorksheetTask[]): WorksheetTask[] {
  return tasks
    .map((task) => {
      const normalized: WorksheetTask = {
        ...task,
        prompt: stripMarkdown(task.prompt).trim(),
        expectedAnswer: task.expectedAnswer === undefined ? undefined : stripMarkdown(task.expectedAnswer),
        criterion: task.criterion.trim(),
        descriptor: task.descriptor.trim(),
        points: Number.isFinite(task.points) ? Math.max(0, Math.round(task.points)) : 0,
      };
      if (normalized.options) normalized.options = normalized.options.map((o) => o.trim()).filter(Boolean);
      if (normalized.pairs) normalized.pairs = normalized.pairs.map((p) => p.trim()).filter(Boolean);
      if (normalized.wordBank) normalized.wordBank = normalized.wordBank.map((w) => w.trim()).filter(Boolean);
      if (normalized.choices) normalized.choices = normalized.choices.map((c) => c.trim()).filter(Boolean);
      if (normalized.items) normalized.items = normalized.items.map((w) => w.trim()).filter(Boolean);
      if (normalized.groups) normalized.groups = normalized.groups.map((g) => g.trim()).filter(Boolean) as [string, string];
      if (normalized.reflectionOptions) {
        normalized.reflectionOptions = normalized.reflectionOptions.map((o) => o.trim()).filter(Boolean);
      }
      if (normalized.searchWords) normalized.searchWords = normalized.searchWords.map((w) => w.trim()).filter(Boolean);
      if (normalized.orderItems) normalized.orderItems = normalized.orderItems.map((w) => w.trim()).filter(Boolean);
      if (normalized.oddItems) normalized.oddItems = normalized.oddItems.map((w) => w.trim()).filter(Boolean);
      if (normalized.categories) normalized.categories = normalized.categories.map((c) => c.trim()).filter(Boolean);
      if (normalized.categoryItems) normalized.categoryItems = normalized.categoryItems.map((w) => w.trim()).filter(Boolean);
      return normalized;
    })
    .filter((task) => task.prompt.length > 0);
}

/**
 * Сколько «труда» стоит задание — определяет его долю в 10 баллах.
 *
 * Модель ставит баллы произвольно: в реальном прогоне «Придумай пример»
 * получало 7 баллов, а распределение 18 терминов по двум колонкам — 1.
 * Поэтому вес считаем сами, а мнение модели используем лишь как слабый
 * сигнал (треть веса), чтобы не потерять методический замысел.
 */
function taskWeight(task: WorksheetTask): number {
  const base: Record<string, number> = {
    sort: 5,               // длинный банк терминов, самое трудоёмкое
    case_study: 5,
    table_fix: 4,
    compare: 4,
    scenario_fix: 4,
    fill_bank: 4,
    categorize: 3,
    match: 3,
    checklist: 3,
    open: 3,
    word_search: 2,
    ordering: 2,
    odd_one_out: 2,
    multiple_choice: 2,
    choice_buttons: 2,
    true_false: 1,
    fill: 1,
    interactive: 1,        // «отсканируй QR и запиши результат» — на минуту
    creative: 1,           // финальное задание-замысел
  };
  let weight = base[task.type] ?? 2;
  // Объём задания тоже важен: 18 терминов тяжелее 4.
  const volume = task.items?.length ?? task.categoryItems?.length ?? task.options?.length ?? 0;
  if (volume > 8) weight += 1;
  // Мнение модели — только треть веса, иначе перекос возвращается.
  return weight * 2 + Math.min(3, Math.max(0, task.points));
}

/**
 * Жёсткий бюджет урока: сумма баллов оцениваемых заданий всегда ровно 10,
 * независимо от того, что вернул AI. Рефлексия всегда 0 баллов.
 *
 * Распределение — методом наибольших остатков по весам, с минимумом 1 балл
 * на задание, поэтому лёгкое «creative» больше не съедает половину листа.
 */
export function enforceTenPoints(tasks: WorksheetTask[]): WorksheetTask[] {
  // Рефлексия не оценивается — даже если модель поставила ей баллы.
  tasks.forEach((task) => {
    if (task.type === "reflection") task.points = 0;
  });
  const scored = tasks.filter((t) => t.type !== "reflection");
  if (scored.length === 0) return tasks;
  if (scored.length > 10) {
    // Больше 10 заданий физически не влезают в бюджет 10 баллов.
    scored.forEach((t, i) => { t.points = i < 10 ? 1 : 0; });
    return tasks;
  }

  const min = 1;
  const rest = 10 - scored.length * min; // баллы сверх минимума
  const weights = scored.map(taskWeight);
  const totalWeight = weights.reduce((s, w) => s + w, 0);

  // Сначала дробная часть, затем добор остатка по максимальному остатку.
  const shares = weights.map((w) => (rest * w) / totalWeight);
  const floors = shares.map((s) => Math.floor(s));
  let assigned = floors.reduce((s, v) => s + v, 0);
  const order = shares
    .map((share, i) => ({ i, frac: share - Math.floor(share) }))
    .sort((a, b) => b.frac - a.frac);
  for (let k = 0; assigned < rest && k < order.length; k += 1) {
    floors[order[k].i] += 1;
    assigned += 1;
  }
  scored.forEach((task, i) => { task.points = min + floors[i]; });
  return tasks;
}
