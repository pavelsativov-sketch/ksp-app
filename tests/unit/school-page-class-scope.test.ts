import { beforeEach, describe, expect, it, vi } from "vitest";

const SCHOOL_ID = "65f100000000000000000001";

const state = vi.hoisted(() => ({
  userId: "teacher-1",
  stores: new Map<string, Record<string, unknown>[]>(),
  calls: [] as { fn: string; args: unknown[] }[],
}));

function matches(doc: Record<string, unknown>, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([key, value]) => doc[key] === value);
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/mongo", () => ({
  COL: { schoolMembers: "school_members", schoolClassAssignments: "school_class_assignments", students: "students" },
  isMongoConfigured: () => true,
  getClient: async () => ({}),
  getDb: async () => ({
    collection: (name: string) => {
      const rows = state.stores.get(name) ?? [];
      return {
        findOne: async (filter: Record<string, unknown>) => rows.find((doc) => matches(doc, filter)) ?? null,
        find: (filter: Record<string, unknown>) => {
          const found = rows.filter((doc) => matches(doc, filter));
          const cursor = { project: () => cursor, sort: () => cursor, toArray: async () => found };
          return cursor;
        },
        distinct: async () => ["5А", "7Б", "9В"],
      };
    },
  }),
}));
vi.mock("@/lib/admin/auth", () => ({ getPlatformRole: async () => null }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => ({ id: state.userId, email: "u@example.invalid" }) }));
vi.mock("@/lib/i18n/server", () => ({ getDict: async () => ({ locale: "ru" }) }));
vi.mock("@/lib/school/active", () => ({
  getActiveSchool: async () => ({ _id: { toString: () => SCHOOL_ID }, name: "Школа", academic_year: "2026-2027" }),
  formatSchoolSubtitle: () => "",
}));
vi.mock("@/lib/journal", () => ({ getTeacherJournalAnalytics: async () => ({}) }));
vi.mock("@/lib/school-analytics", () => {
  const record = (fn: string, value: unknown) => async (...args: unknown[]) => {
    state.calls.push({ fn, args });
    return value;
  };
  return {
    getAttendanceSummary: record("getAttendanceSummary", []),
    getAttendancePerClass: record("getAttendancePerClass", []),
    getAttendancePerDay: record("getAttendancePerDay", []),
    getCurriculumProgress: record("getCurriculumProgress", []),
  };
});

import AttendancePage from "@/app/school/attendance/page";
import CurriculumPage from "@/app/school/curriculum/page";
import { getReadableClassScope } from "@/lib/school-permissions";
import { resolveSchoolPeriod } from "@/lib/school/period";
import type { SchoolMemberDoc } from "@/lib/school";

function seed() {
  state.stores.set("school_members", [
    { school_id: SCHOOL_ID, user_id: "teacher-1", role: "teacher", full_name: "Учитель" },
    { school_id: SCHOOL_ID, user_id: "deputy-1", role: "deputy", full_name: "Завуч" },
    { school_id: SCHOOL_ID, user_id: "admin-0", role: "admin", full_name: "Админ", granted_permissions: [] },
  ]);
  state.stores.set("school_class_assignments", [
    { school_id: SCHOOL_ID, teacher_id: "teacher-1", class_name: "7Б", active: true },
    { school_id: SCHOOL_ID, teacher_id: "teacher-2", class_name: "9В", active: true },
  ]);
  state.stores.set("students", [
    { school_id: SCHOOL_ID, full_name: "Ученик 7Б", class_name: "7Б", status: "active" },
    { school_id: SCHOOL_ID, full_name: "Ученик 9В", class_name: "9В", status: "active" },
  ]);
}

function member(userId: string): SchoolMemberDoc {
  return state.stores.get("school_members")!.find((m) => m.user_id === userId) as unknown as SchoolMemberDoc;
}

beforeEach(() => {
  state.calls = [];
  seed();
});

describe("getReadableClassScope", () => {
  it("учитель получает только назначенные классы", async () => {
    expect(await getReadableClassScope(member("teacher-1"), SCHOOL_ID)).toEqual(["7Б"]);
  });

  it("завуч видит всю школу, admin без грантов — ничего", async () => {
    expect(await getReadableClassScope(member("deputy-1"), SCHOOL_ID)).toBeUndefined();
    expect(await getReadableClassScope(member("admin-0"), SCHOOL_ID)).toEqual([]);
  });
});

describe("серверные страницы школы применяют те же правила, что и API", () => {
  it("посещаемость: учитель запрашивает только свои классы и текущую четверть", async () => {
    state.userId = "teacher-1";
    await AttendancePage({ searchParams: Promise.resolve({}) });
    const period = resolveSchoolPeriod({});
    const summary = state.calls.find((c) => c.fn === "getAttendanceSummary")!;
    expect(summary.args).toEqual([SCHOOL_ID, period.from, period.to, ["7Б"]]);
    const perClass = state.calls.find((c) => c.fn === "getAttendancePerClass")!;
    expect(perClass.args[1]).toEqual({ from: period.from, to: period.to, classNames: ["7Б"] });
  });

  it("посещаемость: завуч видит всю школу за выбранную четверть", async () => {
    state.userId = "deputy-1";
    await AttendancePage({ searchParams: Promise.resolve({ quarter: "2" }) });
    const summary = state.calls.find((c) => c.fn === "getAttendanceSummary")!;
    expect(summary.args[3]).toBeUndefined();
    expect(summary.args[1]).toMatch(/-11-01$/);
  });

  it("КТП: учитель видит только свои планы, завуч — все", async () => {
    state.userId = "teacher-1";
    await CurriculumPage();
    expect(state.calls.at(-1)).toEqual({ fn: "getCurriculumProgress", args: [SCHOOL_ID, "teacher-1"] });
    state.userId = "deputy-1";
    await CurriculumPage();
    expect(state.calls.at(-1)).toEqual({ fn: "getCurriculumProgress", args: [SCHOOL_ID, undefined] });
  });
});

describe("resolveSchoolPeriod", () => {
  const now = new Date("2026-12-10T00:00:00Z");
  it("по умолчанию — текущая четверть", () => {
    expect(resolveSchoolPeriod({}, now)).toEqual({ quarter: 2, from: "2026-11-01", to: "2026-12-31" });
  });
  it("III четверть относится к следующему календарному году", () => {
    expect(resolveSchoolPeriod({ quarter: "3" }, now)).toEqual({ quarter: 3, from: "2027-01-01", to: "2027-03-31" });
  });
  it("диапазон дат принимается, перевёрнутый — упорядочивается, мусор игнорируется", () => {
    expect(resolveSchoolPeriod({ from: "2026-12-01", to: "2026-11-01" }, now)).toEqual({ quarter: null, from: "2026-11-01", to: "2026-12-01" });
    expect(resolveSchoolPeriod({ from: "2026-02-31", to: "x" }, now).quarter).toBe(2);
  });
});

describe("qualityShare (общий хелпер дашборда и СОР/СОЧ)", () => {
  it("считает долю результатов ≥ 70 % от максимума (≥ 7 из 10)", async () => {
    const { qualityShare } = await import("@/lib/school/quality");
    expect(qualityShare([0.7, 0.69, 1, 0.4])).toBe(0.5);
    expect(qualityShare([14 / 20])).toBe(1);
    expect(qualityShare([])).toBeNull();
  });
});
