import "server-only";
import { COL, getDb, toObjectId } from "@/lib/mongo";
import { ingestRecords, schoolIdFor } from "@/lib/performance/ingest";
import {
  makeEntryId,
  normalizeStudentName,
  type JournalEntryDoc,
  type JournalStudentDoc,
} from "@/lib/journal";
import type { AssignmentDoc, AttemptDoc } from "@/lib/assignments";
import type { ParsedOfflineImport } from "./offline-results";

export interface OfflinePersistResult {
  studentsProcessed: number;
  performanceSaved: number;
  performanceUpdated: number;
  journalStudentsAdded: number;
  journalGradesWritten: number;
  assignmentAttemptsSaved: number;
}

/**
 * Persists parsed offline student submissions across all 3 teacher tools:
 *  1. Performance analytics & gap detection (`performance_results`)
 *  2. Electronic journal (`journal_students` + `journal_entries`, 1–10 FO scale)
 *  3. Matching online assignment attempts (`assignment_attempts`), when linked
 */
export async function persistOfflineImport(
  ownerId: string,
  parsed: ParsedOfflineImport,
): Promise<OfflinePersistResult> {
  if (parsed.rows.length === 0) {
    return {
      studentsProcessed: 0,
      performanceSaved: 0,
      performanceUpdated: 0,
      journalStudentsAdded: 0,
      journalGradesWritten: 0,
      assignmentAttemptsSaved: 0,
    };
  }

  const [perfResult, schoolId, db] = await Promise.all([
    ingestRecords(ownerId, parsed.performanceRecords),
    schoolIdFor(ownerId),
    getDb(),
  ]);

  const studentsCol = db.collection<JournalStudentDoc>(COL.journalStudents);
  const entriesCol = db.collection<JournalEntryDoc>(COL.journalEntries);
  const assignmentsCol = db.collection<AssignmentDoc>(COL.assignments);
  const attemptsCol = db.collection<AttemptDoc>(COL.assignmentAttempts);

  let journalStudentsAdded = 0;
  let journalGradesWritten = 0;
  let assignmentAttemptsSaved = 0;
  const now = new Date();

  // Cache owned assignments referenced by imported rows
  const assignmentCache = new Map<string, AssignmentDoc | null>();
  async function resolveOwnedAssignment(id: string | null, code: string | null): Promise<AssignmentDoc | null> {
    const cacheKey = id || code || "";
    if (!cacheKey) return null;
    if (assignmentCache.has(cacheKey)) return assignmentCache.get(cacheKey)!;
    let doc: AssignmentDoc | null = null;
    if (id) {
      const oid = toObjectId(id);
      if (oid) doc = await assignmentsCol.findOne({ _id: oid, owner_id: ownerId });
    }
    if (!doc && code && /^\d{6}$/.test(code)) {
      doc = await assignmentsCol.findOne({ code, owner_id: ownerId });
    }
    assignmentCache.set(cacheKey, doc);
    return doc;
  }

  for (const row of parsed.rows) {
    const normalizedName = normalizeStudentName(row.studentName);

    // 1. Upsert student into electronic journal roster
    const existing = await studentsCol.findOne({
      owner_id: ownerId,
      class_name: row.className,
      normalized_name: normalizedName,
    });

    let studentId: string;
    if (existing?._id) {
      studentId = existing._id.toHexString();
    } else {
      const inserted = await studentsCol.insertOne({
        owner_id: ownerId,
        school_id: schoolId ?? null,
        full_name: row.studentName,
        normalized_name: normalizedName,
        class_name: row.className,
        source: "homework",
        created_at: now,
        updated_at: now,
      });
      studentId = inserted.insertedId.toHexString();
      journalStudentsAdded += 1;
    }

    // 2. Write 1–10 FO grade into journal_entries
    const entryId = makeEntryId(ownerId, studentId, row.subject, row.date);
    const weakTopics = row.gaps.filter((g) => g.level === "gap").map((g) => g.topic);
    const noteBase = `${row.workTitle}: ${row.score}/${row.maxScore} б. (${row.scorePct}%, офлайн)`;
    const note = weakTopics.length > 0
      ? `${noteBase} · Пробелы: ${weakTopics.slice(0, 2).join(", ")}`.slice(0, 220)
      : noteBase.slice(0, 220);

    await entriesCol.updateOne(
      { _id: entryId },
      {
        $set: {
          owner_id: ownerId,
          student_id: studentId,
          class_name: row.className,
          subject: row.subject,
          date: row.date,
          score: row.grade10,
          attendance: null,
          note,
          assignment_id: row.assignmentId ?? null,
          updated_at: now,
        },
      },
      { upsert: true },
    );
    journalGradesWritten += 1;

    // 3. If linked to an owned assignment, record attempt in assignment_attempts
    const assignment = await resolveOwnedAssignment(row.assignmentId, row.assignmentCode);
    if (assignment?._id) {
      const assignIdHex = assignment._id.toHexString();
      const studentKey = row.studentName.trim().toLowerCase();
      const existingAttempt = await attemptsCol.findOne({
        assignment_id: assignIdHex,
        owner_id: ownerId,
        student_name: studentKey,
      });

      const isNew = !existingAttempt;
      const bestScore = existingAttempt ? Math.max(existingAttempt.score, row.score) : row.score;
      const shouldReplaceBest = !existingAttempt || row.score >= existingAttempt.score;

      await attemptsCol.updateOne(
        { assignment_id: assignIdHex, owner_id: ownerId, student_name: studentKey },
        {
          $set: {
            assignment_id: assignIdHex,
            owner_id: ownerId,
            student_name: studentKey,
            display_name: row.studentName,
            last_score: row.score,
            last_max_score: row.maxScore,
            last_per_task: row.perTask,
            last_submitted_at: now,
            ...(shouldReplaceBest
              ? {
                  score: bestScore,
                  max_score: row.maxScore,
                  per_task: row.perTask,
                }
              : {}),
          },
          $inc: { attempts: 1 },
          $setOnInsert: {
            answers: [],
            created_at: now,
          },
        },
        { upsert: true },
      );

      if (isNew) {
        await assignmentsCol.updateOne(
          { _id: assignment._id },
          { $inc: { attempts_count: 1 } },
        );
      }
      assignmentAttemptsSaved += 1;
    }
  }

  return {
    studentsProcessed: parsed.rows.length,
    performanceSaved: perfResult.saved,
    performanceUpdated: perfResult.updated,
    journalStudentsAdded,
    journalGradesWritten,
    assignmentAttemptsSaved,
  };
}
