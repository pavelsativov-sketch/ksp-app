/**
 * Движок анализа успеваемости. Только чистые функции над PerformanceRecord:
 * каждая цифра здесь воспроизводима и подкреплена списком исходных записей
 * (Evidence), поэтому рекомендации ИИ строятся поверх фактов, а не вместо них.
 * ИИ не ставит оценок и не навешивает ярлыков — движок даёт только числа.
 */
import {
  DEFAULT_THRESHOLDS,
  masteryLevel,
  type Thresholds,
  type MasteryLevel,
  type PerformanceKind,
  type PerformanceRecord,
} from "./types";

/** СОЧ и СОР весят больше текущих оценок, как в системе оценивания РК. */
const KIND_WEIGHT: Record<PerformanceKind, number> = {
  soch: 3,
  sor: 2,
  test: 1.5,
  homework: 1,
  current: 1,
  attendance: 0,
};

/** Устойчивое снижение: тренд не меньше 4 недель; пороги наклона и спада — в Thresholds (по умолчанию −2 п.п./нед и −10 п.п.). */
const DECLINE_MIN_WEEKS = 4;
/** Сколько пропусков без уважительной причины уже стоит заметить. */
const ABSENCE_ALERT = 3;
/** Минимум учеников с обеими темами, чтобы считать связь тем по классу. */
const MIN_PAIR_STUDENTS = 4;
const MIN_CORRELATION = 0.4;

export interface Evidence {
  date: string;
  topic: string;
  kind: PerformanceKind;
  scorePct: number;
  source: PerformanceRecord["source"];
  sourceRef?: string | null;
}

export interface TopicMastery {
  topic: string;
  pct: number;
  count: number;
  level: MasteryLevel;
  firstDate: string;
  evidence: Evidence[];
}

export interface StudentMastery {
  studentKey: string;
  studentName: string;
  className: string;
  overall: number | null;
  topics: TopicMastery[];
}

export interface TopicStat {
  topic: string;
  avgPct: number;
  level: MasteryLevel;
  studentsTotal: number;
  studentsBelowGap: number;
  shareBelowGap: number;
  firstDate: string;
  weakStudents: { studentKey: string; studentName: string; pct: number }[];
}

export interface TrendPoint {
  week: string;
  pct: number;
}

export interface Trend {
  points: TrendPoint[];
  slopePerWeek: number;
  deltaPct: number;
  declining: boolean;
}

export type AttentionReason =
  | { kind: "decline"; slopePerWeek: number; deltaPct: number; weeks: number }
  | { kind: "gaps"; topics: { topic: string; pct: number }[] }
  | { kind: "absences"; count: number };

export interface AttentionItem {
  studentKey: string;
  studentName: string;
  className: string;
  priority: number;
  reasons: AttentionReason[];
}

export interface MiniGroup {
  topic: string;
  avgPct: number;
  students: { studentKey: string; studentName: string; pct: number }[];
}

export interface RootCause {
  topic: string;
  topicPct: number;
  cause: string;
  causePct: number;
  /** Корреляция освоения двух тем по классу (Пирсон), n — число учеников. */
  correlation: number;
  n: number;
}

export interface AttendanceSummary {
  absent: number;
  excused: number;
  sick: number;
  late: number;
  marks: number;
}

export interface ClassSummary {
  students: number;
  topics: number;
  records: number;
  avgPct: number | null;
  /** Доля учеников со средним ≥ 70% («качество знаний»). */
  qualityShare: number | null;
  /** Доля учеников, у которых хотя бы одна тема ниже 50%. */
  gapShare: number | null;
  trend: Trend;
  attendance: AttendanceSummary;
}

export interface StudentProfile extends StudentMastery {
  trend: Trend;
  weakTopics: TopicMastery[];
  rootCauses: RootCause[];
  /** Средний процент класса по тем же темам — для сравнения «ученик vs класс». */
  classTopicAvg: Record<string, number>;
  attendance: AttendanceSummary;
}

export interface RecordFilter {
  className?: string;
  subject?: string;
  from?: string;
  to?: string;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function filterRecords(records: PerformanceRecord[], f: RecordFilter): PerformanceRecord[] {
  return records.filter(
    (r) =>
      (!f.className || r.className === f.className) &&
      (!f.subject || r.subject === f.subject) &&
      (!f.from || r.date >= f.from) &&
      (!f.to || r.date <= f.to),
  );
}

function isScored(r: PerformanceRecord): r is PerformanceRecord & { scorePct: number } {
  return r.kind !== "attendance" && typeof r.scorePct === "number" && Number.isFinite(r.scorePct);
}

function weightedPct(rs: (PerformanceRecord & { scorePct: number })[]): number | null {
  let sum = 0;
  let weight = 0;
  for (const r of rs) {
    const w = KIND_WEIGHT[r.kind] || 1;
    sum += r.scorePct * w;
    weight += w;
  }
  return weight > 0 ? round1(sum / weight) : null;
}

function toEvidence(r: PerformanceRecord & { scorePct: number }): Evidence {
  return { date: r.date, topic: r.topic, kind: r.kind, scorePct: r.scorePct, source: r.source, sourceRef: r.sourceRef ?? null };
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const bucket = map.get(k);
    if (bucket) bucket.push(item);
    else map.set(k, [item]);
  }
  return map;
}

function minDate(rs: { date: string }[]): string {
  return rs.reduce((min, r) => (r.date < min ? r.date : min), rs[0]?.date ?? "");
}

/** Освоение каждого ученика по каждой теме (взвешенное среднее с весами СОЧ/СОР). */
export function masteryByStudent(records: PerformanceRecord[], th: Thresholds = DEFAULT_THRESHOLDS): StudentMastery[] {
  const scored = records.filter(isScored).filter((r) => r.topic.trim());
  const byStudent = groupBy(scored, (r) => r.studentKey);
  const result: StudentMastery[] = [];
  for (const [studentKey, rs] of byStudent) {
    const topics: TopicMastery[] = [];
    for (const [topic, trs] of groupBy(rs, (r) => r.topic)) {
      const pct = weightedPct(trs)!;
      topics.push({
        topic,
        pct,
        count: trs.length,
        level: masteryLevel(pct, th),
        firstDate: minDate(trs),
        evidence: trs.map(toEvidence).sort((a, b) => a.date.localeCompare(b.date)),
      });
    }
    topics.sort((a, b) => a.firstDate.localeCompare(b.firstDate) || a.topic.localeCompare(b.topic));
    result.push({
      studentKey,
      studentName: rs[0]!.studentName,
      className: rs[0]!.className,
      overall: weightedPct(rs),
      topics,
    });
  }
  return result.sort((a, b) => a.studentName.localeCompare(b.studentName, "ru"));
}

/** Рейтинг тем класса: от самой трудной к самой лёгкой. */
export function topicRanking(records: PerformanceRecord[], th: Thresholds = DEFAULT_THRESHOLDS): TopicStat[] {
  const students = masteryByStudent(records, th);
  const byTopic = new Map<string, { studentKey: string; studentName: string; pct: number; firstDate: string }[]>();
  for (const s of students) {
    for (const t of s.topics) {
      const bucket = byTopic.get(t.topic) ?? [];
      bucket.push({ studentKey: s.studentKey, studentName: s.studentName, pct: t.pct, firstDate: t.firstDate });
      byTopic.set(t.topic, bucket);
    }
  }
  const stats: TopicStat[] = [];
  for (const [topic, rows] of byTopic) {
    const avgPct = round1(rows.reduce((s, r) => s + r.pct, 0) / rows.length);
    const weak = rows.filter((r) => r.pct < th.gap).sort((a, b) => a.pct - b.pct);
    stats.push({
      topic,
      avgPct,
      level: masteryLevel(avgPct, th),
      studentsTotal: rows.length,
      studentsBelowGap: weak.length,
      shareBelowGap: round1((weak.length / rows.length) * 100),
      firstDate: rows.reduce((min, r) => (r.firstDate < min ? r.firstDate : min), rows[0]!.firstDate),
      weakStudents: weak.map(({ studentKey, studentName, pct }) => ({ studentKey, studentName, pct })),
    });
  }
  return stats.sort((a, b) => a.avgPct - b.avgPct || b.shareBelowGap - a.shareBelowGap);
}

/** Понедельник недели даты YYYY-MM-DD (UTC, без зависимостей от часового пояса сервера). */
export function weekStart(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  const shift = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - shift);
  return d.toISOString().slice(0, 10);
}

/** Наклон линейной регрессии y по x (метод наименьших квадратов). */
export function linearSlope(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  return den === 0 ? 0 : num / den;
}

export function pearson(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    dx += (xs[i]! - mx) ** 2;
    dy += (ys[i]! - my) ** 2;
  }
  return dx === 0 || dy === 0 ? 0 : num / Math.sqrt(dx * dy);
}

const WEEK_MS = 7 * 24 * 3600 * 1000;

/** Динамика по неделям и признак устойчивого снижения. */
export function trendOf(records: PerformanceRecord[], th: Thresholds = DEFAULT_THRESHOLDS): Trend {
  const byWeek = groupBy(records.filter(isScored), (r) => weekStart(r.date));
  const points = [...byWeek.entries()]
    .map(([week, rs]) => ({ week, pct: weightedPct(rs)! }))
    .sort((a, b) => a.week.localeCompare(b.week));
  if (points.length < 2) return { points, slopePerWeek: 0, deltaPct: 0, declining: false };
  const t0 = Date.parse(points[0]!.week);
  const xs = points.map((p) => (Date.parse(p.week) - t0) / WEEK_MS);
  const slopePerWeek = round1(linearSlope(xs, points.map((p) => p.pct)));
  const deltaPct = round1(points[points.length - 1]!.pct - points[0]!.pct);
  const declining =
    points.length >= DECLINE_MIN_WEEKS && slopePerWeek <= th.declineSlopePerWeek && deltaPct <= th.declineTotalDrop;
  return { points, slopePerWeek, deltaPct, declining };
}

export function attendanceOf(records: PerformanceRecord[]): AttendanceSummary {
  const summary: AttendanceSummary = { absent: 0, excused: 0, sick: 0, late: 0, marks: 0 };
  for (const r of records) {
    if (!r.attendance) continue;
    summary.marks += 1;
    if (r.attendance === "absent") summary.absent += 1;
    else if (r.attendance === "excused") summary.excused += 1;
    else if (r.attendance === "sick") summary.sick += 1;
    else if (r.attendance === "late") summary.late += 1;
  }
  return summary;
}

/** «Требует внимания»: снижение, пробелы, пропуски. Только факты, без ярлыков. */
export function attentionList(records: PerformanceRecord[], th: Thresholds = DEFAULT_THRESHOLDS): AttentionItem[] {
  const mastery = new Map(masteryByStudent(records, th).map((s) => [s.studentKey, s]));
  const items: AttentionItem[] = [];
  for (const [studentKey, rs] of groupBy(records, (r) => r.studentKey)) {
    const reasons: AttentionReason[] = [];
    let priority = 0;
    const trend = trendOf(rs, th);
    if (trend.declining) {
      reasons.push({ kind: "decline", slopePerWeek: trend.slopePerWeek, deltaPct: trend.deltaPct, weeks: trend.points.length });
      priority += 3;
    }
    const gaps = (mastery.get(studentKey)?.topics ?? [])
      .filter((t) => t.pct < th.gap)
      .map((t) => ({ topic: t.topic, pct: t.pct }))
      .sort((a, b) => a.pct - b.pct);
    if (gaps.length) {
      reasons.push({ kind: "gaps", topics: gaps });
      priority += gaps.length;
    }
    const absences = attendanceOf(rs).absent;
    if (absences >= ABSENCE_ALERT) {
      reasons.push({ kind: "absences", count: absences });
      priority += 1;
    }
    if (reasons.length) {
      items.push({ studentKey, studentName: rs[0]!.studentName, className: rs[0]!.className, priority, reasons });
    }
  }
  return items.sort((a, b) => b.priority - a.priority || a.studentName.localeCompare(b.studentName, "ru"));
}

/** Мини-группы для дополнительных занятий: ученики с одним и тем же пробелом. */
export function miniGroups(records: PerformanceRecord[], minSize = 2, th: Thresholds = DEFAULT_THRESHOLDS): MiniGroup[] {
  return topicRanking(records, th)
    .filter((t) => t.weakStudents.length >= minSize)
    .map((t) => ({
      topic: t.topic,
      avgPct: round1(t.weakStudents.reduce((s, w) => s + w.pct, 0) / t.weakStudents.length),
      students: t.weakStudents,
    }))
    .sort((a, b) => b.students.length - a.students.length || a.avgPct - b.avgPct);
}

/**
 * Корень проблемы: для слабой темы ученика ищем более раннюю тему, которая
 * у него тоже не освоена и по классу заметно связана с ней (Пирсон ≥ 0,4).
 * Это закономерность в данных, а не утверждение о причине: учитель проверяет.
 */
export function rootCauses(records: PerformanceRecord[], studentKey: string, th: Thresholds = DEFAULT_THRESHOLDS): RootCause[] {
  const students = masteryByStudent(records, th);
  const me = students.find((s) => s.studentKey === studentKey);
  if (!me) return [];
  const pctOf = new Map(students.map((s) => [s.studentKey, new Map(s.topics.map((t) => [t.topic, t.pct]))]));
  const firstDate = new Map(topicRanking(records, th).map((t) => [t.topic, t.firstDate]));
  const result: RootCause[] = [];
  for (const weak of me.topics.filter((t) => t.pct < th.gap)) {
    let best: RootCause | null = null;
    for (const cand of me.topics) {
      if (cand.topic === weak.topic || cand.pct >= th.attention) continue;
      if ((firstDate.get(cand.topic) ?? "") >= (firstDate.get(weak.topic) ?? "")) continue;
      const xs: number[] = [];
      const ys: number[] = [];
      for (const topics of pctOf.values()) {
        const x = topics.get(cand.topic);
        const y = topics.get(weak.topic);
        if (x !== undefined && y !== undefined) {
          xs.push(x);
          ys.push(y);
        }
      }
      if (xs.length < MIN_PAIR_STUDENTS) continue;
      const correlation = Math.round(pearson(xs, ys) * 100) / 100;
      if (correlation < MIN_CORRELATION) continue;
      if (!best || correlation > best.correlation) {
        best = { topic: weak.topic, topicPct: weak.pct, cause: cand.topic, causePct: cand.pct, correlation, n: xs.length };
      }
    }
    if (best) result.push(best);
  }
  return result;
}

export function classSummary(records: PerformanceRecord[], th: Thresholds = DEFAULT_THRESHOLDS): ClassSummary {
  const students = masteryByStudent(records, th);
  const overall = students.map((s) => s.overall).filter((v): v is number => v !== null);
  const pct = (part: number, total: number) => (total ? round1((part / total) * 100) : null);
  return {
    students: new Set(records.map((r) => r.studentKey)).size,
    topics: new Set(records.filter(isScored).map((r) => r.topic).filter(Boolean)).size,
    records: records.length,
    avgPct: overall.length ? round1(overall.reduce((s, v) => s + v, 0) / overall.length) : null,
    qualityShare: pct(overall.filter((v) => v >= th.attention).length, overall.length),
    gapShare: pct(students.filter((s) => s.topics.some((t) => t.pct < th.gap)).length, students.length),
    trend: trendOf(records, th),
    attendance: attendanceOf(records),
  };
}

/** Полный профиль ученика: темы, динамика, пробелы, возможные корни, сравнение с классом. */
export function studentProfile(records: PerformanceRecord[], studentKey: string, th: Thresholds = DEFAULT_THRESHOLDS): StudentProfile | null {
  const me = masteryByStudent(records, th).find((s) => s.studentKey === studentKey);
  if (!me) return null;
  const mine = records.filter((r) => r.studentKey === studentKey);
  const classTopicAvg = Object.fromEntries(topicRanking(records, th).map((t) => [t.topic, t.avgPct]));
  return {
    ...me,
    trend: trendOf(mine, th),
    weakTopics: me.topics.filter((t) => t.pct < th.gap).sort((a, b) => a.pct - b.pct),
    rootCauses: rootCauses(records, studentKey, th),
    classTopicAvg,
    attendance: attendanceOf(mine),
  };
}
