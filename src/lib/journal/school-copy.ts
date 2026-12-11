/** Копии отметок журнала в школьной аналитике (посещаемость, текущие оценки). */
import { ObjectId } from "mongodb";
import { COL, getDb } from "@/lib/mongo";
import { currentSchoolQuarter } from "@/lib/school/period";
import type { AttendanceStatus, JournalStudentDoc } from "./types";

interface SchoolMirror {
  schoolId: string;
  /** id ученика школы, если ученик журнала с ним связан; иначе id ученика журнала (как раньше). */
  studentId: string;
  journalStudentId: string;
}

/** Четверть по дате отметки (границы — как в фильтрах школьной аналитики, school/period.ts). */
export function quarterOfDate(date: string): 1 | 2 | 3 | 4 {
  return currentSchoolQuarter(new Date(`${date}T00:00:00Z`));
}

/** Статус копии посещаемости в школьной аналитике. «Болел» — уважительная, но с причиной sick. */
export function schoolAttendanceCopy(hasScore: boolean, attendance: AttendanceStatus | null | undefined): {
  status: "present" | "absent_excused" | "absent_unexcused";
  reason: "sick" | null;
} {
  if (hasScore || attendance === "present" || !attendance) return { status: "present", reason: null };
  if (attendance === "unexcused") return { status: "absent_unexcused", reason: null };
  return { status: "absent_excused", reason: attendance === "sick" ? "sick" : null };
}

/** Фильтр копий ученика: и по id школы, и по id журнала (старые копии писались с ним). */
export const mirrorStudentFilter = (m: SchoolMirror) =>
  m.studentId === m.journalStudentId ? m.journalStudentId : { $in: [m.studentId, m.journalStudentId] };

/**
 * Куда зеркалировать отметки ученика журнала: школа учителя и id ученика школы.
 * Связь ищется один раз по классу и ФИО и запоминается в school_student_id.
 */
export async function resolveSchoolMirror(
  db: Awaited<ReturnType<typeof getDb>>,
  ownerId: string,
  student: JournalStudentDoc,
): Promise<SchoolMirror | null> {
  const journalStudentId = student._id!.toHexString();
  let schoolId = student.school_id ?? null;
  if (!schoolId) {
    const membership = await db
      .collection<{ school_id?: string }>(COL.schoolMembers)
      .findOne({ user_id: ownerId }, { projection: { school_id: 1 } })
      .catch(() => null);
    schoolId = membership?.school_id ?? null;
  }
  if (!schoolId) return null;
  let studentId = student.school_student_id ?? null;
  if (!studentId) {
    const match = await db
      .collection<{ _id: ObjectId }>(COL.students)
      .findOne({ school_id: schoolId, class_name: student.class_name, full_name: student.full_name }, { projection: { _id: 1 } })
      .catch(() => null);
    if (match?._id) {
      studentId = match._id.toString();
      await db
        .collection<JournalStudentDoc>(COL.journalStudents)
        .updateOne({ _id: student._id!, owner_id: ownerId }, { $set: { school_student_id: studentId } })
        .catch(() => {});
    }
  }
  return { schoolId, studentId: studentId ?? journalStudentId, journalStudentId };
}
