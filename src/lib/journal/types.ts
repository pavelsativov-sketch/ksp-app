/** Типы и коды посещаемости электронного журнала (общие для сервера и клиента). */
import type { ObjectId } from "mongodb";
import type { ClassSubgroup, SubgroupMode } from "@/lib/classes";
import type { StudentGender } from "@/lib/bilimclass-sync";

export type AttendanceStatus = "present" | "excused" | "unexcused" | "sick";

export const ATTENDANCE_CODES: Record<
  AttendanceStatus,
  { ru: string; kz: string; fullRu: string; fullKz: string; bilim: string }
> = {
  present: {
    ru: "✓",
    kz: "✓",
    fullRu: "Присутствует",
    fullKz: "Қатысты",
    bilim: "",
  },
  excused: {
    ru: "УП",
    kz: "ДС",
    fullRu: "Уважительная причина",
    fullKz: "Дәлелді себеп",
    bilim: "П",
  },
  unexcused: {
    ru: "НП",
    kz: "ДЖ",
    fullRu: "Неуважительная причина",
    fullKz: "Дәлелсіз себеп",
    bilim: "Н",
  },
  sick: {
    ru: "Б",
    kz: "А",
    fullRu: "По болезни",
    fullKz: "Ауруына байланысты",
    bilim: "Б",
  },
};

export interface JournalStudentDoc {
  _id?: ObjectId;
  owner_id: string;
  school_id?: string | null;
  full_name: string;
  normalized_name: string;
  class_name: string;
  gender?: StudentGender;
  subgroup?: string | null;
  source: "homework" | "manual" | "school";
  /** id ученика школы (students._id), если ученик журнала с ним связан — для копий в школьную аналитику. */
  school_student_id?: string | null;
  /** Другие написания ФИО из ДЗ, которые учитель сопоставил с этим учеником (нормализованные). */
  aliases?: string[];
  created_at: Date;
  updated_at: Date;
}

export interface JournalEntryDoc {
  /** Детерминированный ключ: ownerId:studentId:subject:date */
  _id: string;
  owner_id: string;
  student_id: string;
  class_name: string;
  subject: string;
  /** YYYY-MM-DD */
  date: string;
  score: number | null;
  attendance: AttendanceStatus | null;
  note?: string;
  assignment_id?: string | null;
  /** Когда запись была продублирована в BilimClass (сбрасывается при редактировании). */
  bilimclass_synced_at?: Date | null;
  updated_at: Date;
}

export interface JournalStudentView {
  id: string;
  fullName: string;
  className: string;
  gender?: StudentGender;
  subgroup?: string | null;
  source: "homework" | "manual" | "school";
  averageScore: number | null;
  scoresCount: number;
  qualityPercent: number | null;
  presentCount?: number;
  excusedCount: number;
  unexcusedCount: number;
  sickCount: number;
}

export interface JournalEntryView {
  studentId: string;
  subject: string;
  date: string;
  score: number | null;
  attendance: AttendanceStatus | null;
  note?: string;
  assignmentId?: string | null;
  bilimclassSyncedAt?: string | null;
}

export interface JournalClassMeta {
  classId: string | null;
  className: string;
  grade: number | null;
  plannedStudentsCount: number | null;
  plannedBoysCount: number | null;
  plannedGirlsCount: number | null;
  subgroupMode: SubgroupMode;
  subgroups: ClassSubgroup[];
  rosterCount: number;
  rosterBoysCount: number;
  rosterGirlsCount: number;
  rosterSubgroupCounts: Record<string, number>;
}

export interface HomeworkAssignmentOption {
  id: string;
  title: string;
  subject: string;
  className: string;
  attemptsCount: number;
  latestDate: string;
}

/** ФИО из ДЗ, которых нет в списке класса: учитель сам добавляет или сопоставляет. */
export interface UnknownHomeworkName {
  fullName: string;
  className: string;
  attempts: number;
}

export interface JournalState {
  /** Имена из ДЗ, не найденные в списке класса (раньше они добавлялись в журнал сами). */
  unknownNames?: UnknownHomeworkName[];
  students: JournalStudentView[];
  classes: string[];
  classMeta?: Record<string, JournalClassMeta>;
  subjects: string[];
  dates: string[];
  entries: JournalEntryView[];
  assignments: HomeworkAssignmentOption[];
}
