import { ObjectId } from "mongodb";
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  PageOrientation,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { COL, getDb, toObjectId } from "@/lib/mongo";
import { getServerCache } from "@/lib/perf/ttl-cache";
import { getVisibleSchoolClassNames } from "@/lib/school-permissions";
import type { AssignmentDoc, AttemptDoc } from "@/lib/assignments";
import type { ClassSubgroup, SubgroupMode, TeacherClassDoc } from "@/lib/classes";
import {
  formatGenderShort,
  formatSubgroupLabel,
  type StudentGender,
} from "@/lib/bilimclass-sync";
import { escapeCsvValue } from "@/lib/gradebook";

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

export interface JournalState {
  students: JournalStudentView[];
  classes: string[];
  classMeta?: Record<string, JournalClassMeta>;
  subjects: string[];
  dates: string[];
  entries: JournalEntryView[];
  assignments: HomeworkAssignmentOption[];
}

export function normalizeStudentName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function cleanStudentDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, " ").slice(0, 100);
}

export function cleanClassName(raw: string | null | undefined, fallbackGrade?: number | null): string {
  const trimmed = (raw ?? "").trim().replace(/\s+/g, " ").slice(0, 32);
  if (trimmed) return trimmed;
  if (fallbackGrade && Number.isFinite(fallbackGrade)) return `${fallbackGrade} класс`;
  return "Общий класс";
}

export function cleanSubjectName(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  return trimmed || "Общий предмет";
}

export function cleanSubgroupValue(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim().replace(/\s+/g, " ").slice(0, 24);
  return trimmed || null;
}

export function cleanGenderValue(raw: string | null | undefined): StudentGender {
  if (raw === "M" || raw === "F") return raw;
  return null;
}

/**
 * Перевод результата ДЗ в 10-балльную шкалу ФО РК (минимум 1, максимум 10 баллов).
 * Если ученик набрал 0 из N, ставится 1 балл (в 10-балльной шкале ФО диапазон 1–10).
 */
export function scaleHomeworkToTen(score: number, maxScore: number): number {
  const safeMax = Math.max(1, maxScore);
  const raw = Math.round((Math.max(0, score) / safeMax) * 10);
  return Math.min(10, Math.max(1, raw));
}

export function makeEntryId(ownerId: string, studentId: string, subject: string, date: string): string {
  return `${ownerId}:${studentId}:${subject.toLowerCase()}:${date}`;
}

/**
 * Ученики школы только из классов, которые пользователь вправе видеть
 * (все классы или назначенные). Без прав — никого: раньше в журнал любого
 * участника копировался весь список учеников школы.
 */
async function loadVisibleSchoolStudents(
  userId: string,
  schoolId: string,
): Promise<{ full_name?: string; class_name?: string; gender?: "M" | "F"; subgroup?: string | null }[]> {
  try {
    const classNames = await getVisibleSchoolClassNames(userId, schoolId);
    if (classNames.length === 0) return [];
    const db = await getDb();
    return await db
      .collection<{ full_name?: string; class_name?: string; gender?: "M" | "F"; subgroup?: string | null }>(COL.students)
      .find({ school_id: schoolId, class_name: { $in: classNames } })
      .limit(1000)
      .toArray();
  } catch {
    return [];
  }
}

/**
 * Автоматически пополняет базу учеников ФИО из всех выполненных ДЗ учителя
 * (а также из школьного списка students, если у учителя есть активная школа).
 */
export async function syncRosterFromHomework(
  ownerId: string,
  schoolId?: string | null,
): Promise<{ added: number; total: number }> {
  const db = await getDb();
  const studentsCol = db.collection<JournalStudentDoc>(COL.journalStudents);

  const [attempts, assignments, schoolStudents] = await Promise.all([
    db
      .collection<AttemptDoc>(COL.assignmentAttempts)
      .find({ owner_id: ownerId })
      .sort({ created_at: -1 })
      .limit(2000)
      .toArray(),
    db
      .collection<AssignmentDoc>(COL.assignments)
      .find({ owner_id: ownerId })
      .limit(500)
      .toArray(),
    schoolId && /^[0-9a-f]{24}$/i.test(schoolId)
      ? loadVisibleSchoolStudents(ownerId, schoolId)
      : Promise.resolve([]),
  ]);

  const assignmentMap = new Map(
    assignments.map((a) => [a._id?.toHexString() ?? "", a]),
  );

  const candidates = new Map<
    string,
    {
      fullName: string;
      normalizedName: string;
      className: string;
      gender: StudentGender;
      subgroup: string | null;
      source: "homework" | "school";
    }
  >();

  for (const attempt of attempts) {
    const rawName = (attempt as { display_name?: string }).display_name ?? attempt.student_name;
    const fullName = cleanStudentDisplayName(rawName || "");
    if (fullName.length < 2) continue;
    const normalizedName = normalizeStudentName(fullName);
    const assignment = assignmentMap.get(attempt.assignment_id);
    const className = cleanClassName(
      (assignment as { class_name?: string | null } | undefined)?.class_name,
      assignment?.grade ?? null,
    );
    const key = `${className.toLowerCase()}::${normalizedName}`;
    if (!candidates.has(key)) {
      candidates.set(key, {
        fullName,
        normalizedName,
        className,
        gender: null,
        subgroup: null,
        source: "homework",
      });
    }
  }

  for (const st of schoolStudents) {
    const fullName = cleanStudentDisplayName(st.full_name ?? "");
    if (fullName.length < 2) continue;
    const normalizedName = normalizeStudentName(fullName);
    const className = cleanClassName(st.class_name, null);
    const key = `${className.toLowerCase()}::${normalizedName}`;
    if (!candidates.has(key)) {
      candidates.set(key, {
        fullName,
        normalizedName,
        className,
        gender: cleanGenderValue(st.gender),
        subgroup: cleanSubgroupValue(st.subgroup),
        source: "school",
      });
    }
  }

  let added = 0;
  const now = new Date();
  for (const item of candidates.values()) {
    const res = await studentsCol.updateOne(
      {
        owner_id: ownerId,
        class_name: item.className,
        normalized_name: item.normalizedName,
      },
      {
        $setOnInsert: {
          owner_id: ownerId,
          school_id: schoolId ?? null,
          full_name: item.fullName,
          normalized_name: item.normalizedName,
          class_name: item.className,
          gender: item.gender,
          subgroup: item.subgroup,
          source: item.source,
          created_at: now,
          updated_at: now,
        },
      },
      { upsert: true },
    );
    if (res.upsertedCount > 0) added++;
  }

  const total = await studentsCol.countDocuments({ owner_id: ownerId });
  return { added, total };
}

export interface AddJournalStudentItem {
  fullName: string;
  gender?: StudentGender;
  subgroup?: string | null;
}

/** Ручное добавление одного или списка учеников (ФИО + опционально пол и подгруппа) в указанный класс. */
export async function addJournalStudents(
  ownerId: string,
  input: {
    className: string;
    names?: string[];
    students?: AddJournalStudentItem[];
    defaultGender?: StudentGender;
    defaultSubgroup?: string | null;
    schoolId?: string | null;
  },
): Promise<{ added: number }> {
  const db = await getDb();
  const studentsCol = db.collection<JournalStudentDoc>(COL.journalStudents);
  const className = cleanClassName(input.className);
  const defaultGender = cleanGenderValue(input.defaultGender);
  const defaultSubgroup = cleanSubgroupValue(input.defaultSubgroup);
  const now = new Date();
  let added = 0;

  const items: AddJournalStudentItem[] =
    input.students && input.students.length > 0
      ? input.students
      : (input.names ?? []).map((raw) => ({ fullName: raw }));

  for (const item of items.slice(0, 80)) {
    const fullName = cleanStudentDisplayName(item.fullName.replace(/^\s*\d+[.)]\s*/, ""));
    if (fullName.length < 2) continue;
    const normalizedName = normalizeStudentName(fullName);
    const gender = cleanGenderValue(item.gender ?? defaultGender);
    const subgroup = cleanSubgroupValue(item.subgroup ?? defaultSubgroup);

    const setFields: Partial<JournalStudentDoc> = {
      full_name: fullName,
      updated_at: now,
    };
    const setOnInsertFields: Partial<JournalStudentDoc> = {
      owner_id: ownerId,
      school_id: input.schoolId ?? null,
      normalized_name: normalizedName,
      class_name: className,
      source: "manual",
      created_at: now,
    };

    if (gender !== null) {
      setFields.gender = gender;
    } else {
      setOnInsertFields.gender = null;
    }
    if (subgroup !== null) {
      setFields.subgroup = subgroup;
    } else {
      setOnInsertFields.subgroup = null;
    }

    const res = await studentsCol.updateOne(
      { owner_id: ownerId, class_name: className, normalized_name: normalizedName },
      {
        $set: setFields,
        $setOnInsert: setOnInsertFields,
      },
      { upsert: true },
    );
    if (res.upsertedCount > 0) added++;
    if (input.schoolId && /^[0-9a-f]{24}$/i.test(input.schoolId)) {
      const parsedGrade = Number.parseInt(className, 10);
      await db.collection(COL.students).updateOne(
        { school_id: input.schoolId, full_name: fullName, class_name: className },
        {
          ...(gender !== null || subgroup !== null
            ? {
                $set: {
                  ...(gender !== null ? { gender } : {}),
                  ...(subgroup !== null ? { subgroup } : {}),
                },
              }
            : {}),
          $setOnInsert: {
            school_id: input.schoolId,
            full_name: fullName,
            class_name: className,
            class_grade: Number.isFinite(parsedGrade) && parsedGrade >= 1 && parsedGrade <= 12 ? parsedGrade : 7,
            gender: gender ?? "M",
            subgroup,
            status: "active",
            created_at: now,
          },
        },
        { upsert: true },
      );
    }
  }
  return { added };
}

/** Обновление карточки ученика в электронном журнале (ФИО, класс, пол, подгруппа). */
export async function updateJournalStudent(
  ownerId: string,
  studentId: string,
  patch: {
    fullName?: string;
    className?: string;
    gender?: StudentGender;
    subgroup?: string | null;
  },
): Promise<boolean> {
  const oid = toObjectId(studentId);
  if (!oid) throw new Error("Некорректный идентификатор ученика");

  const db = await getDb();
  const studentsCol = db.collection<JournalStudentDoc>(COL.journalStudents);
  const existing = await studentsCol.findOne({ _id: oid, owner_id: ownerId });
  if (!existing) return false;

  const nextName = patch.fullName !== undefined ? cleanStudentDisplayName(patch.fullName) : existing.full_name;
  if (nextName.length < 2) throw new Error("Укажите ФИО ученика (минимум 2 символа)");
  const nextNormalized = normalizeStudentName(nextName);
  const nextClass = patch.className !== undefined ? cleanClassName(patch.className) : existing.class_name;
  const nextGender = patch.gender !== undefined ? cleanGenderValue(patch.gender) : (existing.gender ?? null);
  const nextSubgroup = patch.subgroup !== undefined ? cleanSubgroupValue(patch.subgroup) : (existing.subgroup ?? null);

  try {
    await studentsCol.updateOne(
      { _id: oid, owner_id: ownerId },
      {
        $set: {
          full_name: nextName,
          normalized_name: nextNormalized,
          class_name: nextClass,
          gender: nextGender,
          subgroup: nextSubgroup,
          updated_at: new Date(),
        },
      },
    );
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new Error("Ученик с таким ФИО уже есть в этом классе.");
    }
    throw err;
  }

  if (nextClass !== existing.class_name) {
    await db
      .collection<JournalEntryDoc>(COL.journalEntries)
      .updateMany({ owner_id: ownerId, student_id: studentId }, { $set: { class_name: nextClass } });
  }
  return true;
}

/**
 * Автоматическое деление учеников класса на подгруппы:
 *  - "alphabetical": первая половина по алфавиту → «1», вторая → «2»;
 *  - "gender": мальчики → «boys», девочки → «girls»;
 *  - "balanced": равномерное распределение мальчиков и девочек между «1» и «2».
 */
export async function splitClassSubgroups(
  ownerId: string,
  input: { className: string; mode: "alphabetical" | "gender" | "balanced" },
): Promise<{ updated: number; counts: Record<string, number> }> {
  const className = cleanClassName(input.className);
  const db = await getDb();
  const studentsCol = db.collection<JournalStudentDoc>(COL.journalStudents);
  const roster = await studentsCol
    .find({ owner_id: ownerId, class_name: className })
    .sort({ full_name: 1 })
    .limit(200)
    .toArray();

  if (roster.length === 0) return { updated: 0, counts: {} };

  const assignments = new Map<string, string | null>();
  if (input.mode === "alphabetical") {
    const half = Math.ceil(roster.length / 2);
    roster.forEach((st, idx) => {
      assignments.set(st._id!.toHexString(), idx < half ? "1" : "2");
    });
  } else if (input.mode === "gender") {
    roster.forEach((st) => {
      const sg = st.gender === "M" ? "boys" : st.gender === "F" ? "girls" : null;
      assignments.set(st._id!.toHexString(), sg);
    });
  } else {
    const boys = roster.filter((s) => s.gender === "M");
    const girls = roster.filter((s) => s.gender === "F");
    const unknown = roster.filter((s) => s.gender !== "M" && s.gender !== "F");
    let toggle = 0;
    for (const bucket of [boys, girls, unknown]) {
      for (const st of bucket) {
        assignments.set(st._id!.toHexString(), toggle % 2 === 0 ? "1" : "2");
        toggle += 1;
      }
    }
  }

  const now = new Date();
  const counts: Record<string, number> = {};
  let updated = 0;

  for (const st of roster) {
    const id = st._id!.toHexString();
    const subgroup = assignments.get(id) ?? null;
    if (subgroup) counts[subgroup] = (counts[subgroup] ?? 0) + 1;
    await studentsCol.updateOne(
      { _id: st._id!, owner_id: ownerId },
      { $set: { subgroup, updated_at: now } },
    );
    updated += 1;
  }

  if (COL.classes) {
    const subgroupMode: SubgroupMode = input.mode === "gender" ? "gender" : "numbered";
    const subgroups: ClassSubgroup[] =
      subgroupMode === "gender"
        ? [
            { id: "boys", name: "Мальчики", count: counts.boys ?? 0 },
            { id: "girls", name: "Девочки", count: counts.girls ?? 0 },
          ]
        : [
            { id: "1", name: "1 подгруппа", count: counts["1"] ?? 0 },
            { id: "2", name: "2 подгруппа", count: counts["2"] ?? 0 },
          ];
    await db
      .collection<TeacherClassDoc>(COL.classes)
      .updateOne(
        { owner_id: ownerId, name: className },
        { $set: { subgroup_mode: subgroupMode, subgroups, updated_at: now } },
      )
      .catch(() => {});
  }

  return { updated, counts };
}

export async function deleteJournalStudent(ownerId: string, studentId: string): Promise<boolean> {
  const oid = toObjectId(studentId);
  if (!oid) return false;
  const db = await getDb();
  const res = await db.collection<JournalStudentDoc>(COL.journalStudents).deleteOne({
    _id: oid,
    owner_id: ownerId,
  });
  if (res.deletedCount > 0) {
    await db.collection<JournalEntryDoc>(COL.journalEntries).deleteMany({
      owner_id: ownerId,
      student_id: studentId,
    });
    return true;
  }
  return false;
}

/**
 * Запись в ячейку электронного журнала:
 *  - либо балл 1..10 (score),
 *  - либо отметка посещаемости ("present" | "excused" | "unexcused" | "sick"),
 *  - либо очистка ячейки (score = null && attendance = null).
 */
export async function setJournalCell(
  ownerId: string,
  input: {
    studentId: string;
    subject: string;
    date: string;
    score?: number | null;
    attendance?: AttendanceStatus | null;
    note?: string;
  },
): Promise<void> {
  const oid = toObjectId(input.studentId);
  if (!oid) throw new Error("Некорректный идентификатор ученика");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new Error("Некорректная дата урока");
  }

  const db = await getDb();
  const student = await db
    .collection<JournalStudentDoc>(COL.journalStudents)
    .findOne({ _id: oid, owner_id: ownerId });
  if (!student) throw new Error("Ученик не найден");

  const subject = cleanSubjectName(input.subject);
  const entryId = makeEntryId(ownerId, input.studentId, subject, input.date);
  const entriesCol = db.collection<JournalEntryDoc>(COL.journalEntries);

  const hasScore = typeof input.score === "number" && Number.isFinite(input.score);
  const hasAttendance =
    input.attendance === "present" ||
    input.attendance === "excused" ||
    input.attendance === "unexcused" ||
    input.attendance === "sick";

  if (!hasScore && !hasAttendance) {
    await entriesCol.deleteOne({ _id: entryId, owner_id: ownerId });
    if (student.school_id) {
      await Promise.all([
        db.collection(COL.attendance).deleteMany({
          school_id: student.school_id,
          student_id: input.studentId,
          date: input.date,
          subject,
        }),
        db.collection(COL.schoolGrades).deleteMany({
          school_id: student.school_id,
          student_id: input.studentId,
          date: input.date,
          subject,
          type: "current",
        }),
      ]);
    }
    return;
  }

  if (hasScore && (input.score! < 1 || input.score! > 10 || !Number.isInteger(input.score))) {
    throw new Error("Балл в электронном журнале должен быть целым числом от 1 до 10");
  }

  const now = new Date();
  await entriesCol.updateOne(
    { _id: entryId, owner_id: ownerId },
    {
      $set: {
        owner_id: ownerId,
        student_id: input.studentId,
        class_name: student.class_name,
        subject,
        date: input.date,
        score: hasScore ? input.score! : null,
        attendance: hasScore ? null : (input.attendance ?? null),
        ...(input.note !== undefined ? { note: input.note.slice(0, 200) } : {}),
        bilimclass_synced_at: null,
        updated_at: now,
      },
    },
    { upsert: true },
  );

  // Зеркалируем отметки посещаемости и баллы в школьную аналитику, если учитель состоит в школе.
  let activeSchoolId = student.school_id ?? null;
  if (!activeSchoolId) {
    const membership = await db
      .collection<{ school_id?: string }>(COL.schoolMembers)
      .findOne({ user_id: ownerId }, { projection: { school_id: 1 } });
    activeSchoolId = membership?.school_id ?? null;
  }
  if (activeSchoolId) {
    const attendanceStatus =
      hasScore || input.attendance === "present"
        ? "present"
        : input.attendance === "unexcused"
          ? "absent_unexcused"
          : "absent_excused";
    await db.collection(COL.attendance).updateOne(
      {
        school_id: activeSchoolId,
        student_id: input.studentId,
        date: input.date,
        subject,
      },
      {
        $set: {
          school_id: activeSchoolId,
          student_id: input.studentId,
          student_name: student.full_name,
          class_name: student.class_name,
          date: input.date,
          subject,
          status: attendanceStatus,
          recorded_by: ownerId,
        },
        $setOnInsert: { created_at: now },
      },
      { upsert: true },
    );

    if (hasScore) {
      await db.collection(COL.schoolGrades).updateOne(
        {
          school_id: activeSchoolId,
          student_id: input.studentId,
          date: input.date,
          subject,
          type: "current",
        },
        {
          $set: {
            school_id: activeSchoolId,
            student_id: input.studentId,
            student_name: student.full_name,
            class_name: student.class_name,
            subject,
            teacher_id: ownerId,
            quarter: 1,
            type: "current",
            score: input.score!,
            max_score: 10,
            date: input.date,
          },
          $setOnInsert: { created_at: now },
        },
        { upsert: true },
      );
    } else {
      await db.collection(COL.schoolGrades).deleteMany({
        school_id: activeSchoolId,
        student_id: input.studentId,
        date: input.date,
        subject,
        type: "current",
      });
    }
  }
}

/**
 * Отмечает всех неотмеченных учеников класса (или выбранной подгруппы/пола)
 * как присутствующих на указанную дату и предмет, не перезаписывая существующие оценки и пропуски.
 */
export async function markAllPresentInJournal(
  ownerId: string,
  input: {
    className: string;
    subject: string;
    date: string;
    subgroup?: string | null;
    gender?: StudentGender;
  },
): Promise<{ marked: number; alreadyMarked: number }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new Error("Некорректная дата урока");
  }
  const className = cleanClassName(input.className);
  const subject = cleanSubjectName(input.subject);
  const subgroup = cleanSubgroupValue(input.subgroup);
  const gender = cleanGenderValue(input.gender);

  const db = await getDb();
  const rosterFilter: Record<string, unknown> = { owner_id: ownerId, class_name: className };
  if (subgroup) rosterFilter.subgroup = subgroup;
  if (gender) rosterFilter.gender = gender;

  const roster = await db
    .collection<JournalStudentDoc>(COL.journalStudents)
    .find(rosterFilter)
    .limit(200)
    .toArray();

  if (roster.length === 0) return { marked: 0, alreadyMarked: 0 };

  const entriesCol = db.collection<JournalEntryDoc>(COL.journalEntries);
  const existing = await entriesCol
    .find({ owner_id: ownerId, class_name: className, subject, date: input.date })
    .limit(500)
    .toArray();
  const existingByStudent = new Map(existing.map((e) => [e.student_id, e]));

  let activeSchoolId: string | null = roster[0]?.school_id ?? null;
  if (!activeSchoolId && COL.schoolMembers) {
    const membership = await db
      .collection<{ school_id?: string }>(COL.schoolMembers)
      .findOne({ user_id: ownerId }, { projection: { school_id: 1 } })
      .catch(() => null);
    activeSchoolId = membership?.school_id ?? null;
  }

  let marked = 0;
  let alreadyMarked = 0;
  const now = new Date();

  for (const student of roster) {
    const studentId = student._id!.toHexString();
    const prev = existingByStudent.get(studentId);
    if (prev && (prev.score !== null || prev.attendance !== null)) {
      alreadyMarked += 1;
      continue;
    }

    const entryId = makeEntryId(ownerId, studentId, subject, input.date);
    await entriesCol.updateOne(
      { _id: entryId, owner_id: ownerId },
      {
        $set: {
          owner_id: ownerId,
          student_id: studentId,
          class_name: student.class_name,
          subject,
          date: input.date,
          score: null,
          attendance: "present",
          bilimclass_synced_at: null,
          updated_at: now,
        },
      },
      { upsert: true },
    );

    if (activeSchoolId && COL.attendance) {
      await db
        .collection(COL.attendance)
        .updateOne(
          {
            school_id: activeSchoolId,
            student_id: studentId,
            date: input.date,
            subject,
          },
          {
            $set: {
              school_id: activeSchoolId,
              student_id: studentId,
              student_name: student.full_name,
              class_name: student.class_name,
              date: input.date,
              subject,
              status: "present",
              recorded_by: ownerId,
            },
            $setOnInsert: { created_at: now },
          },
          { upsert: true },
        )
        .catch(() => {});
    }
    marked += 1;
  }

  return { marked, alreadyMarked };
}

/** Помечает записи журнала за указанную дату/предмет как продублированные в BilimClass. */
export async function markJournalEntriesSynced(
  ownerId: string,
  input: {
    className?: string;
    subject: string;
    date: string;
    studentIds?: string[];
  },
): Promise<{ synced: number }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new Error("Некорректная дата урока");
  }
  const db = await getDb();
  const filter: Record<string, unknown> = {
    owner_id: ownerId,
    subject: cleanSubjectName(input.subject),
    date: input.date,
  };
  if (input.className?.trim()) filter.class_name = cleanClassName(input.className);
  if (input.studentIds && input.studentIds.length > 0) {
    filter.student_id = { $in: input.studentIds.slice(0, 200) };
  }
  const res = await db
    .collection<JournalEntryDoc>(COL.journalEntries)
    .updateMany(filter, { $set: { bilimclass_synced_at: new Date() } });
  return { synced: res.modifiedCount ?? res.matchedCount ?? 0 };
}

/**
 * Переносит результаты выбранного ДЗ в электронный журнал по 10-балльной шкале.
 * Если ученик из ДЗ ещё не был в классе — создаёт его автоматически.
 */
export async function importAssignmentToJournal(
  ownerId: string,
  input: {
    assignmentId: string;
    className?: string;
    subject?: string;
    date?: string;
  },
): Promise<{ imported: number; date: string; subject: string; className: string }> {
  const oid = toObjectId(input.assignmentId);
  if (!oid) throw new Error("Некорректный идентификатор выдачи ДЗ");

  const db = await getDb();
  const assignment = await db
    .collection<AssignmentDoc>(COL.assignments)
    .findOne({ _id: oid, owner_id: ownerId });
  if (!assignment) throw new Error("Выдача ДЗ не найдена");

  const attempts = await db
    .collection<AttemptDoc>(COL.assignmentAttempts)
    .find({ owner_id: ownerId, assignment_id: input.assignmentId })
    .sort({ score: -1, created_at: -1 })
    .limit(500)
    .toArray();

  const targetClass = cleanClassName(
    input.className || (assignment as { class_name?: string | null }).class_name,
    assignment.grade ?? null,
  );
  const targetSubject = cleanSubjectName(input.subject || assignment.subject);
  const targetDate =
    input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date)
      ? input.date
      : (attempts[0]?.created_at ?? new Date()).toISOString().slice(0, 10);

  const studentsCol = db.collection<JournalStudentDoc>(COL.journalStudents);
  const entriesCol = db.collection<JournalEntryDoc>(COL.journalEntries);

  // Берём лучший результат каждого ученика по этой выдаче
  const seen = new Set<string>();
  let imported = 0;
  const now = new Date();

  for (const att of attempts) {
    const rawName = (att as { display_name?: string }).display_name ?? att.student_name;
    const fullName = cleanStudentDisplayName(rawName || "");
    if (fullName.length < 2) continue;
    const normalizedName = normalizeStudentName(fullName);
    if (seen.has(normalizedName)) continue;
    seen.add(normalizedName);

    let studentDoc = await studentsCol.findOne({
      owner_id: ownerId,
      class_name: targetClass,
      normalized_name: normalizedName,
    });

    if (!studentDoc) {
      const inserted = await studentsCol.insertOne({
        owner_id: ownerId,
        full_name: fullName,
        normalized_name: normalizedName,
        class_name: targetClass,
        source: "homework",
        created_at: now,
        updated_at: now,
      });
      studentDoc = {
        _id: inserted.insertedId,
        owner_id: ownerId,
        full_name: fullName,
        normalized_name: normalizedName,
        class_name: targetClass,
        source: "homework",
        created_at: now,
        updated_at: now,
      };
    }

    const studentId = studentDoc._id!.toHexString();
    const scaled = scaleHomeworkToTen(att.score, att.max_score || 1);
    const entryId = makeEntryId(ownerId, studentId, targetSubject, targetDate);

    await entriesCol.updateOne(
      { _id: entryId, owner_id: ownerId },
      {
        $set: {
          owner_id: ownerId,
          student_id: studentId,
          class_name: targetClass,
          subject: targetSubject,
          date: targetDate,
          score: scaled,
          attendance: null,
          note: `ДЗ: ${assignment.title} (${att.score}/${att.max_score})`.slice(0, 200),
          assignment_id: input.assignmentId,
          updated_at: now,
        },
      },
      { upsert: true },
    );
    imported++;
  }

  return { imported, date: targetDate, subject: targetSubject, className: targetClass };
}

const JOURNAL_SYNC_COOLDOWN_MS = 60_000;

/** Чтение полного состояния электронного журнала учителя (с троттлингом авто-синхронизации ФИО). */
export async function getJournalState(
  ownerId: string,
  options: { schoolId?: string | null; syncHomework?: boolean; className?: string; subject?: string } = {},
): Promise<JournalState> {
  if (options.syncHomework !== false) {
    const syncKey = `journal:sync:${ownerId}:${options.schoolId ?? ""}`;
    const cache = getServerCache();
    if (!cache.get<boolean>(syncKey)) {
      cache.set(syncKey, true, JOURNAL_SYNC_COOLDOWN_MS);
      await syncRosterFromHomework(ownerId, options.schoolId).catch(() => {});
    }
  }

  const db = await getDb();
  const [studentDocs, entryDocs, assignments, attempts, teacherClassDocs] = await Promise.all([
    db
      .collection<JournalStudentDoc>(COL.journalStudents)
      .find({ owner_id: ownerId })
      .sort({ class_name: 1, full_name: 1 })
      .limit(2000)
      .toArray(),
    db
      .collection<JournalEntryDoc>(COL.journalEntries)
      .find({ owner_id: ownerId })
      .sort({ date: 1 })
      .limit(10_000)
      .toArray(),
    db
      .collection<AssignmentDoc>(COL.assignments)
      .find(
        { owner_id: ownerId },
        { projection: { title: 1, subject: 1, grade: 1, class_name: 1, code: 1, created_at: 1 } },
      )
      .sort({ created_at: -1 })
      .limit(200)
      .toArray(),
    db
      .collection<AttemptDoc>(COL.assignmentAttempts)
      .find(
        { owner_id: ownerId },
        { projection: { assignment_id: 1, student_name: 1, score: 1, max_score: 1, created_at: 1 } },
      )
      .sort({ created_at: -1 })
      .limit(2000)
      .toArray(),
    COL.classes
      ? db
          .collection<TeacherClassDoc>(COL.classes)
          .find({ owner_id: ownerId })
          .sort({ year: -1, grade: 1, name: 1 })
          .limit(80)
          .toArray()
          .catch(() => [] as TeacherClassDoc[])
      : Promise.resolve([] as TeacherClassDoc[]),
  ]);

  const classesSet = new Set<string>();
  const teacherClassByName = new Map<string, TeacherClassDoc>();
  for (const tc of teacherClassDocs) {
    const name = tc.name?.trim();
    if (!name) continue;
    classesSet.add(name);
    if (!teacherClassByName.has(name.toLowerCase())) {
      teacherClassByName.set(name.toLowerCase(), tc);
    }
  }
  for (const s of studentDocs) classesSet.add(s.class_name);
  const classes = Array.from(classesSet).sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));

  // Собираем метаданные по каждому классу: плановый состав из teacher_classes + реальный состав из journal_students
  const studentsByClass = new Map<string, JournalStudentDoc[]>();
  for (const s of studentDocs) {
    const arr = studentsByClass.get(s.class_name) ?? [];
    arr.push(s);
    studentsByClass.set(s.class_name, arr);
  }

  const classMeta: Record<string, JournalClassMeta> = {};
  for (const clsName of classes) {
    const tc = teacherClassByName.get(clsName.toLowerCase());
    const list = studentsByClass.get(clsName) ?? [];
    let rosterBoysCount = 0;
    let rosterGirlsCount = 0;
    const rosterSubgroupCounts: Record<string, number> = {};
    for (const s of list) {
      if (s.gender === "M") rosterBoysCount += 1;
      else if (s.gender === "F") rosterGirlsCount += 1;
      const sg = cleanSubgroupValue(s.subgroup);
      if (sg) rosterSubgroupCounts[sg] = (rosterSubgroupCounts[sg] ?? 0) + 1;
    }

    const tcMode: SubgroupMode =
      tc?.subgroup_mode === "numbered" || tc?.subgroup_mode === "gender" ? tc.subgroup_mode : "none";
    const configuredSubgroups: ClassSubgroup[] = Array.isArray(tc?.subgroups)
      ? tc.subgroups
          .filter((sg) => sg && typeof sg.id === "string" && typeof sg.name === "string")
          .map((sg) => ({ id: sg.id, name: sg.name, count: typeof sg.count === "number" ? sg.count : null }))
      : [];

    // Дополняем список подгрупп реальными значениями из карточек учеников, чтобы фильтр никогда не терял подгруппу.
    const subgroupMap = new Map<string, ClassSubgroup>();
    for (const sg of configuredSubgroups) subgroupMap.set(sg.id, sg);
    for (const sgId of Object.keys(rosterSubgroupCounts)) {
      if (!subgroupMap.has(sgId)) {
        subgroupMap.set(sgId, {
          id: sgId,
          name: formatSubgroupLabel(sgId, "ru") || sgId,
          count: rosterSubgroupCounts[sgId] ?? null,
        });
      }
    }
    const subgroups = Array.from(subgroupMap.values());
    const inferredMode: SubgroupMode =
      tcMode !== "none"
        ? tcMode
        : subgroups.some((sg) => sg.id === "boys" || sg.id === "girls")
          ? "gender"
          : subgroups.length > 0
            ? "numbered"
            : "none";

    classMeta[clsName] = {
      classId: tc?._id ? tc._id.toString() : null,
      className: clsName,
      grade: typeof tc?.grade === "number" ? tc.grade : null,
      plannedStudentsCount: typeof tc?.students_count === "number" ? tc.students_count : null,
      plannedBoysCount: typeof tc?.boys_count === "number" ? tc.boys_count : null,
      plannedGirlsCount: typeof tc?.girls_count === "number" ? tc.girls_count : null,
      subgroupMode: inferredMode,
      subgroups,
      rosterCount: list.length,
      rosterBoysCount,
      rosterGirlsCount,
      rosterSubgroupCounts,
    };
  }

  const subjectsSet = new Set<string>();
  for (const e of entryDocs) subjectsSet.add(e.subject);
  for (const a of assignments) {
    if (a.subject) subjectsSet.add(cleanSubjectName(a.subject));
  }
  if (subjectsSet.size === 0) subjectsSet.add("Общий предмет");
  const subjects = Array.from(subjectsSet).sort((a, b) => a.localeCompare(b, "ru"));

  const activeSubject = options.subject ? cleanSubjectName(options.subject) : null;
  const activeClass = options.className ? options.className.trim() : null;

  const filteredEntries = entryDocs.filter((e) => {
    if (activeClass && e.class_name !== activeClass) return false;
    if (activeSubject && e.subject !== activeSubject) return false;
    return true;
  });

  const entriesByStudent = new Map<string, JournalEntryDoc[]>();
  const datesSet = new Set<string>();
  for (const e of filteredEntries) {
    datesSet.add(e.date);
    const arr = entriesByStudent.get(e.student_id) ?? [];
    arr.push(e);
    entriesByStudent.set(e.student_id, arr);
  }

  const dates = Array.from(datesSet).sort();

  const students: JournalStudentView[] = studentDocs
    .filter((s) => !activeClass || s.class_name === activeClass)
    .map((s) => {
      const id = s._id!.toHexString();
      const sEntries = entriesByStudent.get(id) ?? [];
      const scores = sEntries
        .map((e) => e.score)
        .filter((v): v is number => typeof v === "number" && v >= 1 && v <= 10);
      const averageScore =
        scores.length > 0
          ? Math.round((scores.reduce((acc, v) => acc + v, 0) / scores.length) * 10) / 10
          : null;
      const qualityPercent =
        scores.length > 0
          ? Math.round((scores.filter((v) => v >= 7).length / scores.length) * 100)
          : null;
      const presentCount = sEntries.filter(
        (e) => (typeof e.score === "number" && e.score >= 1 && e.score <= 10) || e.attendance === "present",
      ).length;
      const excusedCount = sEntries.filter((e) => e.attendance === "excused").length;
      const unexcusedCount = sEntries.filter((e) => e.attendance === "unexcused").length;
      const sickCount = sEntries.filter((e) => e.attendance === "sick").length;

      return {
        id,
        fullName: s.full_name,
        className: s.class_name,
        gender: cleanGenderValue(s.gender),
        subgroup: cleanSubgroupValue(s.subgroup),
        source: s.source,
        averageScore,
        scoresCount: scores.length,
        qualityPercent,
        presentCount,
        excusedCount,
        unexcusedCount,
        sickCount,
      };
    });

  // Агрегация выполненных ДЗ для кнопки «Импортировать баллы ДЗ в журнал»
  const attemptsByAssignment = new Map<string, { count: number; latest: Date }>();
  for (const att of attempts) {
    const prev = attemptsByAssignment.get(att.assignment_id);
    if (!prev) {
      attemptsByAssignment.set(att.assignment_id, { count: 1, latest: att.created_at });
    } else {
      prev.count++;
      if (att.created_at > prev.latest) prev.latest = att.created_at;
    }
  }

  const assignmentOptions: HomeworkAssignmentOption[] = assignments
    .map((a) => {
      const id = a._id?.toHexString() ?? "";
      const stat = attemptsByAssignment.get(id);
      return {
        id,
        title: a.title,
        subject: cleanSubjectName(a.subject),
        className: cleanClassName((a as { class_name?: string | null }).class_name, a.grade ?? null),
        attemptsCount: stat?.count ?? 0,
        latestDate: (stat?.latest ?? a.created_at).toISOString().slice(0, 10),
      };
    })
    .filter((a) => a.attemptsCount > 0);

  return {
    students,
    classes,
    classMeta,
    subjects,
    dates,
    entries: filteredEntries.map((e) => ({
      studentId: e.student_id,
      subject: e.subject,
      date: e.date,
      score: e.score,
      attendance: e.attendance,
      note: e.note,
      assignmentId: e.assignment_id,
      bilimclassSyncedAt:
        e.bilimclass_synced_at instanceof Date ? e.bilimclass_synced_at.toISOString() : null,
    })),
    assignments: assignmentOptions,
  };
}

function cellText(entry: JournalEntryView | undefined, lang: "ru" | "kz" = "ru"): string {
  if (!entry) return "";
  if (typeof entry.score === "number") return String(entry.score);
  if (entry.attendance) return ATTENDANCE_CODES[entry.attendance][lang];
  return "";
}

/** Экспорт электронного журнала в CSV (с защитой от формул Excel). */
export function exportJournalToCsv(
  state: JournalState,
  meta: { className?: string; subject?: string; lang?: "ru" | "kz" } = {},
): string {
  const lang = meta.lang ?? "ru";
  const dates = state.dates;
  const entryMap = new Map<string, JournalEntryView>();
  for (const e of state.entries) {
    entryMap.set(`${e.studentId}:${e.date}`, e);
  }

  const headers =
    lang === "kz"
      ? [
          "№",
          "Оқушының аты-жөні",
          "Сынып",
          "Топша",
          "Жынысы",
          ...dates,
          "Орташа балл (10)",
          "Сапа %",
          "Қатысты",
          "ДС (дәлелді)",
          "ДЖ (дәлелсіз)",
          "А (ауру)",
        ]
      : [
          "№",
          "ФИО ученика",
          "Класс",
          "Подгруппа",
          "Пол",
          ...dates,
          "Ср. балл (из 10)",
          "% качества",
          "Присутствовал",
          "УП (уваж.)",
          "НП (неуваж.)",
          "Б (болезнь)",
        ];

  const lines = [headers.map(escapeCsvValue).join(",")];
  state.students.forEach((st, idx) => {
    const dateCells = dates.map((d) => cellText(entryMap.get(`${st.id}:${d}`), lang));
    lines.push(
      [
        idx + 1,
        st.fullName,
        st.className,
        formatSubgroupLabel(st.subgroup ?? null, lang) || "—",
        formatGenderShort(st.gender ?? null, lang),
        ...dateCells,
        st.averageScore ?? "—",
        st.qualityPercent !== null ? `${st.qualityPercent}%` : "—",
        st.presentCount ?? 0,
        st.excusedCount,
        st.unexcusedCount,
        st.sickCount,
      ]
        .map(escapeCsvValue)
        .join(","),
    );
  });

  return "\uFEFF" + lines.join("\n");
}

/** Экспорт электронного журнала в официальный печатный документ Word (.docx, альбомная ориентация). */
export async function buildJournalDocx(
  state: JournalState,
  meta: { className?: string; subject?: string; teacherName?: string | null; lang?: "ru" | "kz" } = {},
): Promise<Buffer> {
  const lang = meta.lang ?? "ru";
  const dates = state.dates.slice(-14); // последние 14 дат для читаемости на листе A4
  const entryMap = new Map<string, JournalEntryView>();
  for (const e of state.entries) {
    entryMap.set(`${e.studentId}:${e.date}`, e);
  }

  const BORDER = { style: BorderStyle.SINGLE, size: 4, color: "94A3B8" };
  const BORDERS = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };

  const headerCells = [
    "#",
    lang === "kz" ? "Оқушының аты-жөні" : "ФИО ученика",
    ...dates.map((d) => d.slice(5)), // MM-DD
    lang === "kz" ? "Орт." : "Ср.",
    lang === "kz" ? "Сапа" : "Кач.",
    lang === "kz" ? "ДС/ДЖ/А" : "УП/НП/Б",
  ].map(
    (label) =>
      new TableCell({
        borders: BORDERS,
        shading: { type: ShadingType.CLEAR, fill: "1E3A8A" },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: label, bold: true, size: 18, color: "FFFFFF" })],
          }),
        ],
      }),
  );

  const bodyRows = state.students.map((st, idx) => {
    const rowValues = [
      String(idx + 1),
      st.fullName,
      ...dates.map((d) => cellText(entryMap.get(`${st.id}:${d}`), lang) || "·"),
      st.averageScore !== null ? String(st.averageScore) : "—",
      st.qualityPercent !== null ? `${st.qualityPercent}%` : "—",
      `${st.excusedCount}/${st.unexcusedCount}/${st.sickCount}`,
    ];
    return new TableRow({
      children: rowValues.map((val, colIdx) =>
        new TableCell({
          borders: BORDERS,
          children: [
            new Paragraph({
              alignment: colIdx === 1 ? AlignmentType.LEFT : AlignmentType.CENTER,
              children: [new TextRun({ text: val, size: 18, bold: colIdx === 1 })],
            }),
          ],
        }),
      ),
    });
  });

  const title =
    lang === "kz"
      ? `Электрондық журнал — ${meta.className || "Барлық сыныптар"} (${meta.subject || "Пән"})`
      : `Электронный журнал — ${meta.className || "Все классы"} (${meta.subject || "Предмет"})`;

  const legend =
    lang === "kz"
      ? "Шкала: 1–10 балл (ҚБ). Қатысу белгілері: ДС — дәлелді себеп, ДЖ — дәлелсіз себеп, А — ауруына байланысты."
      : "Шкала ФО: 1–10 баллов. Отметки посещаемости: УП — уважительная причина, НП — неуважительная причина, Б — по болезни.";

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.LANDSCAPE },
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            children: [new TextRun({ text: title, bold: true, size: 28, color: "1E3A8A" })],
          }),
          ...(meta.teacherName
            ? [
                new Paragraph({
                  spacing: { after: 120 },
                  children: [
                    new TextRun({
                      text: `${lang === "kz" ? "Педагог" : "Педагог"}: ${meta.teacherName}`,
                      size: 20,
                      color: "475569",
                    }),
                  ],
                }),
              ]
            : []),
          new Paragraph({
            spacing: { after: 180 },
            children: [new TextRun({ text: legend, italics: true, size: 18, color: "475569" })],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [new TableRow({ children: headerCells }), ...bodyRows],
          }),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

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
