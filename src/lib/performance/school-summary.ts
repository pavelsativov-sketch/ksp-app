import { classSummary, topicRanking, trendOf } from "./engine";
import type { PerformanceRecord } from "./types";

/**
 * Сводка для администрации школы: только агрегаты, без ФИО учеников.
 * Ключ ученика расширяем владельцем и классом: одинаковые ФИО в разных классах — разные люди.
 */
export interface SchoolCell {
  className: string;
  subject: string;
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

const byRu = (a: string, b: string) => a.localeCompare(b, "ru", { numeric: true });

export function schoolPerformanceSummary(input: PerformanceRecord[]): SchoolPerformanceSummary {
  const records = input.map((r) => ({ ...r, studentKey: `${r.ownerId}|${r.className}|${r.studentKey}`, studentName: "" }));
  const classes = [...new Set(records.map((r) => r.className))].sort(byRu);
  const subjects = [...new Set(records.map((r) => r.subject))].sort(byRu);

  const cells: SchoolCell[] = [];
  for (const className of classes) {
    for (const subject of subjects) {
      const rs = records.filter((r) => r.className === className && r.subject === subject);
      if (!rs.length) continue;
      const s = classSummary(rs);
      cells.push({ className, subject, avgPct: s.avgPct, qualityShare: s.qualityShare, gapShare: s.gapShare, students: s.students, records: s.records });
    }
  }

  const hardTopics = subjects.flatMap((subject) =>
    topicRanking(records.filter((r) => r.subject === subject))
      .slice(0, HARD_TOPICS_PER_SUBJECT)
      .map((t) => ({ subject, topic: t.topic, avgPct: t.avgPct, shareBelowGap: t.shareBelowGap, students: t.studentsTotal })),
  );

  const declining = classes
    .map((className) => ({ className, trend: trendOf(records.filter((r) => r.className === className)) }))
    .filter((c) => c.trend.declining)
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
