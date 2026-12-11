import { classSummary, topicRanking, trendOf } from "./engine";
import { DEFAULT_THRESHOLDS, type PerformanceRecord, type Thresholds } from "./types";
import { QUALITY_MIN_RATIO } from "@/lib/school/quality";

/**
 * Сводка для администрации школы: только агрегаты, без ФИО учеников.
 * Ключ ученика расширяем владельцем и классом: одинаковые ФИО в разных классах — разные люди.
 */
export interface SchoolCell {
  className: string;
  subject: string;
  /** Меньше MIN_CELL_STUDENTS учеников: проценты скрыты («мало данных»), чтобы не вычислить конкретного ребёнка. */
  lowData: boolean;
  avgPct: number | null;
  qualityShare: number | null;
  gapShare: number | null;
  students: number;
  records: number;
}

export interface SchoolHardTopic {
  subject: string;
  topic: string;
  avgPct: number;
  shareBelowGap: number;
  students: number;
}

export interface SchoolDecline {
  className: string;
  deltaPct: number;
  slopePerWeek: number;
  weeks: number;
}

export interface SchoolPerformanceSummary {
  teachers: number;
  classes: string[];
  subjects: string[];
  cells: SchoolCell[];
  hardTopics: SchoolHardTopic[];
  declining: SchoolDecline[];
  records: number;
}

const HARD_TOPICS_PER_SUBJECT = 3;
/** Минимум учеников в ячейке, чтобы показывать проценты администрации. */
export const MIN_CELL_STUDENTS = 5;

const byRu = (a: string, b: string) => a.localeCompare(b, "ru", { numeric: true });

/** «Качество» в отчёте школы — то же, что в журнале школы: средний результат ≥ QUALITY_MIN_RATIO. */
export const SCHOOL_THRESHOLDS: Thresholds = { ...DEFAULT_THRESHOLDS, attention: QUALITY_MIN_RATIO * 100 };

export function schoolPerformanceSummary(input: PerformanceRecord[], th: Thresholds = SCHOOL_THRESHOLDS): SchoolPerformanceSummary {
  const records = input.map((r) => ({ ...r, studentKey: `${r.ownerId}|${r.className}|${r.studentKey}`, studentName: "" }));
  const classes = [...new Set(records.map((r) => r.className))].sort(byRu);
  const subjects = [...new Set(records.map((r) => r.subject))].sort(byRu);

  const cells: SchoolCell[] = [];
  for (const className of classes) {
    for (const subject of subjects) {
      const rs = records.filter((r) => r.className === className && r.subject === subject);
      if (!rs.length) continue;
      const s = classSummary(rs, th);
      const lowData = s.students < MIN_CELL_STUDENTS;
      cells.push({
        className,
        subject,
        lowData,
        avgPct: lowData ? null : s.avgPct,
        qualityShare: lowData ? null : s.qualityShare,
        gapShare: lowData ? null : s.gapShare,
        students: s.students,
        records: s.records,
      });
    }
  }

  const hardTopics = subjects.flatMap((subject) =>
    topicRanking(records.filter((r) => r.subject === subject), th)
      .filter((t) => t.studentsTotal >= MIN_CELL_STUDENTS)
      .slice(0, HARD_TOPICS_PER_SUBJECT)
      .map((t) => ({ subject, topic: t.topic, avgPct: t.avgPct, shareBelowGap: t.shareBelowGap, students: t.studentsTotal })),
  );

  const declining = classes
    .map((className) => {
      const rs = records.filter((r) => r.className === className);
      return { className, students: new Set(rs.map((r) => r.studentKey)).size, trend: trendOf(rs, th) };
    })
    .filter((c) => c.trend.declining && c.students >= MIN_CELL_STUDENTS)
    .map((c) => ({ className: c.className, deltaPct: c.trend.deltaPct, slopePerWeek: c.trend.slopePerWeek, weeks: c.trend.points.length }))
    .sort((a, b) => a.deltaPct - b.deltaPct);

  return {
    teachers: new Set(records.map((r) => r.ownerId)).size,
    classes,
    subjects,
    cells,
    hardTopics,
    declining,
    records: records.length,
  };
}
