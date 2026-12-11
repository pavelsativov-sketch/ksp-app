/** Кроссворд в Word: сетка, вопросы и ответы для учителя. */
import { AlignmentType, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import type { Crossword } from "./types";
import { FULL_WIDTH, NAVY, NO_BORDERS, THIN_BORDERS, heading, p, spacer, worksheetCopy } from "./docx-theme";

export function buildCrossword(c: Crossword, includeAnswers = true): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = [];
  const copy = worksheetCopy(c.language);
  out.push(heading(c.title));
  if (c.intro) out.push(p(c.intro));
  out.push(spacer());

  if (c.grid.length > 0) {
    // numbers map for quick lookup
    const numAt = new Map<string, number>();
    for (const n of c.numbers) numAt.set(`${n.row},${n.col}`, n.number);

    // Ширина сетки считается от полосы набора, а не задаётся константой.
    // Раньше ячейка была фиксированной 600 DXA: при 29 колонках таблица
    // разъезжалась за поле набора, и Word либо обрезал её, либо уносил на
    // следующую страницу пополам. Теперь доля колонки в процентах всегда
    // даёт ровно 100% ширины полосы.
    const cols = c.grid[0].length;
    const cellPct = Math.max(2, Math.floor(100 / Math.max(1, cols)));
    const cellWidth = { size: cellPct, type: WidthType.PERCENTAGE } as const;

    const rows: TableRow[] = [];
    for (let r = 0; r < c.grid.length; r++) {
      const cells: TableCell[] = [];
      for (let cIdx = 0; cIdx < c.grid[0].length; cIdx++) {
        const ch = c.grid[r][cIdx];
        const num = numAt.get(`${r},${cIdx}`);
        if (ch === null) {
          cells.push(
            new TableCell({
              width: cellWidth,
              borders: NO_BORDERS,
              shading: { fill: "FFFFFF", type: ShadingType.CLEAR, color: "auto" },
              children: [new Paragraph("")],
            }),
          );
        } else {
          cells.push(
            new TableCell({
              borders: THIN_BORDERS,
              width: cellWidth,
              children: [
                new Paragraph({
                  alignment: AlignmentType.LEFT,
                  children: num
                    ? [new TextRun({ text: String(num), size: 14, superScript: true })]
                    : [new TextRun({ text: " " })],
                }),
              ],
            }),
          );
        }
      }
      // Строка сетки не должна разрываться: половина кроссворда на одной
      // странице и половина на другой делают задание нерешаемым.
      rows.push(
        new TableRow({ children: cells, height: { value: 600, rule: "atLeast" }, cantSplit: true }),
      );
    }
    out.push(new Table({ rows, width: FULL_WIDTH }));
    out.push(spacer());
  }

  // Подсказки
  const across = c.placed.filter((x) => x.direction === "across");
  const down = c.placed.filter((x) => x.direction === "down");
  if (across.length) {
    out.push(p(`${copy.across}:`, { bold: true }));
    for (const w of across) out.push(p(`${w.number}. ${w.clue}`));
  }
  if (down.length) {
    out.push(p(`${copy.down}:`, { bold: true }));
    for (const w of down) out.push(p(`${w.number}. ${w.clue}`));
  }
  if (c.unplaced.length) {
    out.push(spacer());
    out.push(p(`${copy.extraWords}:`, { italics: true }));
    for (const w of c.unplaced) out.push(p(`• ${w.clue} — (${w.word.length} букв)`));
  }
  if (includeAnswers && c.placed.length) {
    out.push(new Paragraph({ pageBreakBefore: true }));
    out.push(p(copy.answers, { bold: true, color: NAVY, size: 24 }));
    for (const w of c.placed) out.push(p(`${w.number}. ${w.word} — ${w.clue}`));
  }
  return out;
}

// ---------- Новые типы заданий ----------
