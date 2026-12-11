/**
 * Базовые команды без модели. Сменить язык или открыть раздел BilimClass — это
 * известная последовательность кликов: через модель она занимала минуты из-за
 * лимитов бесплатных провайдеров, готовым рецептом — секунды.
 */
import {
  academicStartYear,
  journalToTemplateRows,
  previewTable,
  type DashboardLesson,
  type JournalExtract,
  type KtpTopic,
} from "./bilimclass-extract";
import { SCREEN_HEIGHT, SCREEN_WIDTH, normalize } from "./computer/screen";
import { MAX_ROWS_PER_CALL } from "./tools/performance";

const CABINET = "https://www.bilimclass.kz/2026";

export type RecipeStep =
  | { navigate: string }
  /** Нажать первую подпись из списка, которая есть на экране. */
  | { clickAny: string[]; optional?: boolean };

export interface Recipe {
  summary: string;
  steps: RecipeStep[];
  /** Рецепт с чтением страницы и подтверждением: возвращает итог или null (дальше — обычный агент). */
  flow?: (env: RecipeEnv) => Promise<string | null>;
}

type ToolResult = { success?: boolean; authBarrier?: { kind?: string | null } | null; [key: string]: unknown };

export interface RecipeEnv {
  call: (name: string, args: Record<string, unknown>, optional: boolean) => Promise<ToolResult>;
  /** Одно подтверждение учителя (окно разрешения в панели). */
  confirm: (description: string) => Promise<boolean>;
  /** Разрешить заранее названные нажатия/ввод без повторного вопроса. */
  grant: (grant: { typed?: string[]; clicks?: string[] }) => void;
  /** Сегодня (для «этой недели» и «прошедших уроков»). */
  today?: Date;
}

const LANGUAGES: Array<{ label: string; pattern: RegExp }> = [
  { label: "Русский", pattern: /русск|орыс|russian/i },
  { label: "Қазақша", pattern: /казах|қазақ|kazakh/i },
  { label: "English", pattern: /англ|ағылшын|english/i },
];

const SECTIONS: Array<{ name: string; path: string; pattern: RegExp }> = [
  { name: "Журнал", path: "/control/journal/groups", pattern: /журнал/i },
  { name: "Дэшборд", path: "/frontoffice/dashboard", pattern: /д[эа]шборд|dashboard/i },
  { name: "Моё расписание", path: "/schedule", pattern: /расписани/i },
  { name: "Чат с учеником", path: "/control/chat", pattern: /(?<![а-яё])чат/i },
  { name: "Мои СОР/СОЧ", path: "/content/lessons", pattern: /(?<![а-яё])со[рч](?![а-яё])/i },
  { name: "Мои уроки", path: "/content/lectures", pattern: /мои уроки/i },
];

/** Закрывает приветственный тур, если он перекрыл страницу. */
const TOUR_LABELS = ["Өткізіп жіберу", "Пропустить", "Skip"];
const SKIP_TOUR: RecipeStep = { clickAny: TOUR_LABELS, optional: true };
/** Поручение из одного действия: «и потом…», «затем…» рецепт не покрывает. */
const MULTI_STEP = /,|(?<![а-яё])и(?![а-яё])|затем|потом|после/i;

export function matchRecipe(prompt: string): Recipe | null {
  const text = prompt.trim();
  if (text.length > 120 || !/bilim|билим/i.test(text)) return null;

  const flow = matchFlow(text);
  if (flow) return flow;

  // Глагол обязателен: «переведи план на казахский язык» — не про язык интерфейса.
  if (/язык|тіл|language/i.test(text) && /переключ|смени|поменя|измени|постав|установ|сдела|ауыстыр|switch|change/i.test(text)) {
    const target = LANGUAGES.find((language) => language.pattern.test(text));
    if (!target) return null;
    // Подпись текущего языка открывает список; какая она сейчас — заранее неизвестно.
    const openers = [...LANGUAGES.map((language) => language.label).filter((label) => label !== target.label), target.label];
    return {
      summary: `Язык интерфейса BilimClass переключён на «${target.label}».`,
      steps: [{ navigate: `${CABINET}/schedule` }, SKIP_TOUR, { clickAny: openers }, { clickAny: [target.label] }],
    };
  }

  // Казахский порядок слов: «BilimClass журналын аш».
  if (/журнал/i.test(text) && /(?<![а-яёәіңғүұқөһ])аш(?:у|ыңыз)?(?![а-яёәіңғүұқөһ])/i.test(text) && !MULTI_STEP.test(text)) {
    return { summary: "Открыл раздел «Журнал» в BilimClass.", steps: [{ navigate: `${CABINET}/control/journal/groups` }, SKIP_TOUR] };
  }

  const opening = text.replace(/^.*?(открой|открыть|перейди|зайди|покажи)/i, "$1");
  if (!/^(открой|открыть|перейди|зайди|покажи)/i.test(opening)) return null;
  const rest = opening.replace(/bilimclass|билим\s?класс?е?/gi, "");
  if (MULTI_STEP.test(rest)) return null;
  const section = SECTIONS.find((candidate) => candidate.pattern.test(rest));
  if (!section) return null;
  return {
    summary: `Открыл раздел «${section.name}» в BilimClass.`,
    steps: [{ navigate: `${CABINET}${section.path}` }, SKIP_TOUR],
  };
}

type ToolCall = RecipeEnv["call"];

/** Страница-приложение дорисовывает шапку после загрузки: даём ей несколько попыток. */
const CLICK_ATTEMPTS = 3;

/** Выполняет рецепт; false — шаг не удался, задачу должен продолжить обычный агент. */
export async function runRecipe(recipe: Recipe, call: ToolCall): Promise<boolean> {
  for (const step of recipe.steps) {
    if ("navigate" in step) {
      const result = await call("browserNavigate", { url: step.navigate }, false);
      // Сессия BilimClass истекла: вход и подсказки учителю умеет только обычный агент.
      if (!result.success || result.authBarrier?.kind) return false;
      continue;
    }
    let clicked = false;
    for (let attempt = 0; attempt < (step.optional ? 1 : CLICK_ATTEMPTS) && !clicked; attempt++) {
      if (attempt > 0) await call("browserWait", { seconds: 1 }, true);
      clicked = Boolean((await call("browserClickText", { texts: step.clickAny }, true)).success);
    }
    if (!clicked && !step.optional) return false;
  }
  return true;
}

// ── Рецепты с чтением страницы ─────────────────────────────────────────────

const DASHBOARD = `${CABINET}/frontoffice/dashboard`;
const CONDUCT_LABELS = ["Провести урок", "Сабақты өткізу"];
const LETTERS = "а-яёәіңғүұқөһ";

function matchFlow(text: string): Recipe | null {
  if (/(оценк|баға|бағалар)/i.test(text) && /(аналитик|талдау)/i.test(text)) {
    return { summary: "", steps: [], flow: collectGradesFlow };
  }
  if (/(непровед|не\s+провед|өткізілмеген)/i.test(text)) {
    return { summary: "", steps: [], flow: (env) => unconductedFlow(env) };
  }
  // С датой или классом в поручении урок выбирает обычный агент.
  const marks = new RegExp(`(отметь|отметить|поставь|проведи|белгіле)(?![${LETTERS}])`, "i").test(text);
  if (marks && /(урок|сабақ)/i.test(text) && /(провед|өткізілді)/i.test(text) && !/\d/.test(text)) {
    return { summary: "", steps: [], flow: markConductedFlow };
  }
  return null;
}

/** Дата урока ДД.ММ уже наступила (сегодня или раньше). */
function isDue(lesson: DashboardLesson, startYear: number, today: Date): boolean {
  if (!lesson.date) return false;
  const [day, month] = lesson.date.split(".").map(Number);
  const year = month! >= 8 ? startYear : startYear + 1;
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  return new Date(year, month! - 1, day!).getTime() <= end;
}

const describeLesson = (lesson: DashboardLesson) =>
  [lesson.subject, lesson.group, lesson.date].filter(Boolean).join(", ");

async function readDashboard(env: RecipeEnv): Promise<{ due: DashboardLesson[]; later: number } | null> {
  const opened = await env.call("browserNavigate", { url: DASHBOARD }, false);
  if (!opened.success || opened.authBarrier?.kind) return null;
  await env.call("browserClickText", { texts: TOUR_LABELS }, true);
  const extracted = await env.call("browserExtract", { kind: "dashboard" }, false);
  if (!extracted.success || !Array.isArray(extracted.data)) return null;
  const lessons = (extracted.data as DashboardLesson[]).filter((lesson) => !lesson.conducted);
  const startYear = academicStartYear(String(extracted.url ?? DASHBOARD));
  const today = env.today ?? new Date();
  const due = lessons.filter((lesson) => isDue(lesson, startYear, today));
  return { due, later: lessons.length - due.length };
}

async function unconductedFlow(env: RecipeEnv): Promise<string | null> {
  const board = await readDashboard(env);
  if (!board) return null;
  const later = board.later ? ` Впереди на неделе ещё ${board.later} урок(ов) — их отмечают в день урока.` : "";
  if (!board.due.length) return `На этой неделе непроведённых уроков нет.${later}`;
  const list = board.due.map((lesson, i) => `${i + 1}. ${describeLesson(lesson)}${lesson.topic ? ` — «${lesson.topic}»` : ""}`).join("\n");
  return `Непроведённые уроки на этой неделе (${board.due.length}):\n${list}${later}\nЧтобы отметить урок, нажмите «Отметить урок проведённым» или напишите, какой именно.`;
}

async function markConductedFlow(env: RecipeEnv): Promise<string | null> {
  const board = await readDashboard(env);
  if (!board) return null;
  if (!board.due.length) return "На этой неделе нет непроведённых уроков: отмечать нечего.";
  if (board.due.length > 1) {
    const list = board.due.map((lesson, i) => `${i + 1}. ${describeLesson(lesson)}`).join("\n");
    return `Непроведённых уроков несколько (${board.due.length}), какой отметить — решаете вы:\n${list}\nНапишите, например: «Отметь урок проведённым в BilimClass: ${describeLesson(board.due[0]!)}».`;
  }
  const lesson = board.due[0]!;
  const allowed = await env.confirm(`Отметить урок проведённым в BilimClass: ${describeLesson(lesson)}${lesson.topic ? `, тема «${lesson.topic}»` : ""}`);
  if (!allowed) return "Отметка урока отменена: вы не подтвердили действие.";
  env.grant({ clicks: CONDUCT_LABELS });

  const opened = lesson.lessonHref
    ? await env.call("browserNavigate", { url: lesson.lessonHref }, false)
    : lesson.lessonPoint
      ? await env.call("browserClick", { x: normalize(lesson.lessonPoint.x, SCREEN_WIDTH), y: normalize(lesson.lessonPoint.y, SCREEN_HEIGHT), intent: "Журнал урока" }, false)
      : { success: false };
  if (!opened.success) return null;
  for (let attempt = 0; attempt < CLICK_ATTEMPTS; attempt++) {
    if (attempt > 0) await env.call("browserWait", { seconds: 1 }, true);
    const clicked = await env.call("browserClickText", { texts: CONDUCT_LABELS }, false);
    if (clicked.success) return `Нажал «Провести урок»: ${describeLesson(lesson)}. Проверьте статус на дэшборде BilimClass.`;
  }
  return `Кнопка «Провести урок» не нашлась на странице урока (${describeLesson(lesson)}): возможно, урок уже проведён. Проверьте во вкладке «Браузер».`;
}

const KTP_FROM_JOURNAL = /\/(20\d{2})\/control\/journal\/groups\/\d+\/(\d+)/;

async function collectGradesFlow(env: RecipeEnv): Promise<string | null> {
  const extracted = await env.call("browserExtract", { kind: "journal" }, false);
  const url = String(extracted.url ?? "");
  const journal = extracted.data as JournalExtract | undefined;
  if (!extracted.success || !KTP_FROM_JOURNAL.test(url) || !journal) {
    await env.call("browserNavigate", { url: `${CABINET}/control/journal/groups` }, false);
    return "Откройте во вкладке «Браузер» журнал нужного класса и предмета, затем нажмите «Забрать оценки и темы в аналитику» ещё раз.";
  }
  if (!journal.cells.length) return "В открытом журнале нет оценок и отметок посещаемости: сохранять нечего.";
  if (!journal.className || !journal.subject) {
    return "Не удалось определить класс и предмет на странице журнала. Напишите агенту, например: «Перенеси оценки из журнала BilimClass 7А по математике в аналитику».";
  }

  const [, year, ktpId] = KTP_FROM_JOURNAL.exec(url)!;
  let topics: KtpTopic[] = [];
  const ktp = await env.call("browserNavigate", { url: journal.ktpHref ?? `https://www.bilimclass.kz/${year}/backoffice/ktp/${ktpId}/all` }, true);
  if (ktp.success) {
    const read = await env.call("browserExtract", { kind: "ktp" }, true);
    if (read.success && Array.isArray(read.data)) topics = read.data as KtpTopic[];
  }

  const rows = journalToTemplateRows(journal, topics, academicStartYear(url));
  const preview = previewTable(rows.map((row) => ({ studentName: row.studentName, date: row.date, value: String(row.score ? `${row.score}${row.maxScore ? `/${row.maxScore}` : ""}` : row.attendance ?? "") })), 12);
  const allowed = await env.confirm(
    `Сохранить в аналитику Mekty: ${journal.className}, ${journal.subject} — ${rows.length} записей, ${journal.students} учеников, тем из КТП: ${topics.length}.\n${preview}`,
  );
  if (!allowed) return "Перенос оценок отменён: вы не подтвердили сохранение.";

  let saved = 0;
  for (let i = 0; i < rows.length; i += MAX_ROWS_PER_CALL) {
    const result = await env.call("savePerformanceRows", { className: journal.className, subject: journal.subject, rows: rows.slice(i, i + MAX_ROWS_PER_CALL) }, false);
    if (!result.success) return saved ? `Сохранено ${saved} из ${rows.length} записей, дальше ошибка: ${String(result.error ?? "")}` : null;
    saved += Number(result.accepted ?? 0);
  }
  return `Сохранено в аналитику: ${saved} записей (${journal.className}, ${journal.subject}). Откройте /analytics.`;
}
