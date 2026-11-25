import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  visible: [] as string[],
  studentFilters: [] as unknown[],
  upserts: [] as { class_name: string; normalized_name: string }[],
}));

vi.mock("@/lib/school-permissions", () => ({
  getVisibleSchoolClassNames: async () => mock.visible,
}));

vi.mock("@/lib/mongo", () => {
  const cursor = (rows: unknown[]) => {
    const c = { sort: () => c, limit: () => c, toArray: async () => rows };
    return c;
  };
  return {
    COL: { journalStudents: "journal_students", assignmentAttempts: "attempts", assignments: "assignments", students: "students" },
    toObjectId: () => null,
    getDb: async () => ({
      collection: (name: string) => ({
        find: (filter: unknown) => {
          if (name !== "students") return cursor([]);
          mock.studentFilters.push(filter);
          return cursor([{ full_name: "Асан Беков", class_name: "5А" }]);
        },
        updateOne: async (filter: { class_name: string; normalized_name: string }) => {
          mock.upserts.push(filter);
          return { upsertedCount: 1 };
        },
        countDocuments: async () => mock.upserts.length,
      }),
    }),
  };
});

import { syncRosterFromHomework } from "@/lib/journal";

const SCHOOL = "a".repeat(24);

beforeEach(() => {
  mock.visible = [];
  mock.studentFilters = [];
  mock.upserts = [];
});

describe("syncRosterFromHomework school roster", () => {
  it("copies no school students when the user sees no classes", async () => {
    const res = await syncRosterFromHomework("teacher", SCHOOL);
    expect(mock.studentFilters).toEqual([]);
    expect(res.added).toBe(0);
  });

  it("reads only students of the classes visible to the user", async () => {
    mock.visible = ["5А"];
    const res = await syncRosterFromHomework("teacher", SCHOOL);
    expect(mock.studentFilters).toEqual([{ school_id: SCHOOL, class_name: { $in: ["5А"] } }]);
    expect(res.added).toBe(1);
  });
});
