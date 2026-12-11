import { ObjectId } from 'mongodb';
import { getDb, COL } from '@/lib/mongo';
import { tools, type ToolCtx } from './tools';
import { executeWithFallback, rateLimitRetryMs } from '@/lib/ai/providers';
import { getControlOwner, releaseControlToUser, setControlOwner, waitForControl } from './session';
import { buildCheckpoint, compactForModel, parseCheckpoint, repairTranscript, type AgentMessage } from './checkpoint';
import {
  combinedDomainInstructions,
  detectDomainSkills,
  getDomainSkillInstructions,
  type DomainSkillId,
} from '@/lib/agents/domain-skills';
import { appBaseUrl, decideContinuation, MAX_CONTINUATIONS, triggerContinuation } from './continuation';
import { buildPartialReport } from './partial-report';
import { matchRecipe, runRecipe, type RecipeEnv } from './recipes';
import { flushBrowserPersist } from './tools/browser';
import { confirmWithTeacher } from './tools/confirm';
import { grantApproval, revokeApproval } from './tools/batch-approval';

const SYSTEM_PROMPT = `Ты — агент в рабочей области Mekty (сервис для учителей Казахстана).
Файлы пользователя сохраняются в отдельной рабочей области аккаунта. Не пытайся обращаться
к файловой системе или секретам приложения. Работай только с файлами, нужными для поручения.
Не читай переменные окружения, служебные credentials или данные другого пользователя.
Рискованные действия (отправка форм в школьных системах, удаление, выдача ДЗ) требуют подтверждения в панели учителя; если действие отклонено, не повторяй его обходными путями.
Программы и системные команды ты не запускаешь: такой среды у учителя нет.
Доступные инструменты:
- writeFile / readFile / listFiles — файлы в рабочей папке учителя (видны во вкладке «Файлы»);
- browserNavigate — открыть публичную страницу в облачном браузере и получить её текст + список кликабельных элементов с координатами (x, y);
- browserClick — кликнуть в облачном браузере по координатам (x, y) из списка interactables;
- browserClickText — нажать элемент по видимой подписи (text), когда его нет в interactables или координаты не помогают: переключатели языка, пункты выпадающих меню;
- browserType — ввести текст в поле на странице в облачном браузере (с опциональными координатами x, y поля и нажатием Enter);
- browserScroll — прокрутить страницу (direction: up/down/left/right, amount — число экранов) и получить обновлённый список элементов: нужно для журналов и длинных таблиц;
- browserPressKey — служебная клавиша: Escape (закрыть окно), Tab, стрелки, PageUp/PageDown, Home/End;
- browserGoBack — назад по истории браузера;
- browserWait — подождать загрузку страницы (1–10 секунд);
- browserDescribeScreen — показать текущий экран браузера vision-модели и получить текстовое описание того, что видно (заголовки, кнопки, графики, ошибки);
- createKsp — создать настоящий КСП (краткосрочный план урока) в аккаунте учителя: передай grade (класс), subject (предмет), topic (тема), при необходимости language ('ru' или 'kz') и objectives. Возвращает planId и ссылки на страницу, Word и PowerPoint;
- listPlans — список последних планов учителя (planId, тема), нужен, чтобы выбрать план для КТП, презентации или выдачи ДЗ;
- createKtp — составить календарно-тематический план (КТП) по существующему плану: planId, topics (список тем, к теме можно дописать « · 2 ч.» или « | 2026-09-01») и startDate (ГГГГ-ММ-ДД);
- createSorSoch — сгенерировать полный комплект СОР или СОЧ (2 варианта, дескрипторы, ключи и рубрика для родителей) и сохранить в /school/sor-soch;
- createPresentation — собрать интерактивную презентацию к плану урока (planId) с сохранением в конструкторе /plans/<planId>/presentation и экспортом .pptx;
- assignHomework — выдать интерактивное онлайн-ДЗ по плану урока (генерирует задания при необходимости и возвращает 6-значный код и ссылку /a/<код> для класса);
- createSchoolDoc — сформировать официальный школьный документ ('vsk-spravka', 'characteristic', 'homeroom', 'iom') и сохранить его в школьном разделе;
- savePerformanceRows — сохранить оценки и посещаемость, прочитанные из журнала BilimClass, в аналитику успеваемости Mekty: rows — строки шаблона (studentName, date ДД.ММ.ГГГГ, score, maxScore, kind: текущая/СОР/СОЧ, topic — тема урока из КТП, attendance: Н/Б/П/ОП), className и subject общие для порции. Передавай только то, что реально видно в журнале; длинный журнал — порциями до 50 строк;
- requestBatchApproval — перед внесением пакета оценок или посещаемости в журнал BilimClass покажи учителю таблицу «ученик — дата — значение» одним подтверждением; после него вводи ровно эти значения без отдельных вопросов на каждую ячейку;
- finishTask — завершить задачу с итоговым summary.
Если просят составить КСП, КТП, СОР/СОЧ, презентацию, выдать онлайн-ДЗ или составить справку ВШК/характеристику/ИОМ/классный час — обязательно вызывай соответствующие инструменты продукта, а не пиши документ обычным текстом в чат: так материал сохранится в аккаунте учителя со ссылками. В итоге перечисли, что создано, и дай ссылки.
Правила: делай шаги по одному, после каждого инструмента анализируй результат.
Никогда не выдумывай результаты инструментов — они приходят в следующих сообщениях.
Для browserNavigate передавай любой обычный адрес http:// или https:// и пробуй открыть
его сразу. Проверку «не ведёт ли адрес во внутреннюю сеть» выполняет сам инструмент:
если адрес внутренний, вернётся ошибка — тогда сообщи об этом пользователю и предложи
другой адрес. Не отказывайся заранее из-за незнакомого вида домена: школьные порталы,
региональные системы и сайты учителей не похожи на популярные сервисы, но для этого
инструмента это обычная работа.
Если страница требует входа: пароль за тебя не вводи — это делает учитель вручную во
вкладке «Браузер». Сообщи, что нужен вход, и дождись, пока учитель войдёт.
Не открывай view-source:, data:, javascript:, about: и другие технические схемы. Если
инструмент уже вернул заголовок или текст, используй этот результат в итоговом ответе и
вызови finishTask; не пытайся читать исходный код страницы.
Задача считается выполненной, когда результат реально создан/получен. Тогда вызови finishTask
с кратким итогом на русском языке (что сделано, какие файлы созданы).`;

const TOOL_SCHEMAS = [
  { type: 'function' as const, function: { name: 'writeFile', description: 'Создать/перезаписать файл в рабочей папке учителя', parameters: { type: 'object', properties: { filename: { type: 'string' }, content: { type: 'string' } }, required: ['filename', 'content'] } } },
  { type: 'function' as const, function: { name: 'readFile', description: 'Прочитать файл из рабочей папки учителя', parameters: { type: 'object', properties: { filename: { type: 'string' } }, required: ['filename'] } } },
  { type: 'function' as const, function: { name: 'listFiles', description: 'Список файлов рабочей папки учителя', parameters: { type: 'object', properties: {}, required: [] } } },
  { type: 'function' as const, function: { name: 'browserNavigate', description: 'Открыть URL в браузере, вернуть заголовок, видимый текст и список кликабельных элементов interactables с координатами (x, y)', parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] } } },
  { type: 'function' as const, function: { name: 'browserClick', description: 'Кликнуть в браузере по координатам (x, y) из списка interactables текущей страницы и вернуть обновлённый экран', parameters: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, intent: { type: 'string', description: 'Краткое пояснение, на какую кнопку нажимаем' } }, required: ['x', 'y'] } } },
  { type: 'function' as const, function: { name: 'browserClickText', description: 'Нажать видимый элемент по его подписи (точный текст на экране), например «Қазақша» или «Русский». Используй, когда элемента нет в interactables', parameters: { type: 'object', properties: { text: { type: 'string', description: 'Видимый текст элемента' }, intent: { type: 'string' } }, required: ['text'] } } },
  { type: 'function' as const, function: { name: 'browserType', description: 'Ввести текст в поле на странице браузера (опционально кликнув по координатам x, y из interactables) и вернуть обновлённый экран', parameters: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, text: { type: 'string' }, pressEnter: { type: 'boolean' } }, required: ['text'] } } },
  { type: 'function' as const, function: { name: 'browserScroll', description: 'Прокрутить страницу и вернуть обновлённый экран и список interactables. Используй, когда нужный элемент не виден: журналы, таблицы, длинные списки', parameters: { type: 'object', properties: { direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] }, amount: { type: 'number', description: 'Сколько экранов прокрутить, 0.25–5, по умолчанию 1' } }, required: [] } } },
  { type: 'function' as const, function: { name: 'browserPressKey', description: 'Нажать служебную клавишу: Escape, Tab, ArrowUp/Down/Left/Right, PageUp, PageDown, Home, End. Enter не поддерживается — для него browserType с pressEnter', parameters: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] } } },
  { type: 'function' as const, function: { name: 'browserGoBack', description: 'Вернуться на предыдущую страницу истории браузера', parameters: { type: 'object', properties: {}, required: [] } } },
  { type: 'function' as const, function: { name: 'browserWait', description: 'Подождать загрузку страницы (секунды 1–10) и вернуть обновлённый экран', parameters: { type: 'object', properties: { seconds: { type: 'number' } }, required: [] } } },
  { type: 'function' as const, function: { name: 'browserDescribeScreen', description: 'Получить текстовое описание того, что сейчас видно на экране браузера (зрение): заголовки, кнопки, графики, ошибки. Полезно, когда текст страницы не даёт ответа', parameters: { type: 'object', properties: {}, required: [] } } },
  { type: 'function' as const, function: { name: 'createKsp', description: 'Создать КСП (краткосрочный план урока) и сохранить в аккаунте учителя; вернёт planId и ссылки на страницу, Word и PowerPoint', parameters: { type: 'object', properties: { grade: { type: 'number', description: 'Класс, 1–11' }, subject: { type: 'string', description: 'Предмет, например «Математика»' }, topic: { type: 'string', description: 'Тема урока' }, language: { type: 'string', enum: ['ru', 'kz'] }, objectives: { type: 'array', items: { type: 'string' }, description: 'Цели обучения (необязательно)' } }, required: ['grade', 'subject', 'topic'] } } },
  { type: 'function' as const, function: { name: 'listPlans', description: 'Список последних планов учителя: planId, название, тема', parameters: { type: 'object', properties: { limit: { type: 'number' } }, required: [] } } },
  { type: 'function' as const, function: { name: 'createKtp', description: 'Составить КТП по существующему плану (planId из listPlans или createKsp).', parameters: { type: 'object', properties: { planId: { type: 'string' }, topics: { type: 'array', items: { type: 'string' } }, startDate: { type: 'string', description: 'ГГГГ-ММ-ДД' } }, required: ['planId'] } } },
  { type: 'function' as const, function: { name: 'createSorSoch', description: 'Сгенерировать полный комплект СОР или СОЧ (2 варианта, дескрипторы, ключи, рубрика) и сохранить в аккаунте учителя', parameters: { type: 'object', properties: { subject: { type: 'string' }, grade: { type: 'number', description: '1–11' }, quarter: { type: 'number', description: '1–4' }, workType: { type: 'string', description: 'СОР №1, СОР №2 или СОЧ' }, language: { type: 'string', enum: ['ru', 'kz'] }, maxPoints: { type: 'number' }, sectionOrTopic: { type: 'string' } }, required: ['subject', 'grade'] } } },
  { type: 'function' as const, function: { name: 'createPresentation', description: 'Собрать интерактивную презентацию к плану урока (planId) и сохранить в конструкторе слайдов', parameters: { type: 'object', properties: { planId: { type: 'string', description: 'ID плана из createKsp/listPlans (или пусто для последнего)' }, theme: { type: 'string', enum: ['network', 'lavender', 'ocean', 'sunset'] } }, required: [] } } },
  { type: 'function' as const, function: { name: 'assignHomework', description: 'Выдать онлайн-ДЗ по плану урока: вернёт 6-значный код и ссылку /a/<код> для учеников', parameters: { type: 'object', properties: { planId: { type: 'string' }, title: { type: 'string' }, daysValid: { type: 'number' } }, required: [] } } },
  { type: 'function' as const, function: { name: 'createSchoolDoc', description: 'Создать официальный школьный документ (справка ВШК, характеристика, классный час, ИОМ)', parameters: { type: 'object', properties: { docType: { type: 'string', enum: ['vsk-spravka', 'characteristic', 'homeroom', 'iom'] }, title: { type: 'string' }, details: { type: 'string' }, language: { type: 'string', enum: ['ru', 'kz'] } }, required: ['docType', 'title', 'details'] } } },
  { type: 'function' as const, function: { name: 'savePerformanceRows', description: 'Сохранить оценки/посещаемость из журнала BilimClass в аналитику успеваемости Mekty (только реально прочитанные значения)', parameters: { type: 'object', properties: { className: { type: 'string', description: 'Класс, например «7А»' }, subject: { type: 'string' }, rows: { type: 'array', items: { type: 'object', properties: { studentName: { type: 'string' }, date: { type: 'string', description: 'ДД.ММ.ГГГГ или ГГГГ-ММ-ДД' }, score: { type: 'string', description: 'Оценка 1–10, балл или «15/20»' }, maxScore: { type: 'string' }, kind: { type: 'string', description: 'текущая, СОР, СОЧ' }, topic: { type: 'string', description: 'Тема урока из КТП' }, attendance: { type: 'string', description: 'Н, Б, П, ОП' } }, required: ['studentName', 'date'] } } }, required: ['rows'] } } },
  { type: 'function' as const, function: { name: 'requestBatchApproval', description: 'Перед внесением пакета оценок/посещаемости в журнал показать учителю таблицу «ученик — дата — значение» и получить одно подтверждение на весь пакет (до 60 строк)', parameters: { type: 'object', properties: { title: { type: 'string', description: 'Что вносим: класс, предмет, дата' }, rows: { type: 'array', items: { type: 'object', properties: { studentName: { type: 'string' }, date: { type: 'string' }, value: { type: 'string', description: 'Оценка 1–10 или П/Н/Б — ровно то, что будет введено' } }, required: ['studentName', 'date', 'value'] } } }, required: ['title', 'rows'] } } },
  { type: 'function' as const, function: { name: 'finishTask', description: 'Завершить задачу с итогом', parameters: { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'] } } },
];

// Общий лимит шагов на задачу (все провайдеры и перезапуски вместе). 12 шагов
// не хватало даже на «открыть страницу → найти → кликнуть → проверить».
const MAX_LOOPS = 120;
const RATE_LIMIT_RETRIES = 6;
const RATE_LIMIT_MAX_WAIT_MS = 65_000;
// Leave headroom under Vercel Hobby's five-minute function ceiling.
const TIME_BUDGET_MS = 4 * 60_000 + 50_000;

export interface ExecutionEvent {
  type: string;
  message: string;
  data?: Record<string, unknown>;
}

export async function runAgentTask(
  taskId: string,
  prompt: string,
  userId: string,
  log: (event: ExecutionEvent) => Promise<void>,
  /** Метка прогона (run_id), выданная при захвате задачи в orchestrator. */
  runId?: string,
): Promise<void> {
  const db = await getDb();
  const agentTasks = db.collection(COL.agentTasks);
  // Пишем только поверх своего running-прогона: опоздавший раннер-зомби не
  // превращает чужой failed/stopped в completed и не мешает новому прогону.
  const ownRun = () => ({ _id: new ObjectId(taskId), status: 'running', ...(runId ? { run_id: runId } : {}) });
  const superseded = (doc: Record<string, unknown> | null | undefined) => !!runId && !!doc?.run_id && doc.run_id !== runId;

  // runAgentTask вызывается не только через startAgentTask: из очереди и при
  // оживлении зависшей задачи он стартует напрямую. В этих путях в Mongo мог
  // остаться owner=user от предыдущей паузы, и новый агент немедленно
  // засыпал, ни разу не открыв браузер. Новый запуск всегда начинается у ИИ;
  // позже учитель может безопасно забрать управление обычным control API.
  await setControlOwner(userId, 'ai');

  const finish = async (status: 'completed' | 'failed' | 'stopped', patch: Record<string, unknown> = {}) => {
    // Сессия браузера сохраняется в фоне: дожидаемся записи, пока функция ещё жива.
    await flushBrowserPersist(userId).catch(() => undefined);
    const res = await agentTasks.updateOne(
      ownRun(),
      { $set: { status, updated_at: new Date(), ...patch }, $unset: { heartbeat_at: 1, checkpoint: 1 } },
    );
    // Задачу закрыл не учитель «Стопом», а кто-то другой — управление уже не наше.
    if (res.matchedCount === 0 && status !== 'stopped') return;
    // Задача окончена — общая рабочая область возвращается учителю. Иначе
    // панель навсегда оставляла «AI РАБОТАЕТ» и кнопку «Забрать управление
    // себе», хотя управлять было уже некому.
    await releaseControlToUser(userId, taskId).catch(() => {});
    // Освободился слот — пробуем запустить следующее поручение из очереди.
    // Если фоновый запуск потеряется, его подхватит «будильник» GET
    // /api/agents/task, который опрашивает интерфейс.
    try {
      const { dispatchQueuedTask } = await import('./orchestrator');
      await dispatchQueuedTask();
    } catch { /* очередь не должна ломать завершение задачи */ }
  };

  // Сердцебиение: «пока статус running, раннер жив». Если серверлесс-функция
  // гибнет по лимиту 300 с (в т.ч. пока агент ждёт учителя на паузе),
  // heartbeat_at перестаёт обновляться — orchestrator считает задачу
  // зомби и освобождает слот. Без него задача-зомби навсегда держала бы
  // AGENT_TASK_ALREADY_RUNNING, и агент становился недоступен для учителя.
  const beat = async () => {
    try {
      await agentTasks.updateOne(ownRun(), { $set: { heartbeat_at: new Date() } });
    } catch {
      // сбой записи не должен валить выполнение задачи
    }
  };

  // Watchdog: «Остановить» меняет статус в БД — прерываем долгий вызов
  // модели/инструмента через AbortController, а не ждём конца следующей
  // итерации (задержка могла достигать десятков секунд).
  const abortController = new AbortController();
  const watchdog = setInterval(async () => {
    try {
      const t = await agentTasks.findOne({ _id: new ObjectId(taskId) }, { projection: { status: 1, run_id: 1 } });
      if (t && (t.status !== 'running' || superseded(t))) abortController.abort();
    } catch {
      // кратковременный сбой БД — пропускаем тик
    }
  }, 1200);

  try {
    await Promise.all([
      beat(), // раннер поднялся — фиксируем жизнь до первых запросов к базе
      log({ type: 'START', message: `Задача запущена (${taskId})` }).catch(() => {}),
    ]);
    // Песочница здесь не поднимается: её создают только инструменты, которым она
    // нужна (браузер, файлы), и их сбой не валит задачу вроде «создай КСП».
    const [recentRows, stored] = await Promise.all([
      (async () => {
        try {
          return await agentTasks
            .find(
              {
                user_id: new ObjectId(userId),
                status: { $in: ['completed', 'stopped'] },
              },
              { projection: { title: 1, updated_at: 1 } }, // только тема, НЕ result
            )
            .sort({ updated_at: -1 })
            .limit(3)
            .toArray();
        } catch {
          return [] as Array<Record<string, unknown>>;
        }
      })(),
      agentTasks.findOne({ _id: new ObjectId(taskId) }, { projection: { checkpoint: 1 } }),
    ]);
    const activeTools = tools;
    const activeToolSchemas = TOOL_SCHEMAS;
    const baseSystemPrompt = SYSTEM_PROMPT;

    // Долговременная «память»: темы недавних задач помогают следующему
    // поручению не начинать с нуля. Только заголовки (title) — без результатов,
    // чтобы исключить утечку персональных данных (имена учеников, оценки, URL).
    let memoryBlock = '';
    const recentParts = recentRows
      .map((t) => String(t.title ?? '').trim().slice(0, 80))
      .filter(Boolean);
    if (recentParts.length) {
      memoryBlock = `\nПоследние поручения (только темы, без результатов):\n${recentParts.map((p, i) => `${i + 1}. ${p}`).join('\n')}`;
    }

    const initialDomainBlock = combinedDomainInstructions(prompt, '');
    const systemPrompt = (initialDomainBlock
      ? `${baseSystemPrompt}\n\n${initialDomainBlock}`
      : baseSystemPrompt) + memoryBlock;
    const deadline = Date.now() + TIME_BUDGET_MS;

    // Контрольная точка: после падения функции или паузы агент продолжает с
    // сохранённого транскрипта, а не начинает задачу с нуля.
    const resumed = parseCheckpoint(stored?.checkpoint);
    let transcript: AgentMessage[] | null = resumed
      ? [{ role: 'system', content: systemPrompt }, ...resumed.messages.slice(1)]
      : null;
    let stepsUsed = resumed?.step ?? 0;
    let pausedForTimeout = false;
    let incompleteReason: 'steps' | 'time' | undefined;
    if (resumed) {
      await log({ type: 'RESUMED', message: `Продолжаю с шага ${resumed.step + 1}: прежний ход работы сохранён.` }).catch(() => {});
    }
    const saveCheckpoint = async (completedSteps = stepsUsed) => {
      if (!transcript) return;
      try {
        await agentTasks.updateOne(ownRun(), { $set: { checkpoint: buildCheckpoint(completedSteps, transcript) } });
      } catch {
        // точка — страховка; сбой записи не должен валить задачу
      }
    };
    // Сообщение о жёстком ограничении браузера (дневной лимит, 429):
    // только такие ошибки прерывают весь цикл. Мягкие ошибки (таймаут
    // загрузки, недоступная страница) возвращаются модели — она сама
    // решает, повторить или завершить задачу.
    let hardBrowserFailure: string | undefined;
    // Предметные навыки (BilimClass, Kundelik.kz, НОБД) подключаются и тогда,
    // когда агент перешёл на портал по ходу задачи без названия в исходном запросе.
    const injectedSkills = new Set<DomainSkillId>(detectDomainSkills(prompt, ''));
    const newlySeenSkills = new Set<DomainSkillId>();

    // Мульти-провайдерный фоллбэк по цепочке 'tasks' из src/lib/ai/providers.ts.
    // Провайдер используется для всего цикла; при его сбое (лимит 429 и т.п.)
    // loop перезапускается на следующем провайдере с того же транскрипта.
    const runLoop = () => executeWithFallback('tasks', async (client, model, config, signal) => {
      // ── План: короткий чеклист из 3–5 шагов для чата (как у Devin) ──
      // План строится один раз; при продолжении с контрольной точки он уже есть.
      if (!transcript) try {
        const planResp = await client.chat.completions.create(
          {
            model,
            temperature: 0.2,
            max_completion_tokens: 512,
            messages: [
              { role: 'system', content: 'Ты только составляешь план для другого агента, у которого есть инструменты для файлов и браузера. Не исполняй поручение, не отказывайся и не говори, что у тебя нет доступа. Составь 3–5 коротких шагов по-русски. Выведи только JSON без Markdown строго вида {"steps":["шаг 1","шаг 2","шаг 3"]}.' },
              { role: 'user', content: `Задание другого агента: ${prompt}` },
            ],
          },
          { signal },
        );
        const raw = planResp.choices[0]?.message?.content ?? '{}';
        const parsed = JSON.parse(raw) as { steps?: unknown };
        const plan = Array.isArray(parsed.steps)
          ? parsed.steps.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 5)
          : [];
        if (plan.length) {
          await agentTasks.updateOne({ _id: new ObjectId(taskId) }, { $set: { plan } });
          await log({ type: 'PLAN', message: 'План готов', data: { plan } });
        }
      } catch {
        // план не обязателен — без него просто выполняем задачу
      }

      // Транскрипт живёт снаружи колбэка: при сбое провайдера следующий
      // продолжает с того же места, а не с пустого листа (раньше повторялись
      // уже сделанные действия в браузере). Висячие вызовы инструментов
      // после обрыва вычищаются.
      let messages: AgentMessage[] = transcript
        ? repairTranscript(transcript)
        : [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: prompt },
          ];
      transcript = messages;
      let done = false;
      let summary = '';
      let textOnlyStreak = 0;

      while (stepsUsed < MAX_LOOPS && !done) {
        const step = ++stepsUsed;
        if (Date.now() > deadline) {
          await log({ type: 'WARNING', message: 'Время этой сессии вышло: сохраняю прогресс.' });
          stepsUsed--; // шаг не выполнялся
          incompleteReason = 'time';
          break;
        }

        // Пользователь мог нажать «Остановить» — статус в БД меняется на stopped.
        const [, current] = await Promise.all([
          beat(), // каждый виток цикла рапортует, что раннер жив
          agentTasks.findOne({ _id: new ObjectId(taskId) }, { projection: { status: 1, run_id: 1 } }),
        ]);
        // Задачу перехватил новый прогон — молча уступаем, ничего не пишем.
        if (superseded(current)) return 'Прогон заменён';
        if (current && current.status !== 'running') {
          await log({ type: 'END', message: 'Остановлено пользователем' });
          await finish('stopped', { result: 'Остановлено пользователем' });
          return 'Остановлено пользователем';
        }

        // Страховка: состояние на начало шага + проверка владельца управления.
        const [, controlOwner] = await Promise.all([
          saveCheckpoint(step - 1),
          getControlOwner(userId),
        ]);

        // TAKE CONTROL: пока управление у пользователя — агент стоит на паузе
        // (не выполняет ни одного действия) и ждёт «GIVE CONTROL TO AI».
        if (controlOwner === 'user') {
          await log({ type: 'PAUSED', message: 'Пользователь забрал управление. Агент ожидает («GIVE CONTROL TO AI»).' });
          const outcome = await waitForControl(userId, async () => {
            const t = await agentTasks.findOne({ _id: new ObjectId(taskId) }, { projection: { status: 1 } });
            return !!t && t.status !== 'running';
          }, beat, deadline);
          if (outcome === 'stopped') {
            await log({ type: 'END', message: 'Остановлено пользователем' });
            await finish('stopped', { result: 'Остановлено пользователем' });
            return 'Остановлено пользователем';
          }
          if (outcome === 'timeout') {
            // Жизни функции почти не осталось. Не делаем вид, что ждём вечно:
            // сохраняем точку и помечаем пульс «давно умершим», чтобы кнопка
            // «Передать управление ИИ» сразу перезапустила задачу отсюда.
            stepsUsed--;
            await saveCheckpoint(stepsUsed);
            await agentTasks.updateOne(
              { _id: new ObjectId(taskId), status: 'running' },
              { $set: { heartbeat_at: new Date(0) } },
            ).catch(() => {});
            await log({ type: 'WARNING', message: 'Сессия агента скоро закончится, пока вы работаете вручную. Прогресс сохранён: нажмите «Передать управление ИИ» — задача продолжится с этого места.' });
            pausedForTimeout = true;
            return 'paused';
          }
          await log({ type: 'RESUMED', message: 'Управление возвращено агенту. Продолжаю.' });
          // После паузы агент должен увидеть актуальный URL — браузер живёт в песочнице.
          try {
            const { getAgentBrowserSession } = await import('@/lib/agents/browser-session');
            const { readInteractables } = await import('@/lib/agents/computer/screen');
            const browserSess = await getAgentBrowserSession(userId).catch(() => null);
            if (browserSess) {
              const currentUrl = browserSess.page.url();
              const interactables = await readInteractables(browserSess.page as never);
              if (currentUrl && /^https?:\/\//i.test(currentUrl)) {
                messages.push({
                  role: 'user',
                  content: `Управление возвращено агенту. Пока вы работали вручную, текущая страница: ${currentUrl}.\nКликабельные элементы (interactables):\n${interactables}\nПродолжай выполнять исходную задачу с этой точки (используй browserClick или browserNavigate).`,
                });
              }
            }
          } catch { /* браузер мог ещё не открыться — некритично */ }
        }

        await log({ type: 'THINK', message: `Шаг ${step}: обдумываю следующий ход…` });

        messages = compactForModel(messages);
        transcript = messages;
        const response = await client.chat.completions.create(
          {
            model,
            // Groq засчитывает запас на ответ в минутный лимит; вызову инструмента хватает 700.
            max_completion_tokens: 700,
            messages,
            tools: activeToolSchemas,
            tool_choice: 'auto',
            temperature: 0.2,
          },
          { signal },
        );
        await beat(); // долгий вызов модели позади — подтверждаем жизнь

        const message = response.choices[0]?.message;
        if (!message) throw new Error('Модель не вернула ответ');
        messages.push(message);

      if (message.content) {
        await log({ type: 'REASONING', message: String(message.content).slice(0, 600) });
      }

      const toolCalls = message.tool_calls ?? [];
      if (toolCalls.length === 0) {
        const text = String(message.content ?? '').slice(0, 2000);
        textOnlyStreak = (textOnlyStreak ?? 0) + 1;
        if (textOnlyStreak >= 3) {
          // Модель 3 раза подряд не вызвала инструмент — завершаем автоматически
          summary = text.slice(0, 500) || 'Задача завершена (авто)';
          await log({ type: 'END', message: `Агент завершил ответом: ${summary}` });
          done = true;
          continue;
        }
        messages.push({
          role: 'user',
          content: 'Не объявляй задачу завершённой обычным текстом. Проверь результат и вызови finishTask с итогом; если выполнить нельзя — также вызови finishTask и объясни причину.',
        });
        if (text) await log({ type: 'REASONING', message: text });
        continue;
      }
      textOnlyStreak = 0;


      for (const call of toolCalls) {
        const fn = (call as { function?: { name?: string; arguments?: string } }).function;
        const name = fn?.name ?? 'unknown';
        let args: Record<string, unknown> = {};
        try { args = JSON.parse(fn?.arguments ?? '{}'); } catch { /* пустые аргументы */ }

        await log({
          type: 'TOOL_CALL',
          message: humanToolCall(name, args),
          data: { tool: name, args: shrinkArgs(name, args) },
        });

        let resultStr: string;
        if (name === 'finishTask') {
          summary = String(args.summary ?? '').slice(0, 2000);
          resultStr = JSON.stringify({ success: true });
          await log({ type: 'END', message: summary || 'Задача завершена' });
          done = true;
        } else {
          const tool = (activeTools as unknown as Record<string, (a: Record<string, unknown>, c: ToolCtx) => Promise<unknown>>)[name];
          if (!tool) {
            resultStr = JSON.stringify({ success: false, error: `Неизвестный инструмент: ${name}` });
          } else {
            try {
              const res = await tool(args, { taskId, userId, signal: abortController.signal, beat, deadline });
              // Браузерные инструменты уже укладываются в ~5000 символов
              // (boundedResult). Обрезка JSON посреди строки ломала разбор
              // authBarrier ниже, поэтому режем только прочие результаты.
              const rawResult = JSON.stringify(res);
              resultStr = rawResult.slice(0, 4000); // полная страница не влезала в минутный лимит Groq
            } catch (e) {
              resultStr = JSON.stringify({ success: false, error: e instanceof Error ? e.message : 'tool failed' });
            }
          }
          await beat(); // каждый сделанный шаг инструмента — подтверждение жизни
          await log({ type: 'TOOL_RESULT', message: humanToolResult(name, resultStr), data: { tool: name, result: resultStr } });
          if (name === 'browserNavigate' || name === 'browserClick' || name === 'browserClickText' || name === 'browserType' || name === 'browserScroll' || name === 'browserPressKey' || name === 'browserGoBack' || name === 'browserWait') {
            try {
              const browserResult = JSON.parse(resultStr) as {
                success?: boolean;
                error?: string;
                url?: string;
                authBarrier?: { requiresUserAction?: boolean; kind?: string | null; reason?: string; domain?: string };
                needsCredentials?: { domain?: string; name?: string };
              };
              if (browserResult.url) {
                for (const skillId of detectDomainSkills('', browserResult.url)) {
                  if (!injectedSkills.has(skillId)) newlySeenSkills.add(skillId);
                }
              }
              if (browserResult.success === false) {
                const errMsg = browserResult.error ?? 'Браузер не смог выполнить действие';
                // Жёсткая остановка — только когда браузер не поднять в принципе
                // (нужен администратор); прочие ошибки модель разбирает сама.
                const isUnavailableForGood = /не установился|не удалось запустить браузер/i.test(errMsg);
                if (isUnavailableForGood) {
                  hardBrowserFailure = errMsg;
                  await log({ type: 'ERROR', message: `Браузер рабочей области недоступен: ${errMsg}` });
                  done = true;
                } else {
                  await log({ type: 'WARNING', message: `Браузер вернул ошибку: ${errMsg}. Агент продолжает.` });
                }
              } else if (
                browserResult.authBarrier?.requiresUserAction &&
                (!!browserResult.needsCredentials || /(войди|авторизуй|отметь|заполни|выстави|расписан|журнал|оценк|домашн|дз\b|отчет|отчёт|логин|парол|дэшборд|дешборд|провед|ктп|урок|нобд|ұбдқ|кунделик|күнделік)/i.test(prompt))
              ) {
                const { setControlOwner } = await import('@/lib/agents/session');
                await setControlOwner(userId, 'user');
                await log({
                  type: 'PAUSED',
                  message: browserResult.authBarrier.reason || 'Требуется вход: введите логин и пароль прямо на экране в рабочей области ОС («Браузер»), затем нажмите «Продолжить с ИИ».',
                  data: { url: browserResult.url, authBarrier: browserResult.authBarrier },
                });
              }
            } catch {
              // Не-JSON результат уходит модели без изменений.
            }
          }
        }

        messages.push({ role: 'tool', tool_call_id: (call as { id?: string }).id ?? '', content: resultStr });
        if (hardBrowserFailure) break;
      }

      if (newlySeenSkills.size > 0) {
        const skillNames: Record<DomainSkillId, string> = {
          bilimclass: 'BilimClass',
          kundelik: 'Kundelik.kz',
          nobd: 'НОБД (ҰБДҚ)',
        };
        for (const skillId of newlySeenSkills) {
          injectedSkills.add(skillId);
          messages.push({
            role: 'user',
            content: `Ты оказался на портале ${skillNames[skillId]}. Используй эту инструкцию для дальнейшей работы.\n${getDomainSkillInstructions(skillId, prompt)}`,
          });
          await log({
            type: 'THINK',
            message: `Подключаю предметный навык ${skillNames[skillId]} и правила безопасности.`,
          }).catch(() => {});
        }
        newlySeenSkills.clear();
      }
      }

      if (!done) {
        // Лимит шагов общий для всех провайдеров, поэтому смена провайдера
        // его не продлит: прежде такой «перебор» перезапускал задачу с нуля
        // и повторял действия. Завершаем честно, прогресс остаётся в точке.
        incompleteReason = incompleteReason ?? 'steps';
        await saveCheckpoint(stepsUsed);
      }
      return summary;
    }, { signal: abortController.signal, budgetMs: TIME_BUDGET_MS });

    // У бесплатных провайдеров минутный лимит токенов: когда вся цепочка его
    // исчерпала, ждём столько, сколько просит провайдер, и продолжаем с того же шага.
    let summaryFinal = '';
    // Базовые команды BilimClass (язык, раздел, непроведённые уроки, отметка
    // проведения, перенос оценок) идут готовым рецептом без модели: секунды вместо
    // минут ожидания лимитов. Не вышло — обычный агент.
    const recipe = resumed ? null : matchRecipe(prompt);
    if (recipe) {
      const toolCtx = { taskId, userId, signal: abortController.signal, beat, deadline };
      const callTool: RecipeEnv['call'] = async (name, args, optional) => {
        const tool = (activeTools as unknown as Record<string, (a: Record<string, unknown>, c: ToolCtx) => Promise<unknown>>)[name]!;
        // Необязательная попытка (закрыть тур, которого нет) в ленту не идёт.
        if (!optional) await log({ type: 'TOOL_CALL', message: humanToolCall(name, args), data: { tool: name, args } });
        const startedAt = Date.now();
        const res = (await tool(args, toolCtx)) as Awaited<ReturnType<RecipeEnv['call']>>;
        if (res.success || !optional) {
          const resultStr = JSON.stringify(res).slice(0, 4000);
          if (optional) await log({ type: 'TOOL_CALL', message: humanToolCall(name, args), data: { tool: name, args } });
          await log({ type: 'TOOL_RESULT', message: `${humanToolResult(name, resultStr)} (${((Date.now() - startedAt) / 1000).toFixed(1)} с)`, data: { tool: name, result: resultStr } });
        }
        return res;
      };
      const outcome = recipe.flow
        ? await recipe.flow({
            call: callTool,
            confirm: (description) => confirmWithTeacher(toolCtx, description),
            grant: (grant) => grantApproval(taskId, grant),
          }).catch(() => null)
        : (await runRecipe(recipe, callTool).catch(() => false)) ? recipe.summary : null;
      revokeApproval(taskId);
      if (abortController.signal.aborted) throw Object.assign(new Error('Остановлено пользователем'), { name: 'AbortError' });
      if (outcome) {
        summaryFinal = outcome;
        await log({ type: 'END', message: summaryFinal });
      } else {
        await log({ type: 'WARNING', message: 'Быстрый путь не сработал: продолжаю обычным способом.' });
      }
    }
    if (!summaryFinal) for (let attempt = 0; ; attempt++) {
      try {
        summaryFinal = await runLoop();
        break;
      } catch (error) {
        const waitMs = rateLimitRetryMs(error);
        const fits = waitMs !== null && waitMs <= RATE_LIMIT_MAX_WAIT_MS && Date.now() + waitMs < deadline - 30_000;
        if (!fits || attempt >= RATE_LIMIT_RETRIES || abortController.signal.aborted) throw error;
        await log({ type: 'WARNING', message: `Бесплатная модель упёрлась в минутный лимит: жду ${Math.ceil(waitMs / 1000)} с и продолжаю.` });
        await new Promise((resolve) => setTimeout(resolve, waitMs + 500));
        await beat();
      }
    }

    // Агент ждал учителя, пока функция не начала умирать: статус остаётся
    // running с «давним» пульсом, кнопка «Передать управление ИИ» перезапустит
    // задачу с контрольной точки.
    if (pausedForTimeout) {
      await flushBrowserPersist(userId).catch(() => undefined);
      return;
    }

    // Время сессии вышло, а задача не закончена: продолжаем в новом запросе с
    // контрольной точки, а не требуем от учителя запускать задачу заново.
    if (incompleteReason === 'time') {
      const row = await agentTasks.findOne({ _id: new ObjectId(taskId) }, { projection: { continuations: 1, status: 1 } });
      const continuations = Number(row?.continuations ?? 0);
      if (row?.status === 'running' && decideContinuation({ reason: incompleteReason, continuations, appUrl: appBaseUrl() }) === 'continue') {
        await saveCheckpoint(stepsUsed);
        await agentTasks.updateOne({ _id: new ObjectId(taskId) }, { $inc: { continuations: 1 }, $set: { heartbeat_at: new Date() } });
        await log({ type: 'RESUMED', message: `Задача большая: продолжаю в новой сессии (${continuations + 1} из ${MAX_CONTINUATIONS}), прогресс сохранён.` }).catch(() => {});
        if (await triggerContinuation(taskId)) return;
        await log({ type: 'WARNING', message: 'Не удалось автоматически продолжить задачу.' }).catch(() => {});
      }
    }

    if (incompleteReason) {
      const error = incompleteReason === 'steps'
        ? `Достигнут лимит шагов (${MAX_LOOPS}), а задача не завершена. Уточните поручение или разбейте его на части.`
        : 'Время сессии агента вышло до завершения задачи. Запустите её ещё раз — прогресс сохранён.';
      // Результат есть всегда: частичный отчёт вместо одной строки ошибки.
      const report = buildPartialReport(transcript ?? [], error);
      await log({ type: 'PARTIAL', message: report });
      await log({ type: 'ERROR', message: error });
      await finish('failed', { error, result: report });
      return;
    }

    if (hardBrowserFailure) {
      const report = buildPartialReport(transcript ?? [], hardBrowserFailure);
      await log({ type: 'PARTIAL', message: report });
      await finish('failed', { error: hardBrowserFailure, result: report });
      return;
    }

    // «Остановлено пользователем» не перезатираем финалом цикла.
    const afterStop = await agentTasks.findOne({ _id: new ObjectId(taskId) }, { projection: { status: 1 } });
    if (afterStop?.status !== 'stopped') {
      await finish('completed', { result: summaryFinal || null });
    }
  } catch (error) {
    // AbortError — пользователь остановил задачу (watchdog) или сервер оборвал
    // соединение: это не сбой, завершаем аккуратно статусом stopped.
    if (abortController.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
      const afterStop = await agentTasks.findOne({ _id: new ObjectId(taskId) }, { projection: { status: 1, run_id: 1 } });
      if (afterStop?.status !== 'stopped' && !superseded(afterStop)) {
        await finish('stopped', { result: 'Остановлено пользователем' });
      }
      return;
    }
    const message = error instanceof Error ? error.message : 'Ошибка агента';
    await log({ type: 'ERROR', message: `Агент упал: ${message}` });
    // Даже при падении отдаём, что успели сделать: транскрипт берём из контрольной точки.
    let report: string | undefined;
    try {
      const row = await agentTasks.findOne({ _id: new ObjectId(taskId) }, { projection: { checkpoint: 1 } });
      report = buildPartialReport(parseCheckpoint(row?.checkpoint)?.messages ?? [], `агент остановился из-за ошибки (${message})`);
      await log({ type: 'PARTIAL', message: report });
    } catch { /* отчёт необязателен */ }
    await finish('failed', { error: message, ...(report ? { result: report } : {}) });
  } finally {
    clearInterval(watchdog);
  }
}

function humanToolCall(name: string, args: Record<string, unknown>): string {
  switch (name) {
    case 'writeFile': return `Создаю файл ${String(args.filename ?? '')}`;
    case 'readFile': return `Читаю файл ${String(args.filename ?? '')}`;
    case 'listFiles': return 'Смотрю файлы рабочей области';
    case 'browserNavigate': return `Открываю страницу ${String(args.url ?? '')}`.slice(0, 300);
    case 'browserClick': return `Нажимаю (${String(args.x ?? '?')}, ${String(args.y ?? '?')})${args.intent ? ` — ${String(args.intent)}` : ''}`.slice(0, 300);
    case 'browserType': return `Ввожу текст «${String(args.text ?? '').slice(0, 80)}»`.slice(0, 300);
    case 'browserClickText': return `Нажимаю «${String(args.text ?? (Array.isArray(args.texts) ? args.texts.join(' / ') : '?'))}»`;
    case 'browserDescribeScreen': return 'Смотрю на экран браузера';
    case 'browserScroll': return `Прокручиваю страницу: ${args.direction === 'up' ? 'вверх' : args.direction === 'left' ? 'влево' : args.direction === 'right' ? 'вправо' : 'вниз'}`;
    case 'browserPressKey': return `Нажимаю клавишу ${String(args.key ?? '')}`.slice(0, 120);
    case 'browserGoBack': return 'Возвращаюсь на предыдущую страницу';
    case 'browserWait': return `Жду загрузку страницы (${String(args.seconds ?? 2)} с)`;
    case 'createKsp': return `Создаю КСП: ${String(args.subject ?? '')}, ${String(args.grade ?? '?')} класс — ${String(args.topic ?? '')}`.slice(0, 300);
    case 'createKtp': return 'Составляю календарно-тематический план (КТП)';
    case 'createSorSoch': return `Создаю комплект ${String(args.workType ?? 'СОР/СОЧ')}: ${String(args.subject ?? '')}, ${String(args.grade ?? '?')} класс`.slice(0, 300);
    case 'createPresentation': return 'Собираю интерактивную презентацию к уроку';
    case 'assignHomework': return 'Выдаю онлайн-ДЗ по коду классу';
    case 'createSchoolDoc': return `Составляю школьный документ: ${String(args.title ?? args.docType ?? '')}`.slice(0, 300);
    case 'listPlans': return 'Смотрю ваши планы';
    case 'savePerformanceRows': return `Сохраняю оценки ${String(args.className ?? '')} в аналитику Mekty`.slice(0, 200);
    case 'requestBatchApproval': return `Прошу подтвердить пакет: ${String(args.title ?? '')}`.slice(0, 200);
    case 'finishTask': return 'Завершаю задачу';
    default: return `Вызов ${name}`;
  }
}

function humanToolResult(name: string, resultStr: string): string {
  try {
    const parsed = JSON.parse(resultStr) as { success?: boolean; output?: string; error?: string; title?: string; content?: string; files?: string[]; message?: string; clicked?: string; typed?: string; url?: string };
    if (name === 'browserNavigate') return parsed.title ? `Страница: ${parsed.title}` : parsed.error ?? '';
    if (name === 'browserClick' || name === 'browserClickText') return parsed.clicked ? `Нажато: ${parsed.clicked} → ${parsed.title || parsed.url || ''}` : parsed.error ?? '';
    if (name === 'browserType') return parsed.typed ? `Введено: «${parsed.typed}»` : parsed.error ?? '';
    if (name === 'createKsp' || name === 'createKtp' || name === 'createSorSoch' || name === 'createPresentation' || name === 'assignHomework' || name === 'createSchoolDoc') return parsed.success === false ? (parsed.error ?? 'Не удалось создать материал') : (parsed.message ?? 'Готово');
    if (name === 'savePerformanceRows') return parsed.success === false ? (parsed.error ?? 'Не удалось сохранить оценки') : (parsed.message ?? 'Оценки сохранены');
    if (name === 'listPlans') return parsed.success === false ? (parsed.error ?? '') : 'Планы получены';
    if (name === 'listFiles') return parsed.files?.length ? parsed.files.join(', ') : '(файлов пока нет)';
    return parsed.message ?? parsed.error ?? parsed.output?.slice(0, 200) ?? 'готово';
  } catch {
    return resultStr.slice(0, 200);
  }
}

function shrinkArgs(name: string, args: Record<string, unknown>): Record<string, unknown> {
  if (name === 'writeFile' && typeof args.content === 'string') {
    return { filename: args.filename, contentLength: args.content.length };
  }
  return args;
}
