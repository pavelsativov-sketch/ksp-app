/** Чтение полного состояния электронного журнала учителя. */
import { COL, getDb } from "@/lib/mongo";
import { getServerCache } from "@/lib/perf/ttl-cache";
import type { AssignmentDoc, AttemptDoc } from "@/lib/assignments";
import type { ClassSubgroup, SubgroupMode, TeacherClassDoc } from "@/lib/classes";
import { formatSubgroupLabel } from "@/lib/bilimclass-sync";
import type { HomeworkAssignmentOption, JournalClassMeta, JournalEntryDoc, JournalState, JournalStudentDoc, JournalStudentView } from "./types";
import { cleanGenderValue, cleanSubgroupValue, cleanSubjectName } from "./names";
import { assignmentClassName, findUnknownNames, syncRosterFromHomework } from "./roster";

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
        { projection: { assignment_id: 1, student_name: 1, display_name: 1, score: 1, max_score: 1, created_at: 1 } },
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
        className: assignmentClassName(a),
        attemptsCount: stat?.count ?? 0,
        latestDate: (stat?.latest ?? a.created_at).toISOString().slice(0, 10),
      };
    })
    .filter((a) => a.attemptsCount > 0);

  const assignmentById = new Map(assignments.map((a) => [a._id?.toHexString() ?? "", a]));
  const unknownNames = findUnknownNames(
    attempts.map((at) => ({
      name: (at as { display_name?: string }).display_name ?? at.student_name ?? "",
      className: assignmentClassName(assignmentById.get(at.assignment_id)),
    })),
    studentDocs,
  ).slice(0, 100);

  return {
    unknownNames,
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
