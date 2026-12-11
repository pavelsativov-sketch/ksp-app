import { classSummary, filterRecords, studentProfile, trendOf, type TrendPoint } from "./engine";
import { DEFAULT_THRESHOLDS, type MasteryLevel, type PerformanceRecord, type Thresholds } from "./types";

/**
 * Данные «Моей успеваемости» для ученика по личной ссылке.
 * Наружу уходят только его темы и одно среднее число класса — ФИО других учеников сюда не попадают.
 */
export interface StudentSubjectView {
  subject: string;
  overall: number | null;
  classAvg: number | null;
  topics: { topic: string; pct: number; level: MasteryLevel }[];
  weak: { topic: string; pct: number; level: MasteryLevel }[];
  trend: TrendPoint[];
}

export interface StudentView {
  studentName: string;
  className: string;
  overall: number | null;
  subjects: StudentSubjectView[];
  trend: TrendPoint[];
  declining: boolean;
}

export function buildStudentView(
  records: PerformanceRecord[],
  className: string,
  studentKey: string,
  th: Thresholds = DEFAULT_THRESHOLDS,
): StudentView | null {
  const classRecords = filterRecords(records, { className });
  const mine = classRecords.filter((r) => r.studentKey === studentKey);
  if (!mine.length) return null;
  const subjects = [...new Set(mine.map((r) => r.subject))].sort((a, b) => a.localeCompare(b, "ru"));
  const views: StudentSubjectView[] = [];
  for (const subject of subjects) {
    const subjectRecords = classRecords.filter((r) => r.subject === subject);
    const p = studentProfile(subjectRecords, studentKey, th);
    if (!p) continue;
    views.push({
      subject,
      overall: p.overall,
      classAvg: classSummary(subjectRecords, th).avgPct,
      topics: p.topics.map(({ topic, pct, level }) => ({ topic, pct, level })),
      // «Что повторить»: пробелы и темы «на грани», от самой слабой.
      weak: p.topics
        .filter((t) => t.pct < th.attention)
        .sort((a, b) => a.pct - b.pct)
        .map(({ topic, pct, level }) => ({ topic, pct, level })),
      trend: p.trend.points,
    });
  }
  const scored = views.map((v) => v.overall).filter((v): v is number => v !== null);
  const trend = trendOf(mine, th);
  return {
    studentName: mine[0]!.studentName,
    className,
    overall: scored.length ? Math.round((scored.reduce((s, v) => s + v, 0) / scored.length) * 10) / 10 : null,
    subjects: views,
    trend: trend.points,
    declining: trend.declining,
  };
}

/** Простой совет «что повторить» без ИИ: по уровню освоения темы. */
export function adviceFor(topic: string, level: MasteryLevel, locale: "ru" | "kk"): string {
  if (locale === "kk") {
    return level === "gap"
      ? `«${topic}» тақырыбының ережесі мен мысалдарын қайталап, 3–4 жеңіл тапсырма орында. Түсініксіз болса, мұғалімнен сұра.`
      : `«${topic}» бойынша аз қалды: тағы бірнеше тапсырма орындап, қатені тексер.`;
  }
  return level === "gap"
    ? `Повтори правило и разобранные примеры по теме «${topic}», затем реши 3–4 простых задания. Если непонятно — спроси учителя.`
    : `По теме «${topic}» осталось чуть-чуть: реши ещё несколько заданий и проверь ошибки.`;
}
