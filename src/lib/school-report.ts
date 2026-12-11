import "server-only";
import { getDb, COL } from "@/lib/mongo";
import { getSchoolClasses } from "@/lib/school";
import {
  getAttendancePerClass,
  getCurriculumProgress,
  getSchoolOverview,
  type CurriculumDoc,
  type GradeRecord,
} from "@/lib/school-analytics";
import { qualityShare } from "@/lib/school/quality";
import { listSchoolRecords } from "@/lib/performance/repo";
import { MIN_CELL_STUDENTS, schoolPerformanceSummary, type SchoolPerformanceSummary } from "@/lib/performance/school-summary";

/**
 * Единый «Отчёт школы»: раньше /school/reports (журнал школы) и
 * /analytics/school (загруженные учителями результаты) считали «качество»
 * по-разному. Здесь оба источника с одними фильтрами и одним определением
 * качества (src/lib/school/quality.ts), группы меньше MIN_CELL_STUDENTS скрыты.
 */
export interface SchoolReportFilter {
  from: string;
  to: string;
  className?: string;
  subject?: string;
}

export interface SubjectQuality {
  subject: string;
  students: number;
  /** null — учеников меньше MIN_CELL_STUDENTS, проценты скрыты. */
  qualityShare: number | null;
  avgRatio: number | null;
}

export interface SchoolReport {
  students: number;
  teachers: number;
  classesCount: number;
  attendanceRate: number | null;
  attendanceMarks: number;
  attendance: { className: string; rate: number; total: number }[];
  quality: SubjectQuality[];
  curriculum: CurriculumDoc[];
  curriculumProgress: number | null;
  performance: SchoolPerformanceSummary;
  /** Значения для фильтров: все классы и предметы школы, без учёта фильтра. */
  options: { classes: string[]; subjects: string[] };
  hasData: boolean;
}

const byRu = (a: string, b: string) => a.localeCompare(b, "ru", { numeric: true });

/** Качество по предметам: доля учеников, чей средний результат ≥ 70 % (одно определение с дашбордом). */
export function subjectQuality(rows: { subject: string; avg: number }[]): SubjectQuality[] {
  const bySubject = new Map<string, number[]>();
  for (const row of rows) bySubject.set(row.subject, [...(bySubject.get(row.subject) ?? []), row.avg]);
  return [...bySubject.entries()]
    .map(([subject, avgs]) => {
      const hidden = avgs.length < MIN_CELL_STUDENTS;
      return {
        subject,
        students: avgs.length,
        qualityShare: hidden ? null : qualityShare(avgs),
        avgRatio: hidden ? null : avgs.reduce((s, v) => s + v, 0) / avgs.length,
      };
    })
    .sort((a, b) => byRu(a.subject, b.subject));
}

/** Разрешаем только значения из списка школы: фильтр из адресной строки не уходит в запрос как есть. */
export function pickOption(value: string | undefined, options: readonly string[]): string | undefined {
  return value && options.includes(value) ? value : undefined;
}

async function reportOptions(schoolId: string): Promise<{ classes: string[]; subjects: string[] }> {
  const db = await getDb();
  // async-обёртка: синхронная ошибка драйвера становится отказом внутри Promise.all, а не «висячим» промисом.
  const distinct = async (col: string, field: string): Promise<unknown[]> => db.collection(col).distinct(field, { school_id: schoolId });
  const [rosterClasses, perfClasses, gradeSubjects, perfSubjects] = await Promise.all([
    getSchoolClasses(schoolId),
    distinct(COL.performanceResults, "class_name"),
    distinct(COL.schoolGrades, "subject"),
    distinct(COL.performanceResults, "subject"),
  ]);
  const clean = (values: unknown[]) => [...new Set(values.filter((v): v is string => typeof v === "string" && v.trim() !== ""))].sort(byRu);
  return { classes: clean([...rosterClasses, ...perfClasses]), subjects: clean([...gradeSubjects, ...perfSubjects]) };
}

export async function getSchoolReport(
  schoolId: string,
  period: { from: string; to: string },
  raw: { className?: string; subject?: string } = {},
): Promise<{ report: SchoolReport; filter: SchoolReportFilter }> {
  const options = await reportOptions(schoolId);
  const filter: SchoolReportFilter = {
    ...period,
    className: pickOption(raw.className, options.classes),
    subject: pickOption(raw.subject, options.subjects),
  };
  const db = await getDb();
  const gradeMatch: Record<string, unknown> = {
    school_id: schoolId,
    max_score: { $gt: 0 },
    date: { $gte: filter.from, $lte: filter.to },
    ...(filter.className ? { class_name: filter.className } : {}),
    ...(filter.subject ? { subject: filter.subject } : {}),
  };

  const [overview, attendance, gradeRows, curriculumAll, records] = await Promise.all([
    getSchoolOverview(schoolId),
    getAttendancePerClass(schoolId, { from: filter.from, to: filter.to, classNames: filter.className ? [filter.className] : undefined }),
    db.collection<GradeRecord>(COL.schoolGrades).aggregate<{ _id: { subject: string; student: string }; avg: number | null }>([
      { $match: gradeMatch },
      { $group: { _id: { subject: "$subject", student: "$student_id" }, avg: { $avg: { $divide: ["$score", "$max_score"] } } } },
    ]).toArray(),
    getCurriculumProgress(schoolId),
    listSchoolRecords(schoolId, filter),
  ]);

  const curriculum = curriculumAll.filter(
    (item) => (!filter.className || item.class_name === filter.className) && (!filter.subject || item.subject === filter.subject),
  );
  const lessons = curriculum.flatMap((item) => item.lessons);
  const marks = attendance.reduce((s, row) => s + row.total, 0);
  const present = attendance.reduce((s, row) => s + row.rate * row.total, 0);
  const quality = subjectQuality(gradeRows.flatMap((row) => (row.avg === null ? [] : [{ subject: row._id.subject || "", avg: row.avg }])));
  const performance = schoolPerformanceSummary(records);

  return {
    filter,
    report: {
      students: overview.students,
      teachers: overview.teachers,
      classesCount: overview.classes,
      attendanceRate: marks ? present / marks : null,
      attendanceMarks: marks,
      attendance,
      quality,
      curriculum,
      curriculumProgress: lessons.length ? lessons.filter((l) => l.status === "completed").length / lessons.length : null,
      performance,
      options,
      hasData: overview.hasData || performance.records > 0,
    },
  };
}
