import type PptxGenJS from "pptxgenjs";

/** Общий низ слайда для обеих презентаций (КСП и конструктор): номер слайда. */

export const FOOTER_FONT_SIZE = 10;

type Box = { x: number; y: number; w: number; h: number };

export function addSlideNumber(slide: PptxGenJS.Slide, index: number, total: number, box: Box, color: string): void {
  slide.addText(`${index + 1} / ${total}`, { ...box, fontSize: FOOTER_FONT_SIZE, color, align: "right" });
}
