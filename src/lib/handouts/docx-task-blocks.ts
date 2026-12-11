/** Готовые блоки заданий рабочего листа в Word: таблицы, облака, кнопки-варианты, строки для ответа. */
import { AlignmentType, BorderStyle, Paragraph, ShadingType, Table, TableCell, TableRow, TabStopType, TextRun, WidthType } from "docx";
import type { WorksheetTask } from "./types";
import { optionLetter } from "./answers";
import { resolveErrorsCount, resolveTableRows } from "./layout";
import { buildWordSearchGrid } from "./word-search";
import { BTN_BLUE, CELL_MARGINS, CLOUD_PEACH, FULL_WIDTH, HEADER_BLUE, HEADER_GREY, MUTED, NAVY, NAVY_BORDERS, NO_BORDERS, REFLECT_BLUE, REFLECT_GREEN, REFLECT_RED, THIN_BORDERS, WORD_BANK_GOLD, WorksheetCopy, cell, headCell } from "./docx-theme";

/** Пунктирная линия для ответа ученика (как в эталоне). */
export function writeLine(label = ""): Paragraph {
  return new Paragraph({
    spacing: { after: 140 },
    border: { bottom: { style: BorderStyle.DASHED, size: 6, color: "808080", space: 2 } },
    children: [new TextRun({ text: label ? `${label} ` : " ", size: 20, color: MUTED })],
  });
}

/** Плашка «Слова для справок» для заданий «Вставь пропущенные слова». */
export function wordBankBox(words: string[], copy: WorksheetCopy): Table {
  const items = words.length > 0 ? words : ["—"];
  return new Table({
    width: FULL_WIDTH,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            borders: THIN_BORDERS,
            shading: { type: ShadingType.CLEAR, fill: WORD_BANK_GOLD },
            margins: CELL_MARGINS,
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: `${copy.wordBank}: `, bold: true, size: 20, color: NAVY }),
                  new TextRun({ text: items.join("  ·  "), size: 20 }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

/**
 * Плашка «Слова для распределения» для sort.
 *
 * Слова идут сплошным синим списком через тире — как в эталонных листах
 * учителей. Раньше были пронумерованы («1. … • 2. …»), из-за чего список
 * выглядел опросником, а не банком терминов для распределения.
 */
export function sortItemsBox(items: string[], copy: WorksheetCopy): Table {
  const list = items.length > 0 ? items.join("  -  ") : "—";
  return new Table({
    width: FULL_WIDTH,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            borders: THIN_BORDERS,
            shading: { type: ShadingType.CLEAR, fill: WORD_BANK_GOLD },
            margins: CELL_MARGINS,
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: `${copy.wordBank}: `, bold: true, size: 20, color: NAVY }),
                  new TextRun({ text: list, size: 20, color: "1F4E9C" }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

/**
 * Таблица sort: две колонки-группы с высокими пустыми ячейками.
 *
 * Высота 1200 twips (~2 см) — в ячейке должно поместиться несколько
 * терминов, написанных от руки; прежние 480 были слишком мелкими, и лист
 * нельзя было заполнить. Шапки — только названия направлений, без «1./2.»:
 * нумерация колонок в эталонных листах не используется.
 */
export function sortTable(groups: [string, string] | undefined, items: string[], copy: WorksheetCopy): Table {
  const headers: [string, string] = groups && groups[0] && groups[1]
    ? groups
    : copy.task === "Тапсырма" ? ["1-топ", "2-топ"] : ["Группа 1", "Группа 2"];
  const rows = Math.max(3, Math.min(8, Math.ceil(items.length / 4)));
  return new Table({
    width: FULL_WIDTH,
    rows: [
      new TableRow({ children: [headCell(headers[0], HEADER_BLUE, "FFFFFF"), headCell(headers[1], HEADER_BLUE, "FFFFFF")] }),
      ...Array.from(
        { length: rows },
        () => new TableRow({ height: { value: 1200, rule: "atLeast" }, children: [cell(""), cell("")] }),
      ),
    ],
  });
}

/**
 * Пронумерованные строки для письменного ответа («1 ______ 2 ______»).
 *
 * В эталонных листах задания «Отметь/перечисли» дают ученику номера и
 * линии, а не пустоту: так проще проверять и не нужно тянуть линейку.
 */
export function numberedWriteLines(count: number, indent = 0): Paragraph[] {
  return Array.from({ length: Math.max(1, count) }, (_, i) => {
    const children: TextRun[] = [new TextRun({ text: `${i + 1} `, size: 22 })];
    if (indent > 0) {
      children[0] = new TextRun({ text: " ".repeat(indent) + `${i + 1} `, size: 22 });
    }
    return new Paragraph({
      spacing: { after: 160 },
      tabStops: [{ type: TabStopType.LEFT, position: 600 + indent * 60 }],
      border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "A6A6A6", space: 4 } },
      children: [...children, new TextRun({ text: "\t", size: 22 })],
    });
  });
}

/** Итоговая строка-задание курсивом: «Придумай пример надёжного пароля: ____». */
export function closingTaskLine(text: string): Paragraph {
  return new Paragraph({
    spacing: { before: 120, after: 120 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "9CC3E5", space: 4 } },
    children: [new TextRun({ text: `${text} `, italics: true, size: 22, color: "1F4E9C" })],
  });
}

/** Чек-лист: каждый пункт с квадратом ☐. */
export function checklistParagraphs(options: string[]): Paragraph[] {
  const items = options.length > 0 ? options : ["—"];
  return items.map(
    (option) =>
      new Paragraph({
        spacing: { after: 40 },
        children: [new TextRun({ text: `☐ ${option}`, size: 22 })],
      }),
  );
}

/** Персиковое облако для кейса (как scenario, но нейтральное). */
export function caseCloud(situation: string, copy: WorksheetCopy): Table {
  const lines = situation.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
  const cloud = lines.length > 0
    ? lines.map((line) => new Paragraph({ children: [new TextRun({ text: line, italics: true, size: 20, color: "7A3E12" })] }))
    : [new Paragraph({ children: [new TextRun({ text: "—", italics: true, size: 20, color: "7A3E12" })] })];
  return new Table({
    width: FULL_WIDTH,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            borders: NO_BORDERS,
            shading: { type: ShadingType.CLEAR, fill: CLOUD_PEACH },
            margins: { top: 220, bottom: 220, left: 220, right: 220 },
            children: [
              new Paragraph({ children: [new TextRun({ text: `${copy.caseLabel}:`, bold: true, size: 20, color: "7A3E12" })] }),
              ...cloud,
            ],
          }),
        ],
      }),
    ],
  });
}
/** «Рассмотри рисунок»: только сама таблица исправлений (остальное делает taskBlock). */
export function compareTable(t: WorksheetTask): Table {
  const columns = t.compareColumns ?? [];
  const cell = (text: string, bold = false) => new TableCell({
    borders: THIN_BORDERS,
    margins: CELL_MARGINS,
    children: [new Paragraph({ children: [new TextRun({ text, bold, size: 20 })] })],
  });
  return new Table({
    width: FULL_WIDTH,
    rows: [
      new TableRow({ children: columns.map((column) => cell(column, true)) }),
      ...(t.compareRows ?? []).map((row) => new TableRow({ children: [cell(row), ...columns.slice(1).map(() => cell(""))] })),
    ],
  });
}

export function tableFixBodyInner(t: WorksheetTask, copy: WorksheetCopy): Table {
  const headers: [string, string] =
    t.tableHeaders && t.tableHeaders.length === 2 ? t.tableHeaders : [copy.error, copy.correction];
  const rows = resolveTableRows(t.tableRows);
  return fixTable(headers, rows);
}

// ---------- Таблицы и плашки эталона ----------

/** Сценарий-облако: слева строки «Ошибка N / Исправление», справа персиковое облако. */
export function scenarioTable(t: WorksheetTask, copy: WorksheetCopy): Table {
  const count = resolveErrorsCount(t.errorsCount);
  const left: Paragraph[] = [];
  for (let n = 1; n <= count; n++) {
    left.push(new Paragraph({ spacing: { before: 40 }, children: [new TextRun({ text: `${copy.error} ${n}:`, bold: true, size: 20, color: NAVY })] }));
    left.push(writeLine());
    left.push(new Paragraph({ children: [new TextRun({ text: `${copy.correction}:`, bold: true, size: 20, color: NAVY })] }));
    left.push(writeLine());
  }
  const cloudLines = (t.situation ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const cloud = cloudLines.length > 0
    ? cloudLines.map((line) => new Paragraph({ children: [new TextRun({ text: line, italics: true, size: 20, color: "7A3E12" })] }))
    : [new Paragraph({ children: [new TextRun({ text: "—", italics: true, size: 20, color: "7A3E12" })] })];
  return new Table({
    width: FULL_WIDTH,
    rows: [
      new TableRow({
        children: [
          new TableCell({ borders: NO_BORDERS, width: { size: 54, type: WidthType.PERCENTAGE }, margins: CELL_MARGINS, children: left }),
          new TableCell({
            borders: NO_BORDERS,
            width: { size: 46, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: CLOUD_PEACH },
            margins: { top: 220, bottom: 220, left: 220, right: 220 },
            children: cloud,
          }),
        ],
      }),
    ],
  });
}

/** Кнопки-варианты: залитые синие прямоугольники с чекбоксом. */
export function choiceButtons(choices: string[]): Table {
  const items = choices.length > 0 ? choices : ["№1", "№2", "№3"];
  const width = Math.floor(100 / items.length);
  return new Table({
    width: FULL_WIDTH,
    rows: [
      new TableRow({
        children: items.map(
          (choice) =>
            new TableCell({
              borders: NAVY_BORDERS,
              shading: { type: ShadingType.CLEAR, fill: BTN_BLUE },
              margins: CELL_MARGINS,
              width: { size: width, type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: `☐ ${choice}`, bold: true, color: "FFFFFF", size: 22 })],
                }),
              ],
            }),
        ),
      }),
    ],
  });
}

/** Рефлексия: три цветные кнопки-смайлика (зелёный / синий / красный). */
export function reflectionTable(options: string[], copy: WorksheetCopy): Table {
  const labels = options.length === 3 ? options : copy.task === "Тапсырма" ? ["Барлығын түсіндім", "Сұрағым бар", "Көмек керек"] : ["Всё понял(а)", "Есть сомнения", "Нужна помощь"];
  const fills = [REFLECT_GREEN, REFLECT_BLUE, REFLECT_RED];
  return new Table({
    width: FULL_WIDTH,
    rows: [
      new TableRow({
        height: { value: 560, rule: "atLeast" },
        children: labels.map(
          (label, i) =>
            new TableCell({
              borders: THIN_BORDERS,
              shading: { type: ShadingType.CLEAR, fill: fills[i] ?? REFLECT_GREEN },
              margins: CELL_MARGINS,
              width: { size: Math.floor(100 / labels.length), type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: `☐ ${label}`, size: 20 })],
                }),
              ],
            }),
        ),
      }),
    ],
  });
}

/** Таблица «Что сделано неправильно? / Как исправить?» с пустыми строками. */
function fixTable(headers: [string, string], rowCount: number): Table {
  return new Table({
    width: FULL_WIDTH,
    rows: [
      new TableRow({ children: [headCell(headers[0], HEADER_GREY), headCell(headers[1], HEADER_GREY)] }),
      ...Array.from(
        { length: rowCount },
        () => new TableRow({ height: { value: 620, rule: "atLeast" }, children: [cell(""), cell("")] }),
      ),
    ],
  });
}

export function matchTable(left: string[], right: string[], copy: WorksheetCopy): Table {
  const max = Math.max(left.length, right.length);
  const rows: TableRow[] = [
    new TableRow({ children: [headCell(copy.term, HEADER_BLUE, "FFFFFF"), headCell(copy.definition, HEADER_BLUE, "FFFFFF")] }),
  ];
  for (let i = 0; i < max; i++) {
    rows.push(new TableRow({ height: { value: 480, rule: "atLeast" }, children: [cell(left[i] ?? ""), cell(right[i] ?? "")] }));
  }
  return new Table({ rows, width: FULL_WIDTH });
}

/**
 * Сетка для поиска слов: буквы в таблице.
 *
 * Сама раскладка вынесена в `word-search.ts` — там она детерминирована и
 * проверяется тестами. Здесь только отображение: та же функция используется
 * предпросмотром, поэтому на экране и на печати поле одинаковое.
 */
export function wordSearchGrid(words: string[]): Table {
  const grid = buildWordSearchGrid(words);
  const cellPct = Math.max(3, Math.floor(100 / grid.size));
  const rows: TableRow[] = grid.cells.map((row) =>
    new TableRow({
      // Строка сетки не разрывается: половина поля на одной странице и
      // половина на другой делают задание нерешаемым.
      cantSplit: true,
      children: row.map(
        (letter) =>
          new TableCell({
            borders: THIN_BORDERS,
            width: { size: cellPct, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: letter, size: 20 })],
              }),
            ],
          }),
      ),
    }),
  );
  return new Table({ rows, width: FULL_WIDTH });
}

/** Список элементов для упорядочивания. */
export function orderingList(items: string[]): Table {
  const rows: TableRow[] = items.map(
    (item, i) =>
      new TableRow({
        children: [
          new TableCell({
            borders: THIN_BORDERS,
            width: { size: 10, type: WidthType.PERCENTAGE },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `${i + 1}.`, bold: true, size: 20, color: NAVY })] })],
          }),
          new TableCell({
            borders: THIN_BORDERS,
            width: { size: 90, type: WidthType.PERCENTAGE },
            children: [new Paragraph({ children: [new TextRun({ text: item, size: 20 })] })],
          }),
        ],
      }),
  );
  return new Table({ rows, width: FULL_WIDTH });
}

/** Элементы для задания «Найди лишнее». */
export function oddOneOutItems(items: string[]): Table {
  const rows: TableRow[] = items.map(
    (item, i) =>
      new TableRow({
        children: [
          new TableCell({
            borders: THIN_BORDERS,
            width: { size: 10, type: WidthType.PERCENTAGE },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: optionLetter(i), bold: true, size: 20, color: NAVY })] })],
          }),
          new TableCell({
            borders: THIN_BORDERS,
            width: { size: 90, type: WidthType.PERCENTAGE },
            children: [new Paragraph({ children: [new TextRun({ text: item, size: 20 })] })],
          }),
        ],
      }),
  );
  return new Table({ rows, width: FULL_WIDTH });
}

/** Таблица для классификации по категориям. */
export function categorizeTable(categories: string[], items: string[]): Table {
  const headers = categories.length > 0 ? categories : ["Категория 1", "Категория 2"];
  const rows: TableRow[] = [
    new TableRow({
      children: headers.map((h) => headCell(h, HEADER_BLUE, "FFFFFF")),
    }),
  ];
  const itemsPerCategory = Math.ceil(items.length / headers.length);
  for (let i = 0; i < itemsPerCategory; i++) {
    rows.push(
      new TableRow({
        children: headers.map((_, ci) => {
          const item = items[i * headers.length + ci] ?? "";
          return cell(item);
        }),
      }),
    );
  }
  return new Table({ rows, width: FULL_WIDTH });
}

// ---------- helpers ----------
