/** Сводная аналитика журнала учителя для личного кабинета школы. */
import { COL, getDb } from "@/lib/mongo";
import type { ClassSubgroup, SubgroupMode } from "@/lib/classes";
import type { JournalStudentView } from "./types";
import { getJournalState } from "./state";

export interface TeacherJournalAnalytics {
  hasData: boolean;
  students: JournalStudentView[];
  classes: Array<{
    classId?: string | null;
    className: string;
    grade?: number | null;
    studentsCount: number;
    plannedStudentsCount?: number | null;
    boysCount?: number;
    girlsCount?: number;
    plannedBoysCount?: number | null;
    plannedGirlsCount?: number | null;
    subgroupMode?: SubgroupMode;
    subgroups?: ClassSubgroup[];
    rosterSubgroupCounts?: Record<string, number>;
    avgScore: number | null;
    qualityPercent: number | null;
    attendanceRate: number | null;
  }>;
  attendance: {
    total: number;
    present: number;
    excused: number;
    unexcused: number;
    sick: number;
    rate: number | null;
    perDay: Array<{ date: string; rate: number }>;
  };
  subjects: Array<{
    subject: string;
    avgScore: number;
    qualityPercent: number;
    entriesCount: number;
  }>;
  plansCount: number;
  ktpCount: number;
}

/**
 * Единая сводка по классам, ученикам, посещаемости и успеваемости учителя
 * из электронного журнала (для работы разделов /school/* без обязательного создания организации).
 */
export async function getTeacherJournalAnalytics(ownerId: string): Promise<TeacherJournalAnalytics> {
  const db = await getDb();
  const [state, plansCount, ktpCount] = await Promise.all([
    getJournalState(ownerId),
    db.collection(COL.plans).countDocuments({ owner_id: ownerId }),
    db.collection(COL.longtermPlans).countDocuments({ owner_id: ownerId }),
  ]);

  let present = 0;
  let excused = 0;
  let unexcused = 0;
  let sick = 0;

  const byDay = new Map<string, { present: number; total: number }>();
  const byClassAtt = new Map<string, { present: number; total: number }>();
  const studentClassMap = new Map(state.students.map((s) => [s.id, s.className]));
  const bySubject = new Map<string, number[]>();

  for (const entry of state.entries) {
    const className = studentClassMap.get(entry.studentId) ?? "Общий класс";
    const dayBucket = byDay.get(entry.date) ?? { present: 0, total: 0 };
    const clsBucket = byClassAtt.get(className) ?? { present: 0, total: 0 };

    if (entry.score !== null) {
      present += 1;
      dayBucket.present += 1;
      dayBucket.total += 1;
      clsBucket.present += 1;
      clsBucket.total += 1;
      const list = bySubject.get(entry.subject) ?? [];
      list.push(entry.score);
      bySubject.set(entry.subject, list);
    } else if (entry.attendance === "present") {
      present += 1;
      dayBucket.present += 1;
      dayBucket.total += 1;
      clsBucket.present += 1;
      clsBucket.total += 1;
    } else if (entry.attendance === "excused") {
      excused += 1;
      dayBucket.total += 1;
      clsBucket.total += 1;
    } else if (entry.attendance === "unexcused") {
      unexcused += 1;
      dayBucket.total += 1;
      clsBucket.total += 1;
    } else if (entry.attendance === "sick") {
      sick += 1;
      dayBucket.total += 1;
      clsBucket.total += 1;
    }

    if (dayBucket.total > 0) byDay.set(entry.date, dayBucket);
    if (clsBucket.total > 0) byClassAtt.set(className, clsBucket);
  }

  const totalAtt = present + excused + unexcused + sick;
  const attRate = totalAtt > 0 ? present / totalAtt : null;

  const perDay = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, d]) => ({ date, rate: d.total ? d.present / d.total : 0 }));

  const classMap = new Map<string, JournalStudentView[]>();
  for (const clsName of state.classes) {
    if (!classMap.has(clsName)) classMap.set(clsName, []);
  }
  for (const st of state.students) {
    const list = classMap.get(st.className) ?? [];
    list.push(st);
    classMap.set(st.className, list);
  }

  const classes = [...classMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "ru", { numeric: true }))
    .map(([className, list]) => {
      const meta = state.classMeta?.[className];
      const scored = list.filter((s) => s.averageScore !== null);
      const avgScore =
        scored.length > 0
          ? Math.round(
              (scored.reduce((sum, s) => sum + (s.averageScore ?? 0), 0) / scored.length) * 10,
            ) / 10
          : null;
      const qualityPercent =
        scored.length > 0
          ? Math.round((scored.filter((s) => (s.averageScore ?? 0) >= 7).length / scored.length) * 100)
          : null;
      const att = byClassAtt.get(className);
      return {
        classId: meta?.classId ?? null,
        className,
        grade: meta?.grade ?? null,
        studentsCount: list.length,
        plannedStudentsCount: meta?.plannedStudentsCount ?? null,
        boysCount: meta?.rosterBoysCount ?? list.filter((s) => s.gender === "M").length,
        girlsCount: meta?.rosterGirlsCount ?? list.filter((s) => s.gender === "F").length,
        plannedBoysCount: meta?.plannedBoysCount ?? null,
        plannedGirlsCount: meta?.plannedGirlsCount ?? null,
        subgroupMode: meta?.subgroupMode ?? "none",
        subgroups: meta?.subgroups ?? [],
        rosterSubgroupCounts: meta?.rosterSubgroupCounts ?? {},
        avgScore,
        qualityPercent,
        attendanceRate: att && att.total > 0 ? att.present / att.total : null,
      };
    });

  const subjects = [...bySubject.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "ru"))
    .map(([subject, scores]) => {
      const avgScore = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10;
      const qualityPercent = Math.round((scores.filter((s) => s >= 7).length / scores.length) * 100);
      return { subject, avgScore, qualityPercent, entriesCount: scores.length };
    });

  return {
    hasData:
      state.students.length > 0 ||
      state.classes.length > 0 ||
      state.entries.length > 0 ||
      plansCount > 0 ||
      ktpCount > 0,
    students: state.students,
    classes,
    attendance: {
      total: totalAtt,
      present,
      excused,
      unexcused,
      sick,
      rate: attRate,
      perDay,
    },
    subjects,
    plansCount,
    ktpCount,
  };
}
