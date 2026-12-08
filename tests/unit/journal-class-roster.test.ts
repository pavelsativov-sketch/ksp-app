import { beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { createMongoMock, matchesFilter } from "../helpers/mongo-mock";

const mocks = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("@/lib/mongo", async (original) => ({
  ...(await original<typeof import("@/lib/mongo")>()),
  getDb: mocks.getDb,
}));

import {
  addJournalStudents,
  getJournalState,
  markAllPresentInJournal,
  markJournalEntriesSynced,
  setJournalCell,
  splitClassSubgroups,
  updateJournalStudent,
} from "@/lib/journal";

const OWNER = "a".repeat(24);

function setupDb() {
  const mongo = createMongoMock();
  const baseCollection = mongo.db.collection.bind(mongo.db);
  // В базовом createMongoMock() updateOne не поддерживает { upsert: true } и $setOnInsert.
  const wrappedDb = {
    collection: (name: string) => {
      const col = mongo.collection(name);
      if (!(col as unknown as { __upsertPatched?: boolean }).__upsertPatched) {
        (col as unknown as { __upsertPatched?: boolean }).__upsertPatched = true;
        col.updateOne = vi.fn(
          async (
            filter: Record<string, unknown>,
            update: Record<string, unknown>,
            options?: { upsert?: boolean },
          ) => {
            const doc = col.docs.find((d) => matchesFilter(d, filter));
            if (doc) {
              if (update.$set) Object.assign(doc, update.$set);
              if (update.$unset) for (const k of Object.keys(update.$unset)) delete doc[k];
              return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
            }
            if (options?.upsert) {
              const created: Record<string, unknown> = {
                ...filter,
                ...(update.$setOnInsert as Record<string, unknown> | undefined),
                ...(update.$set as Record<string, unknown> | undefined),
              };
              if (!created._id) created._id = new ObjectId();
              col.docs.push(created);
              return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1, upsertedId: created._id };
            }
            return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
          },
        );
      }
      return baseCollection(name);
    },
  };
  mocks.getDb.mockResolvedValue(wrappedDb);
  return mongo;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Журнал: интеграция с классами, подгруппы, М/Ж, перекличка и статус BilimClass", () => {
  it("подтягивает заведённый класс (teacher_classes) в журнал даже до добавления учеников", async () => {
    const mongo = setupDb();
    mongo.collection("teacher_classes").docs.push({
      _id: new ObjectId(),
      owner_id: OWNER,
      name: "7А",
      grade: 7,
      year: 2026,
      students_count: 26,
      boys_count: 14,
      girls_count: 12,
      subgroup_mode: "numbered",
      subgroups: [
        { id: "1", name: "1 подгруппа", count: 13 },
        { id: "2", name: "2 подгруппа", count: 13 },
      ],
      created_at: new Date(),
      updated_at: new Date(),
    });

    const state = await getJournalState(OWNER, { syncHomework: false });
    expect(state.classes).toContain("7А");
    expect(state.classMeta?.["7А"]).toMatchObject({
      className: "7А",
      plannedStudentsCount: 26,
      plannedBoysCount: 14,
      plannedGirlsCount: 12,
      subgroupMode: "numbered",
      rosterCount: 0,
    });
    expect(state.classMeta?.["7А"]?.subgroups).toHaveLength(2);
  });

  it("делит учеников класса на подгруппы (по алфавиту, по полу и сбалансированно)", async () => {
    setupDb();
    await addJournalStudents(OWNER, {
      className: "7А",
      students: [
        { fullName: "Алиев Санжар", gender: "M" },
        { fullName: "Ахметова Айгерим", gender: "F" },
        { fullName: "Беков Данияр", gender: "M" },
        { fullName: "Каримова Диана", gender: "F" },
      ],
    });

    // 1. Деление «Мальчики / Девочки»
    const byGender = await splitClassSubgroups(OWNER, { className: "7А", mode: "gender" });
    expect(byGender.counts).toEqual({ boys: 2, girls: 2 });

    let state = await getJournalState(OWNER, { syncHomework: false, className: "7А" });
    expect(state.students.filter((s) => s.subgroup === "boys")).toHaveLength(2);
    expect(state.students.filter((s) => s.subgroup === "girls")).toHaveLength(2);

    // 2. Сбалансированное деление на 1 и 2 подгруппы (по 1 М и 1 Ж в каждой)
    const balanced = await splitClassSubgroups(OWNER, { className: "7А", mode: "balanced" });
    expect(balanced.counts).toEqual({ "1": 2, "2": 2 });

    state = await getJournalState(OWNER, { syncHomework: false, className: "7А" });
    const g1 = state.students.filter((s) => s.subgroup === "1");
    const g2 = state.students.filter((s) => s.subgroup === "2");
    expect(g1.filter((s) => s.gender === "M")).toHaveLength(1);
    expect(g1.filter((s) => s.gender === "F")).toHaveLength(1);
    expect(g2.filter((s) => s.gender === "M")).toHaveLength(1);
    expect(g2.filter((s) => s.gender === "F")).toHaveLength(1);
  });

  it("отмечает всех присутствующими без затирания оценок и отслеживает статус дублирования в BilimClass", async () => {
    setupDb();
    await addJournalStudents(OWNER, {
      className: "8Б",
      students: [
        { fullName: "Алиев Санжар", gender: "M", subgroup: "1" },
        { fullName: "Ахметова Айгерим", gender: "F", subgroup: "1" },
        { fullName: "Беков Данияр", gender: "M", subgroup: "2" },
      ],
    });

    const initial = await getJournalState(OWNER, { syncHomework: false, className: "8Б" });
    const [st1, st2, st3] = initial.students;
    expect(st1 && st2 && st3).toBeTruthy();

    // Обновляем пол и подгруппу напрямую
    await updateJournalStudent(OWNER, st3!.id, { subgroup: "1" });

    // Ставим 9 баллов первому ученику
    await setJournalCell(OWNER, {
      studentId: st1!.id,
      subject: "Информатика",
      date: "2026-12-08",
      score: 9,
    });

    // Отмечаем всех остальных в 1 подгруппе присутствующими
    const bulk = await markAllPresentInJournal(OWNER, {
      className: "8Б",
      subject: "Информатика",
      date: "2026-12-08",
      subgroup: "1",
    });
    expect(bulk).toEqual({ marked: 2, alreadyMarked: 1 });

    // Помечаем записи как продублированные в BilimClass
    await markJournalEntriesSynced(OWNER, {
      className: "8Б",
      subject: "Информатика",
      date: "2026-12-08",
    });

    let afterSync = await getJournalState(OWNER, {
      syncHomework: false,
      className: "8Б",
      subject: "Информатика",
    });
    expect(afterSync.entries).toHaveLength(3);
    expect(afterSync.entries.every((e) => Boolean(e.bilimclassSyncedAt))).toBe(true);
    expect(afterSync.students.every((s) => s.presentCount === 1)).toBe(true);

    // После изменения ячейки флаг синхронизации сбрасывается (требуется повторное дублирование)
    await setJournalCell(OWNER, {
      studentId: st2!.id,
      subject: "Информатика",
      date: "2026-12-08",
      attendance: "sick",
    });
    afterSync = await getJournalState(OWNER, {
      syncHomework: false,
      className: "8Б",
      subject: "Информатика",
    });
    const edited = afterSync.entries.find((e) => e.studentId === st2!.id);
    expect(edited?.attendance).toBe("sick");
    expect(edited?.bilimclassSyncedAt).toBeNull();
  });
});
