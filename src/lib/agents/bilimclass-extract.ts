/**
 * Чтение страниц BilimClass без модели: дэшборд (уроки и статус проведения),
 * журнал группы (оценки и посещаемость) и КТП (темы по датам).
 *
 * Код извлечения — обычный JS в строке: он выполняется внутри страницы через
 * page.evaluate, а в тестах — на синтетическом HTML в jsdom. Строка не
 * проходит через сборщик, поэтому в браузер не попадут чужие хелперы.
 * Селекторы и подписи — из domain-skills/bilimclass.ts.
 */
import type { TemplateRow } from "@/lib/performance/import";

export interface DashboardLesson {
  subject: string;
  group: string;
  /** ДД.ММ из заголовка столбца дня. */
  date: string | null;
  status: string;
  conducted: boolean;
  topic: string;
  /** Ссылка «Журнал урока» (кнопка 3), если карточка отдаёт её как <a>. */
  lessonHref: string | null;
  /** Центр кнопки 3 в пикселях окна, если ссылки нет. */
  lessonPoint: { x: number; y: number } | null;
}

export interface JournalCell {
  studentName: string;
  /** ДД.ММ из заголовка столбца. */
  date: string;
  score?: string;
  maxScore?: string;
  attendance?: string;
  kind?: string;
}

export interface JournalExtract {
  heading: string;
  className: string | null;
  subject: string | null;
  cells: JournalCell[];
  students: number;
  ktpHref: string | null;
}

export interface KtpTopic {
  date: string;
  topic: string;
}

export type ExtractKind = "dashboard" | "journal" | "ktp";

const EXTRACTOR_SOURCE = String.raw`
function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
function text(el) { return el ? clean(el.innerText || el.textContent) : ''; }
function abs(href) { try { return href ? new URL(href, baseHref).toString() : null; } catch (e) { return null; } }
function cellsOf(row) {
  var out = [];
  for (var i = 0; i < row.children.length; i++) {
    var c = row.children[i];
    var role = c.getAttribute('role') || '';
    if (c.tagName === 'TD' || c.tagName === 'TH' || /cell|header/.test(role)) out.push(c);
  }
  return out;
}
function rowsOf(scope) { return Array.prototype.slice.call(scope.querySelectorAll('tr, [role="row"]')); }
var DATE = /(^|[^\d])(\d{2})\.(\d{2})(?!\d)/;
function ddmm(s) { var m = DATE.exec(s); return m ? m[2] + '.' + m[3] : null; }

function dashboard() {
  var cards = Array.prototype.slice.call(root.querySelectorAll('.v-dashboard-schedule-block'));
  return cards.map(function (card) {
    var parts = [];
    var walker = (card.ownerDocument || root).createTreeWalker(card, 4);
    while (walker.nextNode()) { var t = clean(walker.currentNode.nodeValue); if (t) parts.push(t); }
    var all = parts.join(' | ');
    var field = function (re) { var m = re.exec(all); return m ? clean(m[1]).replace(/^\|\s*|\s*\|$/g, '') : ''; };
    var status = field(/(?:^|\|\s*)(?:Статус|Мәртебе)\s*:\s*\|?\s*([^|]+)/i);
    var conducted = !/не\s*провед|өткізілмеген|өтпеген/i.test(status) && /провед|өткізілді|өтті/i.test(status);
    var date = null;
    var td = card.closest('td, [role="cell"], [role="gridcell"]');
    var table = td && td.closest('table, [role="grid"], [role="table"]');
    if (td && table) {
      var siblings = cellsOf(td.parentElement);
      var idx = siblings.indexOf(td);
      var headRows = rowsOf(table);
      for (var r = 0; r < headRows.length && !date; r++) {
        var hc = cellsOf(headRows[r]);
        if (hc[idx] && hc[idx] !== td) date = ddmm(text(hc[idx]));
      }
    }
    var link = card.querySelector('a[href*="/lesson/"]');
    var point = null;
    if (!link) {
      var buttons = card.querySelectorAll('a, button, [role="button"]');
      var third = buttons[2];
      if (third && third.getBoundingClientRect) {
        var rect = third.getBoundingClientRect();
        if (rect.width > 0) point = { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
      }
    }
    return {
      subject: parts[0] || '',
      group: parts[1] || '',
      date: date,
      status: status,
      conducted: conducted,
      topic: field(/(?:^|\|\s*)(?:Тема|Тақырып)\s*:\s*\|?\s*([^|]+)/i),
      lessonHref: link ? abs(link.getAttribute('href')) : null,
      lessonPoint: point
    };
  });
}

function parseCell(v) {
  var s = clean(v).toUpperCase();
  if (!s) return null;
  var m = /^(10|[1-9])$/.exec(s);
  if (m) return { score: m[1] };
  m = /^(\d{1,3})\s*\/\s*(\d{1,3})$/.exec(s);
  if (m) return { score: m[1], maxScore: m[2] };
  m = /^(ОП|Н|Б|П)$/.exec(s);
  if (m) return { attendance: m[1] };
  return null;
}

function journal() {
  var rows = rowsOf(root);
  var headerIdx = -1, columns = {};
  for (var i = 0; i < rows.length && headerIdx < 0; i++) {
    var cells = cellsOf(rows[i]), found = 0;
    for (var c = 0; c < cells.length; c++) {
      var h = text(cells[c]), d = ddmm(h);
      if (!d) continue;
      found++;
      columns[c] = { date: d, kind: /СОЧ|ТЖБ/i.test(h) ? 'СОЧ' : /СОР|БЖБ/i.test(h) ? 'СОР' : '' };
    }
    if (found) headerIdx = i;
  }
  var out = [], students = 0;
  for (var j = headerIdx + 1; headerIdx >= 0 && j < rows.length; j++) {
    var rc = cellsOf(rows[j]), name = '';
    for (var k = 0; k < rc.length && !name; k++) {
      var t = text(rc[k]);
      if (!columns[k] && /^[^\d|]{2,}\s[^\d|]{2,}$/.test(t) && !/средн|итог|всего|орташа|барлығы|қорытынды/i.test(t)) name = t;
    }
    if (!name) continue;
    students++;
    for (var col in columns) {
      var parsed = parseCell(text(rc[col]));
      if (!parsed) continue;
      var cell = { studentName: name, date: columns[col].date };
      if (columns[col].kind) cell.kind = columns[col].kind;
      for (var key in parsed) cell[key] = parsed[key];
      out.push(cell);
    }
  }
  var heading = clean(Array.prototype.slice.call(root.querySelectorAll('h1, h2, h3, .v-breadcrumbs, [class*="page-title"]')).map(text).join(' | ')).slice(0, 300);
  var cls = /(?:^|[^\d])(\d{1,2})\s*«?([А-ЯЁӘІҢҒҮҰҚӨҺA-Z])»?(?![а-яёәіңғүұқөһa-z])/.exec(heading);
  var subject = null;
  var segs = heading.split(/\s*[|·•\/—–,:]\s*/);
  for (var s = 0; s < segs.length && !subject; s++) {
    if (/^[^\d]{3,60}$/.test(segs[s]) && !/журнал|четверть|полугод|тоқсан|кезең|период|группа|топ|главная|басты/i.test(segs[s])) subject = segs[s];
  }
  var ktp = root.querySelector('a[href*="/ktp/"]');
  return {
    heading: heading,
    className: cls ? cls[1] + cls[2].toUpperCase() : null,
    subject: subject,
    cells: out,
    students: students,
    ktpHref: ktp ? abs(ktp.getAttribute('href')) : null
  };
}

function ktp() {
  var out = [], seen = {};
  rowsOf(root).forEach(function (row) {
    var cells = cellsOf(row), date = null, topic = '';
    cells.forEach(function (c) {
      var t = text(c);
      if (!date && ddmm(t) && t.length <= 16) { date = ddmm(t); return; }
      if (/[A-Za-zА-Яа-яЁёӘәІіҢңҒғҮүҰұҚқӨөҺһ]{3}/.test(t) && t.length > topic.length && !/^(СОР|СОЧ|БЖБ|ТЖБ)$/i.test(t)) topic = t;
    });
    if (date && topic && !seen[date]) { seen[date] = 1; out.push({ date: date, topic: topic.slice(0, 240) }); }
  });
  return out;
}

return kind === 'dashboard' ? dashboard() : kind === 'journal' ? journal() : ktp();
`;

type Extractor = (kind: ExtractKind, root: ParentNode, baseHref: string) => unknown;

// Тот же исходник, что уходит в страницу: тесты проверяют ровно его.
const runExtractor = new Function("kind", "root", "baseHref", EXTRACTOR_SOURCE) as Extractor;

export function extractDashboardLessons(root: ParentNode, baseHref: string): DashboardLesson[] {
  return runExtractor("dashboard", root, baseHref) as DashboardLesson[];
}

export function extractJournal(root: ParentNode, baseHref: string): JournalExtract {
  return runExtractor("journal", root, baseHref) as JournalExtract;
}

export function extractKtpTopics(root: ParentNode, baseHref: string): KtpTopic[] {
  return runExtractor("ktp", root, baseHref) as KtpTopic[];
}

/** Скрипт для page.evaluate: Playwright вызывает возвращённую функцию в странице. */
export function extractScript(kind: ExtractKind): string {
  return `(() => (function (kind, root, baseHref) {${EXTRACTOR_SOURCE}})(${JSON.stringify(kind)}, document, location.href))`;
}

/**
 * Учебный год из адреса кабинета (/2026/... — 2026–2027): даты ДД.ММ с
 * сентября относятся к первому году, январь–август — ко второму.
 */
export function academicStartYear(url: string, today = new Date()): number {
  const fromUrl = /\/(20\d{2})\//.exec(url)?.[1];
  if (fromUrl) return Number(fromUrl);
  return today.getMonth() >= 7 ? today.getFullYear() : today.getFullYear() - 1;
}

export function fullDate(ddmmValue: string, startYear: number): string {
  const [day, month] = ddmmValue.split(".");
  const year = Number(month) >= 8 ? startYear : startYear + 1;
  return `${day}.${month}.${year}`;
}

/** Ячейки журнала + темы КТП → строки шаблона аналитики (тема по дате урока). */
export function journalToTemplateRows(journal: JournalExtract, topics: KtpTopic[], startYear: number): TemplateRow[] {
  const topicByDate = new Map(topics.map((item) => [item.date, item.topic]));
  return journal.cells.map((cell) => ({
    studentName: cell.studentName,
    date: fullDate(cell.date, startYear),
    ...(cell.score ? { score: cell.score } : {}),
    ...(cell.maxScore ? { maxScore: cell.maxScore } : {}),
    ...(cell.attendance ? { attendance: cell.attendance } : {}),
    kind: cell.kind || "текущая",
    ...(topicByDate.get(cell.date) ? { topic: topicByDate.get(cell.date) } : {}),
  }));
}

/** Таблица «ученик — дата — значение» для окна подтверждения учителя. */
export function previewTable(rows: Array<{ studentName: string; date: string; value: string }>, limit = 15): string {
  const lines = rows.slice(0, limit).map((row) => `${row.studentName} — ${row.date} — ${row.value}`);
  if (rows.length > limit) lines.push(`… и ещё ${rows.length - limit}`);
  return lines.join("\n");
}
