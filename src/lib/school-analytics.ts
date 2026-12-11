import { ObjectId, type Filter } from "mongodb";
import { getDb, COL } from "./mongo";
import type { StudentDoc } from "./school";
import { qualityShare } from "./school/quality";

export interface AttendanceRecord {
  _id?: ObjectId;
  school_id: string;
  student_id: string;
  student_name: string;
  class_name: string;
  date: string; // YYYY-MM-DD
  status: 'present' | 'absent_excused' | 'absent_unexcused' | 'late';
  subject?: string;
  recorded_by: string;
  created_at: Date;
}

export interface GradeRecord {
  _id?: ObjectId;
  school_id: string;
  student_id: string;
  student_name: string;
  class_name: string;
  subject: string;
  teacher_id: string;
  quarter: number; // 1-4
  type: 'current' | 'sor' | 'soch'; // СОР/СОЧ
  score: number;
  max_score: number;
  topic?: string;
  date: string;
  created_at: Date;
}

export interface CurriculumDoc {
  _id?: ObjectId;
  school_id: string;
  teacher_id: string;
  subject: string;
  class_name: string;
  academic_year: string;
  total_hours: number;
  lessons: CurriculumLesson[];
  created_at: Date;
  updated_at: Date;
}

export interface CurriculumLesson {
  number: number;
  topic: string;
  planned_date: string;
  actual_date?: string;
  status: 'planned' | 'completed' | 'skipped' | 'rescheduled';
  notes?: string;
}

export interface Issue {
  type: 'attendance' | 'grades' | 'curriculum';
  /** Значение показателя в процентах — текст строит issueText на языке интерфейса. */
  value: number;
  severity: 'high' | 'medium' | 'low';
}

/** Текст проблемы на русском или казахском. */
export function issueText(issue: Pick<Issue, 'type' | 'value'>, locale: 'ru' | 'kk'): string {
  const kk = locale === 'kk';
  switch (issue.type) {
    case 'attendance':
      return kk ? `Қатысу ${issue.value}% — 85% нормасынан төмен` : `Посещаемость ${issue.value}% — ниже нормы 85%`;
    case 'grades':
      return kk ? `Білім сапасы ${issue.value}% — мақсатты 60%-дан төмен` : `Качество знаний ${issue.value}% — ниже целевых 60%`;
    case 'curriculum':
      return kk ? `КТЖ бойынша сабақтардың ${issue.value}%-ы өтілді` : `По КТП пройдено ${issue.value}% уроков`;
  }
}

// Analytics functions
export async function getAttendanceSummary(schoolId: string, dateFrom: string, dateTo: string, classNames?: readonly string[]): Promise<{ _id: string; count: number }[]> {
  if (classNames?.length === 0) return [];
  const db = await getDb();
  const match: Filter<AttendanceRecord> = { school_id: schoolId, date: { $gte: dateFrom, $lte: dateTo } };
  if (classNames) match.class_name = { $in: [...classNames] };
  return db.collection(COL.attendance).aggregate<{ _id: string; count: number }>([
    { $match: match },
    { $group: { _id: "$status", count: { $sum: 1 } } }
  ]).toArray();
}

export async function getAttendanceByClass(schoolId: string, className: string, dateFrom: string, dateTo: string): Promise<AttendanceRecord[]> {
  const db = await getDb();
  return db.collection<AttendanceRecord>(COL.attendance).find({
    school_id: schoolId,
    class_name: className,
    date: { $gte: dateFrom, $lte: dateTo }
  }).toArray();
}

export interface AttendanceScope {
  /** Включительные границы YYYY-MM-DD. */
  from?: string;
  to?: string;
  /** undefined — вся школа; [] — нет доступных классов. */
  classNames?: readonly string[];
}

function attendanceMatch(schoolId: string, scope: AttendanceScope): Filter<AttendanceRecord> {
  const match: Filter<AttendanceRecord> = { school_id: schoolId };
  if (scope.from || scope.to) {
    match.date = { ...(scope.from ? { $gte: scope.from } : {}), ...(scope.to ? { $lte: scope.to } : {}) };
  }
  if (scope.classNames) match.class_name = { $in: [...scope.classNames] };
  return match;
}

/** Посещаемость по классам: % present на класс за период и в пределах доступных классов. */
export async function getAttendancePerClass(schoolId: string, scope: AttendanceScope = {}): Promise<{ className: string; rate: number; total: number }[]> {
  if (scope.classNames?.length === 0) return [];
  const db = await getDb();
  const rows = await db.collection<AttendanceRecord>(COL.attendance).aggregate<{ _id: string; present: number; total: number }>([
    { $match: attendanceMatch(schoolId, scope) },
    { $group: { _id: "$class_name", present: { $sum: { $cond: [{ $eq: ["$status", "present"] }, 1, 0] } }, total: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]).toArray();
  return rows.map((r) => ({ className: r._id, rate: r.total ? r.present / r.total : 0, total: r.total }));
}

/** Посещаемость по дням (для мини-графика): дата → % present. */
export async function getAttendancePerDay(schoolId: string, scope: AttendanceScope = {}): Promise<{ date: string; rate: number }[]> {
  if (scope.classNames?.length === 0) return [];
  const db = await getDb();
  const rows = await db.collection<AttendanceRecord>(COL.attendance).aggregate<{ _id: string; present: number; total: number }>([
    { $match: attendanceMatch(schoolId, scope) },
    { $group: { _id: "$date", present: { $sum: { $cond: [{ $eq: ["$status", "present"] }, 1, 0] } }, total: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]).toArray();
  return rows.map((r) => ({ date: r._id, rate: r.total ? r.present / r.total : 0 }));
}

export async function getQualityMetrics(schoolId: string, quarter?: number, classNames?: readonly string[]): Promise<{ _id: string; average_score: number }[]> {
  if (classNames?.length === 0) return [];
  const db = await getDb();
  const match: Filter<GradeRecord> = { school_id: schoolId };
  if (quarter) match.quarter = quarter;
  if (classNames) match.class_name = { $in: [...classNames] };

  // max_score > 0 в $match: голый $divide при max_score = 0 или отсутствии
  // поля даёт NaN, из-за чего весь $group (и весь дашборд) падал.
  const safeMatch: Filter<GradeRecord> = { ...match, max_score: { $gt: 0 } };

  return db.collection<GradeRecord>(COL.schoolGrades).aggregate<{ _id: string; average_score: number }>([
    { $match: safeMatch },
    { $group: { _id: "$subject", average_score: { $avg: { $divide: ["$score", "$max_score"] } } } },
  ]).toArray();
}

export async function getCurriculumProgress(schoolId: string, teacherId?: string): Promise<CurriculumDoc[]> {
  const db = await getDb();
  const filter: Filter<CurriculumDoc> = { school_id: schoolId };
  if (teacherId) filter.teacher_id = teacherId;
  return db.collection<CurriculumDoc>(COL.curriculum).find(filter).toArray();
}

export interface SchoolOverview {
  hasData: boolean;
  students: number;
  teachers: number;
  classes: number;
  /** % посещаемости за всю собранную историю (present / все записи). */
  attendanceRate: number | null;
  /** Качество знаний: доля учащихся со средним ≥ 70 % от максимума («4» и «5», ≥ 7 из 10), 0..1. */
  qualityScore: number | null;
  /** Доля пройденных уроков по КТП (status=completed), 0..1. */
  curriculumProgress: number | null;
  score: number;
  issues: Issue[];
  warnings: Issue[];
}

/** Реальная сводка по школе из коллекций (не мок): посещаемость + оценки + КТП. */
export async function getSchoolOverview(schoolId: string): Promise<SchoolOverview> {
  const db = await getDb();
  const since = new Date(Date.now() - 60 * 24 * 3600_000);

  const [students, teachers, classes, attendance, studentAverages, curriculum] = await Promise.all([
    db.collection(COL.students).countDocuments({ school_id: schoolId, $or: [{ status: 'active' }, { status: { $exists: false } }] }),
    db.collection(COL.schoolMembers).countDocuments({ school_id: schoolId, role: { $in: ['teacher', 'director', 'deputy'] } }),
    db.collection<StudentDoc>(COL.students).distinct('class_name', { school_id: schoolId, $or: [{ status: 'active' }, { status: { $exists: false } }] }),
    db.collection<AttendanceRecord>(COL.attendance).aggregate<{ _id: string; count: number }>([
      { $match: { school_id: schoolId, date: { $gte: new Date(since).toISOString().slice(0, 10) } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]).toArray(),
    db.collection<GradeRecord>(COL.schoolGrades).aggregate<{ avg: number | null }>([
      // max_score > 0: голый $divide на нуле валил весь $group (и дашборд).
      { $match: { school_id: schoolId, max_score: { $gt: 0 } } },
      { $group: { _id: '$student_id', avg: { $avg: { $divide: ['$score', '$max_score'] } } } },
    ]).toArray(),
    db.collection<CurriculumDoc>(COL.curriculum).find({ school_id: schoolId }).toArray(),
  ]);

  const totalMarks = attendance.reduce((s, r) => s + r.count, 0);
  const present = attendance.filter((r) => r._id === 'present').reduce((s, r) => s + r.count, 0);
  const attendanceRate = totalMarks > 0 ? present / totalMarks : null;
  const qualityScore = qualityShare(studentAverages.flatMap((row) => row.avg === null ? [] : [row.avg]));
  const lessons = curriculum.flatMap((c) => c.lessons);
  const curriculumProgress = lessons.length
    ? lessons.filter((l) => l.status === 'completed').length / lessons.length
    : null;

  const parts = [attendanceRate, qualityScore, curriculumProgress].filter((v): v is number => v !== null);
  const score = parts.length ? Math.round((parts.reduce((s, v) => s + v, 0) / parts.length) * 100) : 0;

  const issues: Issue[] = [];
  const warnings: Issue[] = [];
  if (attendanceRate !== null && attendanceRate < 0.85) {
    issues.push({ type: 'attendance', value: Math.round(attendanceRate * 100), severity: attendanceRate < 0.75 ? 'high' : 'medium' });
  }
  if (qualityScore !== null && qualityScore < 0.6) {
    warnings.push({ type: 'grades', value: Math.round(qualityScore * 100), severity: 'medium' });
  }
  if (curriculumProgress !== null && curriculumProgress < 0.7) {
    warnings.push({ type: 'curriculum', value: Math.round(curriculumProgress * 100), severity: 'low' });
  }

  return {
    hasData: totalMarks > 0 || lessons.length > 0 || students > 0 || qualityScore !== null,
    students, teachers, classes: classes.length,
    attendanceRate, qualityScore, curriculumProgress,
    score, issues, warnings,
  };
}
