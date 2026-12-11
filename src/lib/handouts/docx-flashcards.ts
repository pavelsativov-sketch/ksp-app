/** Карточки-памятки в Word: цветные карточки по две в ряд. */
import { AlignmentType, BorderStyle, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import type { Flashcard, FlashcardSet } from "./types";
import { CELL_MARGINS, FULL_WIDTH, MUTED, NAVY, WorksheetCopy, cell, p, spacer, worksheetCopy } from "./docx-theme";
import { buildDocxImageRun, imageFailureNote } from "./docx-worksheet";

/* ---------- Палитра карточек-памяток ---------- */
// Четыре схемы оформления — те же, что в предпросмотре. Раньше DOCX был
// полностью серым, хотя на экране карточки выглядели цветными: учитель
// видел в превью одно, а печатал другое. Теперь цвета перенесены в печать,
// чтобы комплект памяток был действительно красочным, а не серым.
const FLASHCARD_SCHEMES: { border: string; banner: string; band: string }[] = [
  { border: "2B6CB0", banner: "DEEBF7", band: "EBF4FF" }, // синий
  { border: "2F855A", banner: "E2EFDA", band: "EDFBF1" }, // зелёный
  { border: "B7791F", banner: "FFF2CC", band: "FFFAEB" }, // янтарный
  { border: "9B2C2C", banner: "FBE4E4", band: "FEF2F2" }, // терракотовый
];

export function buildFlashcards(f: FlashcardSet): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = [];
  const copy = worksheetCopy(f.language);
  out.push(flashcardTitle(f.title, f.language));
  if (f.intro) out.push(p(f.intro, { color: MUTED }));
  if (f.imagesFailed) out.push(imageFailureNote(copy));
  out.push(spacer());

  // 2 колонки × N строк. Каждая ячейка — одна карточка.
  const rows: TableRow[] = [];
  for (let i = 0; i < f.cards.length; i += 2) {
    const left = f.cards[i];
    const right = f.cards[i + 1];
    rows.push(
      new TableRow({
        children: [
          flashCell(left, copy, i, FLASHCARD_SCHEMES[i % FLASHCARD_SCHEMES.length]),
          flashCell(right, copy, i + 1, FLASHCARD_SCHEMES[(i + 1) % FLASHCARD_SCHEMES.length]),
        ],
        height: { value: 2400, rule: "atLeast" },
        // Карточка не должна разрываться между страницами: разрезанная
        // пополам памятка нечитаема и не вырезается ножницами по линии.
        cantSplit: true,
      }),
    );
  }
  out.push(new Table({ rows, width: FULL_WIDTH }));
  out.push(spacer());
  out.push(p(copy.cutNote, { italics: true, color: MUTED }));
  return out;
}

/**
 * Заголовок комплекта памяток.
 *
 * Отдельная функция, потому что у памяток и кроссвордов заголовок был
 * пустым абзацем без размера и цвета — в отличие от рабочего листа. Два
 * материала выглядели как черновики рядом с оформленным листом.
 */
function flashcardTitle(title: string, language: "ru" | "kz" | undefined): Paragraph {
  const label = language === "kz" ? "КАРТОЧКАЛАР" : "КАРТОЧКИ В ТЕТРАДЬ";
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 120 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: NAVY, space: 6 } },
    children: [
      new TextRun({ text: label, bold: true, size: 16, color: NAVY, characterSpacing: 60 }),
      new TextRun({ break: 1 }),
      new TextRun({ text: title, bold: true, size: 30, color: NAVY }),
    ],
  });
}

function flashCell(
  card: Flashcard | undefined,
  copy: WorksheetCopy,
  index: number,
  scheme: { border: string; banner: string; band: string },
): TableCell {
  if (!card) return cell("");
  const children: Paragraph[] = [];
  const base64 = card.imageBase64;
  if (base64) {
    try {
      const data = Buffer.from(base64, "base64");
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 80 },
          children: [
            buildDocxImageRun(data, card.imageMime, 128, 128, card.imageAlt),
          ],
        }),
      );
    } catch {
      // Битая картинка не должна ронять весь комплект: карточка печатается
      // без иллюстрации. Учитель увидит пропуск в предпросмотре заранее.
    }
  }
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      shading: { fill: scheme.banner, type: ShadingType.CLEAR, color: "auto" },
      children: [
        new TextRun({
          text: `${copy.memo} ${String(index + 1).padStart(2, "0")}`,
          bold: true,
          size: 16,
          color: scheme.border,
          characterSpacing: 40,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 80, after: 80 },
      children: [new TextRun({ text: card.front, bold: true, size: 28, color: scheme.border })],
    }),
    new Paragraph({
      spacing: { after: 100 },
      shading: { fill: scheme.band, type: ShadingType.CLEAR, color: "auto" },
      children: [new TextRun({ text: card.back, size: 18 })],
    }),
  );
  if (card.example) {
    children.push(new Paragraph({
      spacing: { before: 40, after: 70 },
      children: [
        new TextRun({ text: `${copy.example}: `, bold: true, size: 16, color: scheme.border }),
        new TextRun({ text: card.example, size: 16 }),
      ],
    }));
  }
  if (card.checkQuestion) {
    children.push(new Paragraph({
      border: { top: { style: BorderStyle.DASHED, size: 4, color: scheme.border, space: 3 } },
      children: [
        new TextRun({ text: `✦ ${copy.selfCheck}: `, bold: true, size: 16, color: scheme.border }),
        new TextRun({ text: card.checkQuestion, size: 16 }),
      ],
    }));
  }
  return new TableCell({
    // Цветная рамка по схеме карточки: набор из 4 схем читается как серия
    // разных карточек, а не как серый прямоугольник.
    borders: {
      top: { style: BorderStyle.SINGLE, size: 12, color: scheme.border },
      bottom: { style: BorderStyle.SINGLE, size: 12, color: scheme.border },
      left: { style: BorderStyle.SINGLE, size: 12, color: scheme.border },
      right: { style: BorderStyle.SINGLE, size: 12, color: scheme.border },
    },
    width: { size: 50, type: WidthType.PERCENTAGE },
    margins: CELL_MARGINS,
    children,
  });
}

// ---------- Crossword ----------
