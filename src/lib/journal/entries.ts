/** Ячейки журнала: оценки, посещаемость, «все присутствуют», синхронизация с BilimClass, импорт ДЗ. */
import { COL, getDb, toObjectId } from "@/lib/mongo";
import type { AssignmentDoc, AttemptDoc } from "@/lib/assignments";
import type { StudentGender } from "@/lib/bilimclass-sync";
import type { AttendanceStatus, JournalEntryDoc, JournalStudentDoc } from "./types";
import { cleanClassName, cleanGenderValue, cleanStudentDisplayName, cleanSubgroupValue, cleanSubjectName, makeEntryId, normalizeStudentName, scaleHomeworkToTen } from "./names";
import { mirrorStudentFilter, quarterOfDate, resolveSchoolMirror, schoolAttendanceCopy } from "./school-copy";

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

  // Удаление копий симметрично записи: та же школа и тот же id ученика (без «сирот»).
  const mirror = await resolveSchoolMirror(db, ownerId, student);

  if (!hasScore && !hasAttendance) {
    await entriesCol.deleteOne({ _id: entryId, owner_id: ownerId });
    if (mirror) {
      const who = { school_id: mirror.schoolId, student_id: mirrorStudentFilter(mirror), date: input.date, subject };
      await Promise.all([
        db.collection(COL.attendance).deleteMany(who),
        db.collection(COL.schoolGrades).deleteMany({ ...who, type: "current" }),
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
  if (mirror) {
    const copy = schoolAttendanceCopy(hasScore, input.attendance);
    const who = { school_id: mirror.schoolId, student_id: mirror.studentId, date: input.date, subject };
    // Старая копия с id журнала (до связи с учеником школы) больше не нужна.
    if (mirror.studentId !== mirror.journalStudentId) {
      const legacy = { school_id: mirror.schoolId, student_id: mirror.journalStudentId, date: input.date, subject };
      await Promise.all([
        db.collection(COL.attendance).deleteMany(legacy),
        db.collection(COL.schoolGrades).deleteMany({ ...legacy, type: "current" }),
      ]);
    }
    await db.collection(COL.attendance).updateOne(
      who,
      {
        $set: {
          ...who,
          journal_student_id: mirror.journalStudentId,
          student_name: student.full_name,
          class_name: student.class_name,
          status: copy.status,
          reason: copy.reason,
          recorded_by: ownerId,
        },
        $setOnInsert: { created_at: now },
      },
      { upsert: true },
    );

    if (hasScore) {
      await db.collection(COL.schoolGrades).updateOne(
        { ...who, type: "current" },
        {
          $set: {
            ...who,
            journal_student_id: mirror.journalStudentId,
            student_name: student.full_name,
            class_name: student.class_name,
            teacher_id: ownerId,
            quarter: quarterOfDate(input.date),
            type: "current",
            score: input.score!,
            max_score: 10,
            updated_at: now,
          },
          $setOnInsert: { created_at: now },
        },
        { upsert: true },
      );
    } else {
      await db.collection(COL.schoolGrades).deleteMany({ ...who, type: "current" });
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

    const mirror = await resolveSchoolMirror(db, ownerId, student).catch(() => null);
    if (mirror) {
      const who = { school_id: mirror.schoolId, student_id: mirror.studentId, date: input.date, subject };
      await db
        .collection(COL.attendance)
        .updateOne(
          who,
          {
            $set: {
              ...who,
              journal_student_id: mirror.journalStudentId,
              student_name: student.full_name,
              class_name: student.class_name,
              status: "present",
              reason: null,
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
 * Ученики ищутся по ФИО и сопоставлениям; незнакомые имена не создаются, а возвращаются
 * в unknown — учитель подтверждает их в блоке «Неизвестные имена».
 */
export async function importAssignmentToJournal(
  ownerId: string,
  input: {
    assignmentId: string;
    className?: string;
    subject?: string;
    date?: string;
  },
): Promise<{ imported: number; date: string; subject: string; className: string; unknown: string[] }> {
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
  const unknown: string[] = [];
  let imported = 0;
  const now = new Date();

  for (const att of attempts) {
    const rawName = (att as { display_name?: string }).display_name ?? att.student_name;
    const fullName = cleanStudentDisplayName(rawName || "");
    if (fullName.length < 2) continue;
    const normalizedName = normalizeStudentName(fullName);
    if (seen.has(normalizedName)) continue;
    seen.add(normalizedName);

    const studentDoc = await studentsCol.findOne({
      owner_id: ownerId,
      class_name: targetClass,
      $or: [{ normalized_name: normalizedName }, { aliases: normalizedName }],
    });
    if (!studentDoc) {
      unknown.push(fullName);
      continue;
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

  return { imported, date: targetDate, subject: targetSubject, className: targetClass, unknown };
}
