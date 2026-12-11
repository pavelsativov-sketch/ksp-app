/** Список учеников журнала: синхронизация со школой, добавление, правка, подгруппы, удаление. */
import { COL, getDb, toObjectId } from "@/lib/mongo";
import { getVisibleSchoolClassNames } from "@/lib/school-permissions";
import type { AssignmentDoc } from "@/lib/assignments";
import type { ClassSubgroup, SubgroupMode, TeacherClassDoc } from "@/lib/classes";
import type { StudentGender } from "@/lib/bilimclass-sync";
import type { JournalEntryDoc, JournalStudentDoc, UnknownHomeworkName } from "./types";
import { cleanClassName, cleanGenderValue, cleanStudentDisplayName, cleanSubgroupValue, normalizeStudentName } from "./names";
import { resolveSchoolMirror } from "./school-copy";

/**
 * Ученики школы только из классов, которые пользователь вправе видеть
 * (все классы или назначенные). Без прав — никого: раньше в журнал любого
 * участника копировался весь список учеников школы.
 */
async function loadVisibleSchoolStudents(
  userId: string,
  schoolId: string,
): Promise<{ _id?: unknown; full_name?: string; class_name?: string; gender?: "M" | "F"; subgroup?: string | null }[]> {
  try {
    const classNames = await getVisibleSchoolClassNames(userId, schoolId);
    if (classNames.length === 0) return [];
    const db = await getDb();
    return await db
      .collection<{ _id?: unknown; full_name?: string; class_name?: string; gender?: "M" | "F"; subgroup?: string | null }>(COL.students)
      .find({ school_id: schoolId, class_name: { $in: classNames } })
      .limit(1000)
      .toArray();
  } catch {
    return [];
  }
}

/**
 * Пополняет базу учеников журнала из школьного списка (классы, видимые учителю).
 * ФИО, которые ученики сами набрали в ДЗ, больше не создают учеников автоматически —
 * они попадают в «неизвестные имена» (listUnknownHomeworkNames), учитель подтверждает их сам.
 */
export async function syncRosterFromHomework(
  ownerId: string,
  schoolId?: string | null,
): Promise<{ added: number; total: number }> {
  const db = await getDb();
  const studentsCol = db.collection<JournalStudentDoc>(COL.journalStudents);
  const schoolStudents =
    schoolId && /^[0-9a-f]{24}$/i.test(schoolId) ? await loadVisibleSchoolStudents(ownerId, schoolId) : [];

  const candidates = new Map<
    string,
    { fullName: string; normalizedName: string; className: string; gender: StudentGender; subgroup: string | null; schoolStudentId: string | null }
  >();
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
        schoolStudentId: st._id ? String(st._id) : null,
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
          source: "school",
          school_student_id: item.schoolStudentId,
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

/** Класс выдачи ДЗ, как его видит журнал. */
export function assignmentClassName(assignment: AssignmentDoc | undefined): string {
  return cleanClassName((assignment as { class_name?: string | null } | undefined)?.class_name, assignment?.grade ?? null);
}

/** Чистая часть: имена попыток ДЗ, которых нет в списке класса (ни по ФИО, ни по сопоставлению). */
export function findUnknownNames(
  attempts: { name: string; className: string }[],
  roster: Pick<JournalStudentDoc, "class_name" | "normalized_name" | "aliases">[],
): UnknownHomeworkName[] {
  const known = new Set<string>();
  for (const st of roster) {
    for (const n of [st.normalized_name, ...(st.aliases ?? [])]) known.add(`${st.class_name.toLowerCase()}::${normalizeStudentName(n)}`);
  }
  const unknown = new Map<string, UnknownHomeworkName>();
  for (const a of attempts) {
    const fullName = cleanStudentDisplayName(a.name);
    if (fullName.length < 2) continue;
    const key = `${a.className.toLowerCase()}::${normalizeStudentName(fullName)}`;
    if (known.has(key)) continue;
    const prev = unknown.get(key);
    if (prev) prev.attempts += 1;
    else unknown.set(key, { fullName, className: a.className, attempts: 1 });
  }
  return [...unknown.values()].sort((x, y) => x.className.localeCompare(y.className, "ru", { numeric: true }) || x.fullName.localeCompare(y.fullName, "ru"));
}

/** Сопоставить имя из ДЗ с учеником журнала: дальше его попытки попадают этому ученику. */
export async function matchHomeworkName(ownerId: string, input: { studentId: string; fullName: string }): Promise<boolean> {
  const oid = toObjectId(input.studentId);
  const alias = normalizeStudentName(cleanStudentDisplayName(input.fullName));
  if (!oid || alias.length < 2) return false;
  const db = await getDb();
  const res = await db
    .collection<JournalStudentDoc>(COL.journalStudents)
    .updateOne({ _id: oid, owner_id: ownerId }, { $addToSet: { aliases: alias }, $set: { updated_at: new Date() } });
  return res.matchedCount > 0;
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
  const doc = await db.collection<JournalStudentDoc>(COL.journalStudents).findOne({ _id: oid, owner_id: ownerId });
  const mirror = doc ? await resolveSchoolMirror(db, ownerId, doc).catch(() => null) : null;
  const res = await db.collection<JournalStudentDoc>(COL.journalStudents).deleteOne({
    _id: oid,
    owner_id: ownerId,
  });
  if (res.deletedCount > 0) {
    await db.collection<JournalEntryDoc>(COL.journalEntries).deleteMany({
      owner_id: ownerId,
      student_id: studentId,
    });
    // Копии отметок этого учителя в школьной аналитике удаляем вместе с учеником журнала.
    if (mirror) {
      // Только копии из журнала: с меткой journal_student_id или старые — с id журнала вместо id школы.
      const copies = { school_id: mirror.schoolId, $or: [{ journal_student_id: studentId }, { student_id: studentId }] };
      await Promise.all([
        db.collection(COL.attendance).deleteMany({ ...copies, recorded_by: ownerId }),
        db.collection(COL.schoolGrades).deleteMany({ ...copies, teacher_id: ownerId, type: "current" }),
      ]);
    }
    return true;
  }
  return false;
}
