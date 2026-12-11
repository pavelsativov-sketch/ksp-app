/** Рабочий лист в Word: баннеры заданий, тело задания, ответы и дескрипторы. */
import { AlignmentType, BorderStyle, HeadingLevel, ImageRun, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import type { Worksheet, WorksheetTask } from "./types";
import { optionLetter, worksheetAnswerLines, worksheetTypeLabel } from "./answers";
import { CELL_MARGINS, FULL_WIDTH, GRADING_GREY, HEADER_BLUE, LIGHT_BLUE, MUTED, NAVY, NO_BORDERS, THIN_BORDERS, WorksheetCopy, cell, headCell, p, spacer, worksheetCopy } from "./docx-theme";
import { caseCloud, categorizeTable, checklistParagraphs, choiceButtons, closingTaskLine, compareTable, matchTable, numberedWriteLines, oddOneOutItems, orderingList, reflectionTable, scenarioTable, sortItemsBox, sortTable, tableFixBodyInner, wordBankBox, wordSearchGrid, writeLine } from "./docx-task-blocks";

export function buildWorksheet(w: Worksheet, includeAnswers = true): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = [];
  const copy = worksheetCopy(w.language);
  // Header: Дата / ФИ (из metaLine, если задан)
  out.push(new Paragraph({
    alignment: AlignmentType.LEFT,
    spacing: { after: 200 },
    children: [
      new TextRun({ text: w.metaLine?.trim() ? w.metaLine : copy.studentLine, bold: true, size: 24 }),
    ]
  }));

  // Title + intro
  out.push(titleLine(w.title));
  if (w.intro?.trim()) {
    out.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
      children: [new TextRun({ text: w.intro, italics: true, size: 20, color: MUTED })],
    }));
  }

  if (w.imagesFailed) out.push(imageFailureNote(copy));
  out.push(spacer());

  // Tasks in lesson order (no stage banners — clean sheet for printing).
  // creative выносим в финальную курсивную строку — как «Придумай пример
  // надёжного пароля: ____» в эталонных листах, поэтому здесь пропускаем.
  const closingPrompts = w.tasks
    .filter((task) => task.type === "creative")
    .map((task) => task.prompt)
    .filter((prompt) => prompt.trim().length > 0);
  w.tasks.forEach((task, index) => {
    if (task.type === "creative") return;
    out.push(...taskBlock(task, index + 1, includeAnswers, copy, w.language));
    out.push(spacer());
  });

  closingPrompts.forEach((prompt) => {
    out.push(closingTaskLine(prompt));
    out.push(spacer());
  });

  // Page break for teacher answers
  if (includeAnswers) {
    const answers = worksheetAnswerLines(w.tasks, w.language ?? "ru");
    if (answers.length > 0) {
      out.push(new Paragraph({ pageBreakBefore: true })); // Начинаем с новой страницы
      out.push(p(copy.answers, { bold: true, color: NAVY, size: 24 }));
      out.push(...teacherAnswersBlock(answers));
      out.push(spacer());
    }

    // Descriptors table at the end
    out.push(p(copy.descriptors, { bold: true, color: NAVY }));
    out.push(descriptorTable(w, copy));
  }
  return out;
}

function titleLine(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    alignment: AlignmentType.CENTER,
    spacing: { after: 120 },
    children: [new TextRun({ text, bold: true, color: NAVY, size: 32 })],
  });
}

export function imageFailureNote(copy: WorksheetCopy): Paragraph {
  return new Paragraph({
    spacing: { before: 80 },
    children: [
      new TextRun({
        text: copy.imageFailure,
        italics: true,
        color: "9B651F",
        size: 18,
      }),
    ],
  });
}

const CARD_BORDER = { style: BorderStyle.SINGLE, size: 6, color: "B9C6E4" };
const CARD_BORDERS = { top: CARD_BORDER, bottom: CARD_BORDER, left: CARD_BORDER, right: CARD_BORDER };
const CARD_MARGINS = { top: 160, bottom: 160, left: 200, right: 200 };

export function taskBlock(t: WorksheetTask, index: number, includeAnswers: boolean, copy: WorksheetCopy, language?: "ru" | "kz"): (Paragraph | Table)[] {
  // Карточка задания: баннер + тело + критерии в рамке с отступами.
  const inner: (Paragraph | Table)[] = [taskBanner(index, t, copy, language)];

  // If task has image, put it in a two-column table if appropriate, else just stack
  const bodyItems = taskBody(t, index, copy);
  if (t.imageBase64) {
    // Квадратная рамка 220×220: иллюстрации генерируются квадратными, и
    // растягивание до 240×180 искажало пропорции — лица и предметы
    // вытягивались по горизонтали.
    const img = imageParagraph(t, 220, 220);
    if (img) {
      inner.push(
        new Table({
          width: FULL_WIDTH,
          borders: NO_BORDERS,
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 70, type: WidthType.PERCENTAGE },
                  children: bodyItems,
                }),
                new TableCell({
                  width: { size: 30, type: WidthType.PERCENTAGE },
                  children: [img],
                }),
              ],
            }),
          ],
        }),
      );
    } else {
      inner.push(...bodyItems);
    }
  } else {
    inner.push(...bodyItems);
  }

  // Критерий + дескриптор под заданием (мелким, как в эталоне) —
  // дублируются в сводной таблице в конце. В ученической версии скрываем.
  if (includeAnswers) inner.push(...descriptorLines(t, copy));

  return [
    new Table({
      width: FULL_WIDTH,
      rows: [
        new TableRow({
          // Карточка задания не разрывается между страницами. Без этого
          // условия длинное задание (например, «Разбери кейс» с облаком или
          // таблицей на 8 строк) разрывалось пополам: условие на одной
          // странице, место для ответа — на следующей.
          cantSplit: true,
          children: [
            new TableCell({
              borders: CARD_BORDERS,
              margins: CARD_MARGINS,
              children: inner,
            }),
          ],
        }),
      ],
    }),
  ];
}

/** Голубой баннер заголовка задания: «Задание N. Тип (X б.)». */
function taskBanner(index: number, t: WorksheetTask, copy: WorksheetCopy, language?: "ru" | "kz"): Paragraph {
  return new Paragraph({
    shading: { type: ShadingType.CLEAR, fill: LIGHT_BLUE },
    spacing: { before: 120, after: 100 },
    children: [
      new TextRun({ text: `${copy.task} ${index}. ${worksheetTypeLabel(t.type, language ?? "ru")} (${t.points} ${copy.points})`, bold: true, color: NAVY, size: 22 }),
    ],
  });
}

const SVG_FALLBACK_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIAAAUAAeImBZsAAAAASUVORK5CYII=",
  "base64",
);

export function buildDocxImageRun(
  data: Buffer,
  mime: string | undefined,
  width: number,
  height: number,
  alt?: string,
): ImageRun {
  const altText = alt ? { title: alt, description: alt, name: alt } : undefined;
  if (mime === "image/svg+xml") {
    return new ImageRun({
      type: "svg",
      data,
      fallback: { type: "png", data: SVG_FALLBACK_PNG },
      transformation: { width, height },
      altText,
    });
  }
  return new ImageRun({
    data,
    transformation: { width, height },
    type: mime === "image/png" ? "png" : "jpg",
    altText,
  });
}

function imageParagraph(t: WorksheetTask, width: number, height: number): Paragraph | null {
  const base64 = t.imageBase64;
  if (!base64) return null;
  try {
    return new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [buildDocxImageRun(Buffer.from(base64, "base64"), t.imageMime, width, height, t.imageAlt)],
    });
  } catch {
    return null; // повреждённая картинка не должна ломать лист
  }
}

// ---------- Тела заданий ----------

function taskBody(t: WorksheetTask, index: number, copy: WorksheetCopy): (Paragraph | Table)[] {
  switch (t.type) {
    case "open":
      // Пронумерованные линии вместо пустых прочерков: ученику проще
      // соотнести ответ с вопросом, учителю — проверять.
      return [...promptParagraphs(t.prompt, index, t), ...numberedWriteLines(5)];
    case "fill":
      return [...promptParagraphs(t.prompt, index, t), writeLine(), writeLine()];
    case "fill_bank":
      return [...promptParagraphs(t.prompt, index, t), wordBankBox(t.wordBank ?? [], copy), writeLine(), writeLine()];
    case "sort":
      return [...promptParagraphs(t.prompt, index, t), sortItemsBox(t.items ?? [], copy), sortTable(t.groups, t.items ?? [], copy)];
    case "checklist":
      return [
        ...promptParagraphs(t.prompt, index, t),
        ...checklistParagraphs(t.options ?? []),
        ...numberedWriteLines(2),
      ];
    case "case_study":
      return [...promptParagraphs(t.prompt, index, t), caseCloud(t.situation ?? "", copy), writeLine(`${copy.problem}:`), writeLine(`${copy.solution}:`), writeLine(`${copy.why}:`)];
    case "multiple_choice":
      return [
        ...promptParagraphs(t.prompt, index, t),
        ...(t.options ?? []).map(
          (option, i) =>
            new Paragraph({
              spacing: { after: 40 },
              children: [new TextRun({ text: `☐ ${optionLetter(i)}) ${option}` })],
            }),
        ),
      ];
    case "true_false":
      return [...promptParagraphs(t.prompt, index, t), p(`☐ ${copy.trueLabel}        ☐ ${copy.falseLabel}`)];
    case "match":
      return [...promptParagraphs(t.prompt, index, t), p(`${copy.match}:`, { italics: true }), matchTable(t.options ?? [], t.pairs ?? [], copy)];
    case "table_fix":
      return [...promptParagraphs(t.prompt, index, t), tableFixBodyInner(t, copy)];
    case "compare":
      return [...promptParagraphs(t.prompt, index, t), compareTable(t)];
    case "scenario_fix":
      return [...promptParagraphs(t.prompt, index, t), scenarioTable(t, copy)];
    case "choice_buttons":
      return [...promptParagraphs(t.prompt, index, t), choiceButtons(t.choices ?? []), writeLine(`${copy.answer}:`)];
    case "reflection":
      return [...promptParagraphs(t.prompt, index, t), reflectionTable(t.reflectionOptions ?? [], copy)];
    case "interactive":
      return [
        ...promptParagraphs(t.prompt, index, t),
        new Table({
          width: FULL_WIDTH,
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  borders: THIN_BORDERS,
                  margins: CELL_MARGINS,
                  width: { size: 28, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [new TextRun({ text: copy.qr, bold: true, size: 20, color: NAVY })],
                    }),
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [new TextRun({ text: t.link ? copy.scan : copy.teacherAdds, size: 16, color: MUTED })],
                    }),
                  ],
                }),
                new TableCell({
                  borders: THIN_BORDERS,
                  margins: CELL_MARGINS,
                  width: { size: 72, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: t.link ? `${copy.link}: ${t.link}` : `${copy.link}: ___________________________ ${copy.teacherAdds}`, bold: Boolean(t.link), size: 18, color: NAVY })],
                    }),
                    new Paragraph({
                      spacing: { before: 120 },
                      border: { bottom: { style: BorderStyle.DASHED, size: 6, color: "808080", space: 2 } },
                      children: [new TextRun({ text: copy.myResult, size: 20, color: MUTED })],
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ];
    case "creative":
      return [...promptParagraphs(t.prompt, index, t), writeLine(), writeLine(), writeLine()];
    case "word_search":
      return [...promptParagraphs(t.prompt, index, t), wordSearchGrid(t.searchWords ?? []), writeLine(`${copy.findWords}:`)];
    case "ordering":
      return [...promptParagraphs(t.prompt, index, t), orderingList(t.orderItems ?? []), writeLine(), writeLine()];
    case "odd_one_out":
      return [...promptParagraphs(t.prompt, index, t), oddOneOutItems(t.oddItems ?? []), writeLine(copy.error === "Қате" ? "Қай элемент артық? Неліктен?" : "Какой элемент лишний? Почему?")];
    case "categorize":
      return [...promptParagraphs(t.prompt, index, t), categorizeTable(t.categories ?? [], t.categoryItems ?? []), writeLine(), writeLine()];
  }
}

/** Текст задания построчно: переносы строк из AI печатаются как отдельные абзацы. */
function promptParagraphs(text: string, index: number, t: WorksheetTask): Paragraph[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
  if (lines.length === 0) return [];
  // Баннер «Задание N. Тип (баллы)» уже напечатан в taskBlock — здесь только текст.
  void index;
  void t;
  return lines.map((line, i) => {
    const children: TextRun[] = [];
    if (i === 0) {
      children.push(new TextRun({ text: line, bold: true, size: 24 }));
    } else {
      children.push(new TextRun({ text: line, size: 22 }));
    }
    return new Paragraph({
      spacing: { after: 80 },
      children,
    });
  });
}

/** Блок «Ответы для учителя» — ключи к заданиям с баллами. */
function teacherAnswersBlock(lines: string[]): (Paragraph | Table)[] {
  // Заголовка «Ответы для учителя» здесь нет: он уже напечатан в
  // buildWorksheet строкой выше. Раньше он выводился дважды подряд, и
  // учитель, открывая документ с ключами, видел дублирующий заголовок.
  return [
    new Table({
      width: FULL_WIDTH,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              borders: THIN_BORDERS,
              shading: { type: ShadingType.CLEAR, fill: GRADING_GREY },
              margins: CELL_MARGINS,
              children: lines.map(
                (line) => new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: line, size: 18 })] }),
              ),
            }),
          ],
        }),
      ],
    }),
  ];
}

function descriptorLines(t: WorksheetTask, copy: WorksheetCopy): Paragraph[] {
  return [
    new Paragraph({
      spacing: { before: 60 },
      children: [new TextRun({ text: `${copy.criterion}: ${t.criterion}`, size: 16, italics: true, color: MUTED })],
    }),
    new Paragraph({
      children: [new TextRun({ text: `${copy.descriptor}: ${t.descriptor}`, size: 16, italics: true, color: MUTED })],
    }),
  ];
}

function descriptorTable(w: Worksheet, copy: WorksheetCopy): Table {
  const rows = [
    new TableRow({ children: [headCell(copy.task, HEADER_BLUE, "FFFFFF"), headCell(copy.criterion, HEADER_BLUE, "FFFFFF"), headCell(copy.descriptor, HEADER_BLUE, "FFFFFF"), headCell(copy.points, HEADER_BLUE, "FFFFFF")] }),
    ...w.tasks.map(
      (task, index) =>
        new TableRow({ children: [cell(`${copy.task} ${index + 1}`), cell(task.criterion), cell(task.descriptor), cell(String(task.points))] }),
    ),
    new TableRow({
      children: [
        cell(copy.total, { bold: true }),
        cell(""),
        cell(""),
        cell(String(w.tasks.reduce((sum, task) => sum + task.points, 0)), { bold: true }),
      ],
    }),
  ];
  return new Table({ rows, width: FULL_WIDTH });
}
