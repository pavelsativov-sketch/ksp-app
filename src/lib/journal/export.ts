/** Экспорт электронного журнала: CSV и печатный Word (.docx). */
import { AlignmentType, BorderStyle, Document, HeadingLevel, PageOrientation, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import { formatGenderShort, formatSubgroupLabel } from "@/lib/bilimclass-sync";
import { escapeCsvValue } from "@/lib/gradebook";
import { ATTENDANCE_CODES, type JournalEntryView, type JournalState } from "./types";

function cellText(entry: JournalEntryView | undefined, lang: "ru" | "kz" = "ru"): string {
  if (!entry) return "";
  if (typeof entry.score === "number") return String(entry.score);
  if (entry.attendance) return ATTENDANCE_CODES[entry.attendance][lang];
  return "";
}

/** Экспорт электронного журнала в CSV (с защитой от формул Excel). */
export function exportJournalToCsv(
  state: JournalState,
  meta: { className?: string; subject?: string; lang?: "ru" | "kz" } = {},
): string {
  const lang = meta.lang ?? "ru";
  const dates = state.dates;
  const entryMap = new Map<string, JournalEntryView>();
  for (const e of state.entries) {
    entryMap.set(`${e.studentId}:${e.date}`, e);
  }

  const headers =
    lang === "kz"
      ? [
          "№",
          "Оқушының аты-жөні",
          "Сынып",
          "Топша",
          "Жынысы",
          ...dates,
          "Орташа балл (10)",
          "Сапа %",
          "Қатысты",
          "ДС (дәлелді)",
          "ДЖ (дәлелсіз)",
          "А (ауру)",
        ]
      : [
          "№",
          "ФИО ученика",
          "Класс",
          "Подгруппа",
          "Пол",
          ...dates,
          "Ср. балл (из 10)",
          "% качества",
          "Присутствовал",
          "УП (уваж.)",
          "НП (неуваж.)",
          "Б (болезнь)",
        ];

  const lines = [headers.map(escapeCsvValue).join(",")];
  state.students.forEach((st, idx) => {
    const dateCells = dates.map((d) => cellText(entryMap.get(`${st.id}:${d}`), lang));
    lines.push(
      [
        idx + 1,
        st.fullName,
        st.className,
        formatSubgroupLabel(st.subgroup ?? null, lang) || "—",
        formatGenderShort(st.gender ?? null, lang),
        ...dateCells,
        st.averageScore ?? "—",
        st.qualityPercent !== null ? `${st.qualityPercent}%` : "—",
        st.presentCount ?? 0,
        st.excusedCount,
        st.unexcusedCount,
        st.sickCount,
      ]
        .map(escapeCsvValue)
        .join(","),
    );
  });

  return "\uFEFF" + lines.join("\n");
}

/** Экспорт электронного журнала в официальный печатный документ Word (.docx, альбомная ориентация). */
export async function buildJournalDocx(
  state: JournalState,
  meta: { className?: string; subject?: string; teacherName?: string | null; lang?: "ru" | "kz" } = {},
): Promise<Buffer> {
  const lang = meta.lang ?? "ru";
  const dates = state.dates.slice(-14); // последние 14 дат для читаемости на листе A4
  const entryMap = new Map<string, JournalEntryView>();
  for (const e of state.entries) {
    entryMap.set(`${e.studentId}:${e.date}`, e);
  }

  const BORDER = { style: BorderStyle.SINGLE, size: 4, color: "94A3B8" };
  const BORDERS = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };

  const headerCells = [
    "#",
    lang === "kz" ? "Оқушының аты-жөні" : "ФИО ученика",
    ...dates.map((d) => d.slice(5)), // MM-DD
    lang === "kz" ? "Орт." : "Ср.",
    lang === "kz" ? "Сапа" : "Кач.",
    lang === "kz" ? "ДС/ДЖ/А" : "УП/НП/Б",
  ].map(
    (label) =>
      new TableCell({
        borders: BORDERS,
        shading: { type: ShadingType.CLEAR, fill: "1E3A8A" },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: label, bold: true, size: 18, color: "FFFFFF" })],
          }),
        ],
      }),
  );

  const bodyRows = state.students.map((st, idx) => {
    const rowValues = [
      String(idx + 1),
      st.fullName,
      ...dates.map((d) => cellText(entryMap.get(`${st.id}:${d}`), lang) || "·"),
      st.averageScore !== null ? String(st.averageScore) : "—",
      st.qualityPercent !== null ? `${st.qualityPercent}%` : "—",
      `${st.excusedCount}/${st.unexcusedCount}/${st.sickCount}`,
    ];
    return new TableRow({
      children: rowValues.map((val, colIdx) =>
        new TableCell({
          borders: BORDERS,
          children: [
            new Paragraph({
              alignment: colIdx === 1 ? AlignmentType.LEFT : AlignmentType.CENTER,
              children: [new TextRun({ text: val, size: 18, bold: colIdx === 1 })],
            }),
          ],
        }),
      ),
    });
  });

  const title =
    lang === "kz"
      ? `Электрондық журнал — ${meta.className || "Барлық сыныптар"} (${meta.subject || "Пән"})`
      : `Электронный журнал — ${meta.className || "Все классы"} (${meta.subject || "Предмет"})`;

  const legend =
    lang === "kz"
      ? "Шкала: 1–10 балл (ҚБ). Қатысу белгілері: ДС — дәлелді себеп, ДЖ — дәлелсіз себеп, А — ауруына байланысты."
      : "Шкала ФО: 1–10 баллов. Отметки посещаемости: УП — уважительная причина, НП — неуважительная причина, Б — по болезни.";

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.LANDSCAPE },
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            children: [new TextRun({ text: title, bold: true, size: 28, color: "1E3A8A" })],
          }),
          ...(meta.teacherName
            ? [
                new Paragraph({
                  spacing: { after: 120 },
                  children: [
                    new TextRun({
                      text: `${lang === "kz" ? "Педагог" : "Педагог"}: ${meta.teacherName}`,
                      size: 20,
                      color: "475569",
                    }),
                  ],
                }),
              ]
            : []),
          new Paragraph({
            spacing: { after: 180 },
            children: [new TextRun({ text: legend, italics: true, size: 18, color: "475569" })],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [new TableRow({ children: headerCells }), ...bodyRows],
          }),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}
