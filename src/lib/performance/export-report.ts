import type { CsvValue } from "@/lib/school-report-export";
import { classSummary, masteryByStudent, studentProfile, topicRanking } from "./engine";
import type { MasteryLevel, PerformanceRecord } from "./types";
import type { XlsxSheet } from "./xlsx";

/** Листы выгрузки (Excel/CSV) для класса или одного ученика. Только записи самого учителя. */
export type ExportLocale = "ru" | "kk";

const L = {
  ru: {
    summary: "Сводка", topics: "Темы", students: "Ученики", evidence: "Оценки",
    metric: "Показатель", value: "Значение", cls: "Класс", subject: "Предмет", all: "все",
    nStudents: "Учеников", nTopics: "Тем", nRecords: "Записей", avg: "Средний %", quality: "Качество знаний (≥70%), %",
    gapShare: "Доля учеников с пробелами (<50%), %", slope: "Динамика, п.п. в неделю", delta: "Изменение за период, п.п.",
    absences: "Пропуски без уважительной причины", student: "Ученик", overall: "Итог %", topic: "Тема", level: "Уровень",
    below: "Ниже 50%, учеников", belowShare: "Ниже 50%, доля %", first: "Первая дата", classAvg: "Среднее класса %",
    count: "Оценок", date: "Дата", kind: "Вид работы", pct: "%", source: "Источник", ref: "Ссылка на источник",
    levels: { gap: "пробел", attention: "на грани", ok: "норма", strong: "отлично" },
  },
  kk: {
    summary: "Жиынтық", topics: "Тақырыптар", students: "Оқушылар", evidence: "Бағалар",
    metric: "Көрсеткіш", value: "Мәні", cls: "Сынып", subject: "Пән", all: "барлығы",
    nStudents: "Оқушы", nTopics: "Тақырып", nRecords: "Жазба", avg: "Орташа %", quality: "Білім сапасы (≥70%), %",
    gapShare: "Олқылығы бар оқушылар (<50%), %", slope: "Динамика, аптасына т.б.", delta: "Кезеңдегі өзгеріс, т.б.",
    absences: "Себепсіз жіберілген сабақ", student: "Оқушы", overall: "Қорытынды %", topic: "Тақырып", level: "Деңгей",
    below: "50%-дан төмен, оқушы", belowShare: "50%-дан төмен, үлес %", first: "Алғашқы күн", classAvg: "Сынып орташасы %",
    count: "Баға саны", date: "Күні", kind: "Жұмыс түрі", pct: "%", source: "Дереккөз", ref: "Дереккөзге сілтеме",
    levels: { gap: "олқылық", attention: "шекте", ok: "қалыпты", strong: "өте жақсы" },
  },
} as const;

const lvl = (locale: ExportLocale, level: MasteryLevel) => L[locale].levels[level];

export interface ExportScope {
  className: string;
  subject?: string;
  studentKey?: string;
}

export function buildExportSheets(records: PerformanceRecord[], scope: ExportScope, locale: ExportLocale): XlsxSheet[] | null {
  const t = L[locale];
  const head: CsvValue[][] = [
    [t.metric, t.value],
    [t.cls, scope.className],
    [t.subject, scope.subject || t.all],
  ];

  if (scope.studentKey) {
    const p = studentProfile(records, scope.studentKey);
    if (!p) return null;
    return [
      {
        name: t.summary,
        rows: [
          ...head,
          [t.student, p.studentName],
          [t.overall, p.overall],
          [t.nTopics, p.topics.length],
          [t.slope, p.trend.slopePerWeek],
          [t.delta, p.trend.deltaPct],
          [t.absences, p.attendance.absent],
        ],
      },
      {
        name: t.topics,
        rows: [
          [t.topic, t.pct, t.level, t.classAvg, t.count, t.first],
          ...p.topics.map((x) => [x.topic, x.pct, lvl(locale, x.level), p.classTopicAvg[x.topic] ?? null, x.count, x.firstDate]),
        ],
      },
      {
        name: t.evidence,
        rows: [
          [t.date, t.topic, t.kind, t.pct, t.source, t.ref],
          ...p.topics.flatMap((x) => x.evidence).sort((a, b) => a.date.localeCompare(b.date)).map((e) => [e.date, e.topic, e.kind, e.scorePct, e.source, e.sourceRef ?? ""]),
        ],
      },
    ];
  }

  const s = classSummary(records);
  if (!s.records) return null;
  const ranking = topicRanking(records);
  const students = masteryByStudent(records);
  const topicOrder = [...ranking].sort((a, b) => a.firstDate.localeCompare(b.firstDate)).map((x) => x.topic);
  return [
    {
      name: t.summary,
      rows: [
        ...head,
        [t.nStudents, s.students],
        [t.nTopics, s.topics],
        [t.nRecords, s.records],
        [t.avg, s.avgPct],
        [t.quality, s.qualityShare],
        [t.gapShare, s.gapShare],
        [t.slope, s.trend.slopePerWeek],
        [t.delta, s.trend.deltaPct],
        [t.absences, s.attendance.absent],
      ],
    },
    {
      name: t.topics,
      rows: [
        [t.topic, t.avg, t.level, t.nStudents, t.below, t.belowShare, t.first],
        ...ranking.map((x) => [x.topic, x.avgPct, lvl(locale, x.level), x.studentsTotal, x.studentsBelowGap, x.shareBelowGap, x.firstDate]),
      ],
    },
    {
      name: t.students,
      rows: [
        [t.student, t.overall, ...topicOrder],
        ...students.map((st) => {
          const byTopic = new Map(st.topics.map((x) => [x.topic, x.pct]));
          return [st.studentName, st.overall, ...topicOrder.map((topic) => byTopic.get(topic) ?? null)];
        }),
      ],
    },
  ];
}

/** CSV: листы друг под другом, между ними пустая строка и название листа. */
export function sheetsToCsvRows(sheets: XlsxSheet[]): CsvValue[][] {
  return sheets.flatMap((sheet, i) => [...(i ? [[]] : []), [sheet.name], ...sheet.rows]);
}
