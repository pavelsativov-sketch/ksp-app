// @vitest-environment jsdom
/**
 * Извлечение данных BilimClass без модели: синтетический HTML по описанию
 * интерфейса из domain-skills/bilimclass.ts (живой кабинет в тестах недоступен).
 */
import { describe, expect, it } from "vitest";
import {
  academicStartYear,
  extractDashboardLessons,
  extractJournal,
  extractKtpTopics,
  extractScript,
  journalToTemplateRows,
  previewTable,
} from "@/lib/agents/bilimclass-extract";

const BASE = "https://www.bilimclass.kz/2026/frontoffice/dashboard/08.12.2026";

function dom(html: string): Document {
  return new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, "text/html");
}

const DASHBOARD = `
<table>
  <thead><tr><th></th><th>Понедельник 08.12</th><th>Вторник 09.12</th></tr></thead>
  <tbody><tr>
    <td>1</td>
    <td><div class="v-dashboard-schedule-block">
      <div>Математика</div><div>7 Б РУС</div>
      <a href="/2026/backoffice/ktp/11/all">КТП</a><a href="/2026/control/journal/groups/5/11/current">Ж</a>
      <a href="/2026/schedule/08.12.2026/lesson/777/journal">Урок</a>
      <div>Статус: <span>Не проведен</span></div><div>Тема: <span>Дроби</span></div><div>Время: 08:30</div>
    </div></td>
    <td><div class="v-dashboard-schedule-block">
      <div>Физика</div><div>8 А РУС</div>
      <button>1</button><button>2</button><button>3</button>
      <div>Статус: Проведен</div><div>Тема: Сила</div>
    </div></td>
  </tr></tbody>
</table>`;

const JOURNAL = `
<h1>Журнал | 7 Б РУС | Математика</h1>
<a href="/2026/backoffice/ktp/11/all">КТП</a>
<table>
  <tr><th>№</th><th>ФИО</th><th>01.12</th><th>03.12 СОР</th><th>05.12</th></tr>
  <tr><td>1</td><td>Иванов Иван</td><td>8</td><td>15/20</td><td>Н</td></tr>
  <tr><td>2</td><td>Ахметова Айгерим</td><td></td><td>18/20</td><td>10</td></tr>
  <tr><td colspan="5">Средний балл</td></tr>
</table>`;

const KTP = `
<table>
  <tr><th>№</th><th>Дата</th><th>Тема</th><th>Тип</th></tr>
  <tr><td>1</td><td>01.12.2026</td><td>Сложение дробей</td><td></td></tr>
  <tr><td>2</td><td>03.12.2026</td><td>Суммативное оценивание за раздел «Дроби»</td><td>СОР</td></tr>
</table>`;

describe("дэшборд", () => {
  it("находит уроки, их даты и статус проведения", () => {
    const lessons = extractDashboardLessons(dom(DASHBOARD), BASE);
    expect(lessons).toHaveLength(2);
    expect(lessons[0]).toMatchObject({
      subject: "Математика",
      group: "7 Б РУС",
      date: "08.12",
      conducted: false,
      topic: "Дроби",
      lessonHref: "https://www.bilimclass.kz/2026/schedule/08.12.2026/lesson/777/journal",
    });
    expect(lessons[1]).toMatchObject({ subject: "Физика", date: "09.12", conducted: true, lessonHref: null });
  });
});

describe("журнал", () => {
  it("читает оценки, СОР с максимумом и посещаемость, пропуская пустые ячейки и итоговые строки", () => {
    const journal = extractJournal(dom(JOURNAL), BASE);
    expect(journal.className).toBe("7Б");
    expect(journal.subject).toBe("Математика");
    expect(journal.students).toBe(2);
    expect(journal.ktpHref).toBe("https://www.bilimclass.kz/2026/backoffice/ktp/11/all");
    expect(journal.cells).toEqual([
      { studentName: "Иванов Иван", date: "01.12", score: "8" },
      { studentName: "Иванов Иван", date: "03.12", kind: "СОР", score: "15", maxScore: "20" },
      { studentName: "Иванов Иван", date: "05.12", attendance: "Н" },
      { studentName: "Ахметова Айгерим", date: "03.12", kind: "СОР", score: "18", maxScore: "20" },
      { studentName: "Ахметова Айгерим", date: "05.12", score: "10" },
    ]);
  });

  it("с темами КТП превращается в строки шаблона аналитики с полной датой", () => {
    const rows = journalToTemplateRows(extractJournal(dom(JOURNAL), BASE), extractKtpTopics(dom(KTP), BASE), academicStartYear(BASE));
    expect(rows[0]).toEqual({ studentName: "Иванов Иван", date: "01.12.2026", score: "8", kind: "текущая", topic: "Сложение дробей" });
    expect(rows[1]).toMatchObject({ kind: "СОР", maxScore: "20", topic: "Суммативное оценивание за раздел «Дроби»" });
    expect(rows[2]).toEqual({ studentName: "Иванов Иван", date: "05.12.2026", attendance: "Н", kind: "текущая" });
  });
});

describe("служебное", () => {
  it("январь относится ко второму году учебного года", () => {
    const rows = journalToTemplateRows(
      { heading: "", className: "7Б", subject: "Математика", students: 1, ktpHref: null, cells: [{ studentName: "А Б", date: "15.01", score: "7" }] },
      [],
      2026,
    );
    expect(rows[0]!.date).toBe("15.01.2027");
  });

  it("скрипт для страницы — самодостаточная функция", () => {
    const fn = new Function(`return ${extractScript("ktp")}`)() as () => unknown;
    expect(typeof fn).toBe("function");
  });

  it("таблица подтверждения сокращается до лимита", () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({ studentName: `У${i}`, date: "01.12.2026", value: "8" }));
    const text = previewTable(rows, 3);
    expect(text.split("\n")).toEqual(["У0 — 01.12.2026 — 8", "У1 — 01.12.2026 — 8", "У2 — 01.12.2026 — 8", "… и ещё 17"]);
  });
});
