import { beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { createMongoMock, matchesFilter } from "../helpers/mongo-mock";

const mocks = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("@/lib/mongo", async (original) => ({
  ...(await original<typeof import("@/lib/mongo")>()),
  getDb: mocks.getDb,
}));

import { findUnknownNames, normalizeStudentName, quarterOfDate, schoolAttendanceCopy, setJournalCell } from "@/lib/journal";

const OWNER = "a".repeat(24);
const SCHOOL = "b".repeat(24);

function setupDb() {
  const mongo = createMongoMock();
  const base = mongo.db.collection.bind(mongo.db);
  mocks.getDb.mockResolvedValue({
    collection: (name: string) => {
      const col = mongo.collection(name);
      col.updateOne = vi.fn(async (filter: Record<string, unknown>, update: Record<string, unknown>, options?: { upsert?: boolean }) => {
        const doc = col.docs.find((d) => matchesFilter(d, filter));
        if (doc) {
          Object.assign(doc, update.$set ?? {});
          return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
        }
        if (!options?.upsert) return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
        col.docs.push({ _id: new ObjectId(), ...filter, ...(update.$setOnInsert as object), ...(update.$set as object) });
        return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
      });
      return base(name);
    },
  });
  return mongo;
}

beforeEach(() => vi.clearAllMocks());

describe("journal → school copies", () => {
  it("quarter from the date, sick stays sick, school student id, symmetric delete", async () => {
    const mongo = setupDb();
    const journalId = new ObjectId();
    const schoolStudentId = new ObjectId();
    mongo.collection("journal_students").docs.push({
      _id: journalId, owner_id: OWNER, school_id: SCHOOL, full_name: "Иванов Иван", normalized_name: "иванов иван", class_name: "7А",
      source: "manual", created_at: new Date(), updated_at: new Date(),
    });
    mongo.collection("students").docs.push({ _id: schoolStudentId, school_id: SCHOOL, full_name: "Иванов Иван", class_name: "7А" });

    await setJournalCell(OWNER, { studentId: journalId.toHexString(), subject: "Математика", date: "2026-12-08", score: 8 });
    const grades = mongo.collection("school_grades").docs;
    expect(grades).toHaveLength(1);
    expect(grades[0]).toMatchObject({ student_id: schoolStudentId.toHexString(), journal_student_id: journalId.toHexString(), quarter: 2 });

    await setJournalCell(OWNER, { studentId: journalId.toHexString(), subject: "Математика", date: "2026-12-08", attendance: "sick" });
    expect(mongo.collection("school_grades").docs).toHaveLength(0);
    const att = mongo.collection("attendance").docs;
    expect(att).toHaveLength(1);
    expect(att[0]).toMatchObject({ student_id: schoolStudentId.toHexString(), status: "absent_excused", reason: "sick" });

    await setJournalCell(OWNER, { studentId: journalId.toHexString(), subject: "Математика", date: "2026-12-08", score: null, attendance: null });
    expect(mongo.collection("attendance").docs).toHaveLength(0);
    expect(mongo.collection("school_grades").docs).toHaveLength(0);
  });

  it("maps dates to Kazakhstan school quarters", () => {
    expect([quarterOfDate("2026-09-15"), quarterOfDate("2026-11-20"), quarterOfDate("2027-02-01"), quarterOfDate("2027-04-20")]).toEqual([1, 2, 3, 4]);
    expect(schoolAttendanceCopy(false, "sick")).toEqual({ status: "absent_excused", reason: "sick" });
    expect(schoolAttendanceCopy(false, "excused")).toEqual({ status: "absent_excused", reason: null });
    expect(schoolAttendanceCopy(true, null)).toEqual({ status: "present", reason: null });
  });
});

describe("unknown homework names", () => {
  it("lists typed names missing from the roster instead of creating students", () => {
    const roster = [
      { class_name: "7А", normalized_name: normalizeStudentName("Иванов Иван") },
      { class_name: "7А", normalized_name: normalizeStudentName("Петров Пётр"), aliases: ["петя"] },
    ];
    const unknown = findUnknownNames(
      [
        { name: "иванов  иван", className: "7А" },
        { name: "Петров Петр", className: "7А" },
        { name: "Петя", className: "7А" },
        { name: "Сидоров", className: "7А" },
        { name: "Сидоров", className: "7А" },
      ],
      roster,
    );
    expect(unknown).toEqual([{ fullName: "Сидоров", className: "7А", attempts: 2 }]);
  });
});
