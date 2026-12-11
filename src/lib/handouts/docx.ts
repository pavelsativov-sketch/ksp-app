/**
 * Word-файлы раздаточных материалов. Сборка по видам — в docx-worksheet,
 * docx-flashcards и docx-crossword; здесь упаковка, шапка и подвал.
 */
import { AlignmentType, Document, Footer, Header, Packer, Paragraph, Table, TextRun, PageNumber } from "docx";
import type { Handout } from "./types";
import { MUTED, NAVY } from "./docx-theme";
import { buildFlashcards } from "./docx-flashcards";
import { buildCrossword } from "./docx-crossword";
import { buildWorksheet } from "./docx-worksheet";

export interface HandoutDocxOptions {
  language?: "ru" | "kz";
  includeAnswers?: boolean;
  schoolName?: string;
  teacherName?: string;
  showPageNumbers?: boolean;
  showHeader?: boolean;
  showFooter?: boolean;
}

export async function buildHandoutDocx(h: Handout, options: HandoutDocxOptions = {}): Promise<Buffer> {
  return packChildren(handoutChildren(h, options.includeAnswers !== false), { ...options, language: h.language });
}

/**
 * Объединённый документ «Рабочий лист + Памятки»: задания, затем
 * памятки-карточки с новой страницы. Один файл для скачивания и печати.
 */
export async function buildCombinedDocx(
  parts: Handout[],
  options: { includeAnswers?: boolean } = {},
): Promise<Buffer> {
  const children: (Paragraph | Table)[] = [];
  parts.forEach((part, i) => {
    if (i > 0) children.push(new Paragraph({ pageBreakBefore: true }));
    children.push(...handoutChildren(part, options.includeAnswers !== false));
  });
  const language = parts.length > 0 && parts.every((part) => part.language === "kz") ? "kz" : "ru";
  return packChildren(children, { ...options, language });
}

function handoutChildren(h: Handout, includeAnswers = true): (Paragraph | Table)[] {
  return h.kind === "worksheet"
    ? buildWorksheet(h, includeAnswers)
    : h.kind === "flashcards"
      ? buildFlashcards(h)
      : buildCrossword(h, includeAnswers);
}

async function packChildren(
  children: (Paragraph | Table)[],
  options: HandoutDocxOptions,
): Promise<Buffer> {
  const headers: Header[] = [];

  if (options.showHeader !== false) {
    const header = buildHandoutHeader(options.schoolName, options.teacherName, options.language);
    if (header) headers.push(header);
  }

  const footerParagraphs: Paragraph[] = [];
  if (options.showFooter !== false) {
    footerParagraphs.push(...buildHandoutFooterParagraphs(options.showPageNumbers !== false, options.language));
  }
  const footers: Footer[] = footerParagraphs.length > 0 ? [new Footer({ children: footerParagraphs })] : [];

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 720, right: 720 }, // 1.27 cm
          },
        },
        ...(headers.length > 0 ? { headers: { default: headers[0] } } : {}),
        ...(footers.length > 0 ? { footers: { default: footers[0] } } : {}),
        children,
      },
    ],
  });
  return await Packer.toBuffer(doc);
}

/**
 * Шапка документа с названием школы и именем учителя.
 *
 * Возвращает `undefined`, если данных нет: пустой Header всё равно попадает
 * в `word/header1.xml` и резервирует место в полях страницы (`w:header`).
 */
function buildHandoutHeader(schoolName?: string, teacherName?: string, language?: "ru" | "kz"): Header | undefined {
  const children: Paragraph[] = [];
  if (schoolName) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: schoolName, bold: true, size: 20, color: NAVY })],
    }));
  }
  if (teacherName) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: `${language === "kz" ? "Мұғалім" : "Учитель"}: ${teacherName}`, size: 18, color: MUTED })],
    }));
  }
  if (children.length === 0) return undefined;
  return new Header({ children });
}

/** Абзацы подвала с номерами страниц. */
function buildHandoutFooterParagraphs(showPageNumbers: boolean, language?: "ru" | "kz"): Paragraph[] {
  const children: Paragraph[] = [];
  if (showPageNumbers) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({ text: language === "kz" ? "Бет " : "Страница ", size: 16, color: MUTED }),
        new TextRun({ children: [PageNumber.CURRENT], size: 16, color: MUTED }),
        new TextRun({ text: language === "kz" ? " / " : " из ", size: 16, color: MUTED }),
        new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: MUTED }),
      ],
    }));
  }
  return children;
}

// ---------- Worksheet: лист в стиле эталона (по PDF) ----------
