/** Общее для Word-материалов: цвета эталона РК, рамки, подписи листа и мелкие абзацы. */
import { AlignmentType, BorderStyle, HeadingLevel, Paragraph, ShadingType, TableCell, TextRun, WidthType } from "docx";

/* ---------- Эталон РК: цветовая схема ---------- */
// Дизайн повторяет эталонный рабочий лист: голубые баннеры «Задание №N»,
// таблицы с тёмно-синей рамкой и цветной шапкой, персиковое облако-сценарий,
// кнопки-варианты ответа, блок «Ответы для учителя», рефлексия-смайлики.

export const NAVY = "2B2D83"; // тёмно-синяя рамка и акцентный текст
export const LIGHT_BLUE = "C9E7F5"; // голубой баннер «Задание №N»
export const HEADER_BLUE = "3D6DB5"; // синяя шапка таблицы
export const HEADER_GREY = "D9D9D9"; // серая шапка «Что сделано неправильно?»
export const CLOUD_PEACH = "F6C89F"; // персиковое облако-сценарий
export const BTN_BLUE = "3D6DB5"; // залитые кнопки-варианты
export const WORD_BANK_GOLD = "FFF2CC"; // плашка «Слова для справок»
export const GRADING_GREY = "E8EAF0"; // плашка ответов/дескрипторов
export const REFLECT_GREEN = "E2EFDA"; // рефлексия «всё понял»
export const REFLECT_BLUE = "DEEBF7"; // рефлексия «есть сомнения»
export const REFLECT_RED = "FBE4E4"; // рефлексия «нужна помощь»
export const MUTED = "595959";

const NAVY_BORDER = { style: BorderStyle.SINGLE, size: 12, color: NAVY };
export const NAVY_BORDERS = { top: NAVY_BORDER, bottom: NAVY_BORDER, left: NAVY_BORDER, right: NAVY_BORDER };
const THIN_BORDER = { style: BorderStyle.SINGLE, size: 4, color: "666666" };
export const THIN_BORDERS = { top: THIN_BORDER, bottom: THIN_BORDER, left: THIN_BORDER, right: THIN_BORDER };
export const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
};
export const CELL_MARGINS = { top: 100, bottom: 100, left: 160, right: 160 };
export const FULL_WIDTH = { size: 100, type: WidthType.PERCENTAGE };

export type WorksheetCopy = {
  task: string; points: string; studentLine: string; answers: string; descriptors: string;
  criterion: string; descriptor: string; total: string; wordBank: string; caseLabel: string;
  problem: string; solution: string; why: string; trueLabel: string; falseLabel: string;
  match: string; term: string; definition: string; error: string; correction: string;
  imageFailure: string; cutNote: string; across: string; down: string; extraWords: string;
  answer: string; findWords: string; qr: string; scan: string; teacherAdds: string; link: string; myResult: string;
  memo: string; example: string; selfCheck: string;
};

export function worksheetCopy(language: "ru" | "kz" | undefined): WorksheetCopy {
  if (language === "kz") return {
    task: "Тапсырма", points: "б.", studentLine: "Оқушының аты-жөні: ____ Сынып: ____ Күні: ____",
    answers: "Мұғалімге арналған жауаптар", descriptors: "Дескрипторлар мен баллдар",
    criterion: "Бағалау критерийі", descriptor: "Дескриптор", total: "Барлығы",
    wordBank: "Таратылатын сөздер", caseLabel: "Жағдаят", problem: "Мәселе",
    solution: "Шешім", why: "Неліктен іске асады", trueLabel: "Дұрыс", falseLabel: "Бұрыс",
    match: "Сәйкестендіріңіз", term: "Термин", definition: "Анықтама",
    error: "Қате", correction: "Түзету",
    imageFailure: "Ескерту: ЖИ иллюстрациялары сұралды, бірақ кескіндер сервисі уақытша қолжетімсіз. Карточкалар суретсіз басып шығарылды.",
    cutNote: "Сызық бойымен қиып, ортасынан бүктеңіз. Бір бетінде термин, екінші бетінде анықтама.",
    across: "Көлденеңінен", down: "Тігінен", extraWords: "Қосымша сөздер (торға кірмеді)",
    answer: "Жауап", findWords: "Сөздерді тап", qr: "QR-код", scan: "сканерлеңіз", teacherAdds: "(мұғалім енгізеді)", link: "Сілтеме", myResult: "Менің нәтижем:",
    memo: "КАРТОЧКА", example: "Мысал", selfCheck: "Өзіңді тексер",
  };
  return {
    task: "Задание", points: "б.", studentLine: "ФИО ученика: ____ Класс: ____ Дата: ____",
    answers: "Ответы для учителя", descriptors: "Дескрипторы и баллы",
    criterion: "Критерий оценивания", descriptor: "Дескриптор", total: "Итого",
    wordBank: "Слова для распределения", caseLabel: "Кейс", problem: "Проблема",
    solution: "Решение", why: "Почему сработает", trueLabel: "Верно", falseLabel: "Неверно",
    match: "Соедините пары", term: "Термин", definition: "Определение",
    error: "Ошибка", correction: "Исправление",
    imageFailure: "Примечание: ИИ-иллюстрации запрошены, но сервис изображений временно недоступен — карточки напечатаны без рисунков.",
    cutNote: "Разрежьте по линиям, согните по середине. С одной стороны — термин, с другой — определение.",
    across: "По горизонтали", down: "По вертикали", extraWords: "Дополнительные слова (не вошли в сетку)",
    answer: "Ответ", findWords: "Найди слова", qr: "QR-код", scan: "сканируй", teacherAdds: "(вставит учитель)", link: "Ссылка", myResult: "Мой результат:",
    memo: "КАРТОЧКА", example: "Пример", selfCheck: "Проверь себя",
  };
}

export function headCell(text: string, fill: string, color = NAVY): TableCell {
  return new TableCell({
    borders: NAVY_BORDERS,
    shading: { type: ShadingType.CLEAR, fill },
    margins: CELL_MARGINS,
    children: [
      new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text, bold: true, color })] }),
    ],
  });
}

export function cell(text: string, opts?: { bold?: boolean }): TableCell {
  return new TableCell({
    borders: NAVY_BORDERS,
    margins: CELL_MARGINS,
    children: [new Paragraph({ children: [new TextRun({ text, bold: opts?.bold })] })],
  });
}

// ---------- Flashcards ----------

export function p(text: string, opts?: { bold?: boolean; italics?: boolean; color?: string; size?: number }): Paragraph {
  return new Paragraph({
    children: [new TextRun({ text, bold: opts?.bold, italics: opts?.italics, color: opts?.color, size: opts?.size })],
  });
}

export function heading(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    alignment: AlignmentType.CENTER,
    children: [new TextRun({ text, bold: true })],
  });
}

export function spacer(): Paragraph {
  return new Paragraph({ children: [new TextRun({ text: "" })] });
}
