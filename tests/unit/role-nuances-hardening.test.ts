import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { COL } from "@/lib/mongo";
import type { SchoolMemberDoc } from "@/lib/school";

const SCHOOL_ID = "65f100000000000000000001";
const DIRECTOR_ID = "65f100000000000000000010";
const DEPUTY_ID = "65f100000000000000000011";
const TEACHER_ID = "65f100000000000000000012";
const STUDENT_ID = "65f100000000000000000013";
const ADMIN_ID = "65f100000000000000000014";
const ADMIN_REPORTS_ID = "65f100000000000000000015";
const PLATFORM_ADMIN_ID = "65f100000000000000000016";
const INCIDENT_ID = "65f100000000000000000099";

const mock = vi.hoisted(() => ({
  currentUser: { id: "65f100000000000000000010", email: "user@example.invalid", fullName: "Test User" },
  stores: new Map<string, Array<Record<string, unknown>>>(),
}));

function storeOf(name: string): Array<Record<string, unknown>> {
  let list = mock.stores.get(name);
  if (!list) {
    list = [];
    mock.stores.set(name, list);
  }
  return list;
}

function matches(doc: Record<string, unknown>, filter: Record<string, unknown>): boolean {
  for (const [key, val] of Object.entries(filter)) {
    const field = doc[key];
    if (val instanceof ObjectId) {
      if (String(field) !== val.toString()) return false;
      continue;
    }
    if (val && typeof val === "object" && !Array.isArray(val) && !(val instanceof Date)) {
      const ops = val as Record<string, unknown>;
      if ("$gt" in ops && !(field instanceof Date && ops.$gt instanceof Date && field.getTime() > ops.$gt.getTime())) return false;
      if ("$in" in ops && Array.isArray(ops.$in)) {
        const items = ops.$in.map((x) => String(x));
        if (Array.isArray(field)) {
          if (!field.some((x) => items.includes(String(x)))) return false;
        } else if (!items.includes(String(field))) {
          return false;
        }
      }
      continue;
    }
    if (Array.isArray(field)) {
      if (!field.includes(val)) return false;
      continue;
    }
    if (field !== val) return false;
  }
  return true;
}

vi.mock("@/lib/api-auth", () => ({
  requireApiAuth: async () => ({ user: mock.currentUser, response: null }),
}));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimitAsync: async () => ({ ok: true }),
  clientIp: () => "127.0.0.1",
}));
vi.mock("@/lib/school-analytics", () => ({
  getSchoolOverview: async () => ({
    hasData: true,
    score: 88,
    students: 120,
    teachers: 12,
    classes: 6,
    attendanceRate: 0.94,
    qualityScore: 0.78,
    curriculumProgress: 0.65,
    vskAverage: 85,
    issues: [],
    warnings: [],
  }),
}));
vi.mock("@/lib/mongo", async (original) => ({
  ...(await original<typeof import("@/lib/mongo")>()),
  isMongoConfigured: () => true,
  getDb: async () => ({
    collection: (name: string) => ({
      findOne: async (filter: Record<string, unknown>) =>
        storeOf(name).find((doc) => matches(doc, filter)) ?? null,
      find: (filter: Record<string, unknown> = {}) => {
        const rows = storeOf(name).filter((doc) => matches(doc, filter));
        const cursor = {
          sort: () => cursor,
          limit: () => cursor,
          project: () => cursor,
          toArray: async () => [...rows],
        };
        return cursor;
      },
      insertOne: async (doc: Record<string, unknown>) => {
        const saved = { _id: new ObjectId(), ...doc };
        storeOf(name).push(saved);
        return { insertedId: saved._id };
      },
      updateOne: async (filter: Record<string, unknown>, update: { $set?: Record<string, unknown> }) => {
        const found = storeOf(name).find((doc) => matches(doc, filter));
        if (!found) return { matchedCount: 0, modifiedCount: 0 };
        Object.assign(found, update.$set ?? {});
        return { matchedCount: 1, modifiedCount: 1 };
      },
      updateMany: async (filter: Record<string, unknown>, update: { $set?: Record<string, unknown> }) => {
        let modifiedCount = 0;
        for (const doc of storeOf(name)) {
          if (matches(doc, filter)) {
            Object.assign(doc, update.$set ?? {});
            modifiedCount += 1;
          }
        }
        return { matchedCount: modifiedCount, modifiedCount };
      },
    }),
  }),
}));

import { requireSchoolAccess } from "@/lib/school";
import { isStudentOnlyUser } from "@/lib/school-permissions";
import { GET as getSafety, POST as postSafety } from "@/app/api/school/[id]/safety/route";
import { GET as getSchoolAnalytics } from "@/app/api/school/[id]/analytics/route";
import { GET as getSchoolDetails } from "@/app/api/school/[id]/route";
import { GET as getAiTools, POST as postAiTools } from "@/app/api/school/ai-tools/route";

const schoolCtx = { params: Promise.resolve({ id: SCHOOL_ID }) };

function asUser(id: string) {
  mock.currentUser = { id, email: `${id}@example.invalid`, fullName: "Member" };
}

beforeEach(() => {
  vi.clearAllMocks();
  mock.stores.clear();
  vi.stubEnv("ADMIN_USER_IDS", PLATFORM_ADMIN_ID);

  storeOf(COL.schools).push({
    _id: new ObjectId(SCHOOL_ID),
    name: "Школа №1",
    code: "SECRET-JOIN-CODE",
    region: "Алматы",
    city: "Алматы",
    academic_year: "2026-2027",
    settings: { language: "ru", shifts: 1, grading_system: "10-point" },
    created_by: DIRECTOR_ID,
    created_at: new Date(),
    updated_at: new Date(),
  });

  const members: Array<Omit<SchoolMemberDoc, "_id">> = [
    { school_id: SCHOOL_ID, user_id: DIRECTOR_ID, role: "director", full_name: "Директор", joined_at: new Date() },
    { school_id: SCHOOL_ID, user_id: DEPUTY_ID, role: "deputy", full_name: "Завуч", joined_at: new Date() },
    { school_id: SCHOOL_ID, user_id: TEACHER_ID, role: "teacher", full_name: "Учитель", joined_at: new Date() },
    { school_id: SCHOOL_ID, user_id: STUDENT_ID, role: "student", full_name: "Ученик", class_name: "7А", student_key: "st-1", joined_at: new Date() },
    { school_id: SCHOOL_ID, user_id: ADMIN_ID, role: "admin", granted_permissions: ["school:safety:review", "school:safety:manage"], full_name: "Админ", joined_at: new Date() },
    { school_id: SCHOOL_ID, user_id: ADMIN_REPORTS_ID, role: "admin", granted_permissions: ["school:reports:read"], full_name: "Админ Отчёты", joined_at: new Date() },
  ];
  storeOf(COL.schoolMembers).push(...members);

  storeOf(COL.aiSafetyIncidents).push({
    _id: new ObjectId(INCIDENT_ID),
    user_id: STUDENT_ID,
    school_ids: [SCHOOL_ID],
    role: "student",
    endpoint: "/api/ai/chat",
    category: "prompt_injection",
    severity: "medium",
    score: 5,
    factors: [],
    matched_signals: ["override_instructions"],
    action_taken: "temp_block",
    block_duration_minutes: 120,
    blocked_until: new Date(Date.now() + 60 * 60_000),
    notified_school_admins: true,
    notified_platform_moderators: false,
    snippet_redacted: "test",
    status: "open",
    created_at: new Date(),
  });
  storeOf(COL.aiSafetyBlocks).push({
    _id: new ObjectId(),
    user_id: STUDENT_ID,
    school_ids: [SCHOOL_ID],
    role: "student",
    blocked_until: new Date(Date.now() + 60 * 60_000),
    reason_category: "prompt_injection",
    score: 5,
    incident_id: INCIDENT_ID,
    unblocked_by: null,
    unblocked_at: null,
    created_at: new Date(),
    updated_at: new Date(),
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Нюанс 2: разделение school:safety:review и school:safety:manage", () => {
  it("GET /api/school/[id]/safety сообщает canManageBlocks=false завучу и true директору, а учителю/ученику даёт 403", async () => {
    asUser(DEPUTY_ID);
    const deputyRes = await getSafety(new Request("http://test"), schoolCtx);
    expect(deputyRes.status).toBe(200);
    expect((await deputyRes.json()).canManageBlocks).toBe(false);

    asUser(DIRECTOR_ID);
    const directorRes = await getSafety(new Request("http://test"), schoolCtx);
    expect(directorRes.status).toBe(200);
    expect((await directorRes.json()).canManageBlocks).toBe(true);

    for (const deniedId of [TEACHER_ID, STUDENT_ID]) {
      asUser(deniedId);
      const res = await getSafety(new Request("http://test"), schoolCtx);
      expect(res.status).toBe(403);
    }
  });

  it("deputy может закрыть инцидент (resolve), но получает 403 при попытке разблокировки (unblock)", async () => {
    asUser(DEPUTY_ID);
    const unblockReq = new Request("http://test", {
      method: "POST",
      body: JSON.stringify({ action: "unblock", target_user_id: STUDENT_ID }),
    });
    const unblockRes = await postSafety(unblockReq, schoolCtx);
    expect(unblockRes.status).toBe(403);

    const resolveReq = new Request("http://test", {
      method: "POST",
      body: JSON.stringify({ action: "resolve", incident_id: INCIDENT_ID }),
    });
    const resolveRes = await postSafety(resolveReq, schoolCtx);
    expect(resolveRes.status).toBe(200);
  });

  it("legacy admin не может разблокировать даже если в БД записан school:safety:manage, а director может", async () => {
    asUser(ADMIN_ID);
    const adminRes = await postSafety(
      new Request("http://test", {
        method: "POST",
        body: JSON.stringify({ action: "unblock", target_user_id: STUDENT_ID }),
      }),
      schoolCtx,
    );
    expect(adminRes.status).toBe(403);

    asUser(DIRECTOR_ID);
    const directorRes = await postSafety(
      new Request("http://test", {
        method: "POST",
        body: JSON.stringify({ action: "unblock", target_user_id: STUDENT_ID }),
      }),
      schoolCtx,
    );
    expect(directorRes.status).toBe(200);
    expect((await directorRes.json()).unblocked).toBe(true);
  });
});

describe("Нюанс 3: изоляция student, защита school/analytics, ai-tools и кода подключения школы", () => {
  it("GET /api/school/[id]/analytics требует school:reports:read (403 для student/teacher/zero-admin, 200 для deputy/director/granted-admin)", async () => {
    for (const deniedId of [STUDENT_ID, TEACHER_ID, ADMIN_ID]) {
      asUser(deniedId);
      const res = await getSchoolAnalytics(new Request("http://test"), schoolCtx);
      expect(res.status, `denied ${deniedId}`).toBe(403);
    }

    for (const allowedId of [DEPUTY_ID, DIRECTOR_ID, ADMIN_REPORTS_ID]) {
      asUser(allowedId);
      const res = await getSchoolAnalytics(new Request("http://test"), schoolCtx);
      expect(res.status, `allowed ${allowedId}`).toBe(200);
    }
  });

  it("GET и POST /api/school/ai-tools блокируют student-only аккаунты с 403, но пропускают teacher", async () => {
    asUser(STUDENT_ID);
    const getRes = await getAiTools(new Request("http://test/api/school/ai-tools"));
    expect(getRes.status).toBe(403);

    const postRes = await postAiTools(
      new Request("http://test/api/school/ai-tools", {
        method: "POST",
        body: JSON.stringify({ tool: "vsk-spravka", params: {} }),
      }),
    );
    expect(postRes.status).toBe(403);

    asUser(TEACHER_ID);
    const teacherGet = await getAiTools(new Request("http://test/api/school/ai-tools"));
    expect(teacherGet.status).toBe(200);
  });

  it("GET /api/school/[id] скрывает school.code от teacher и deputy, но отдаёт director", async () => {
    for (const nonManagerId of [TEACHER_ID, DEPUTY_ID, STUDENT_ID]) {
      asUser(nonManagerId);
      const res = await getSchoolDetails(new Request("http://test"), schoolCtx);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.school.code).toBeUndefined();
    }

    asUser(DIRECTOR_ID);
    const dirRes = await getSchoolDetails(new Request("http://test"), schoolCtx);
    expect(dirRes.status).toBe(200);
    const dirBody = await dirRes.json();
    expect(dirBody.school.code).toBe("SECRET-JOIN-CODE");
  });

  it("isStudentOnlyUser корректно отличает ученика от педагога и платформенного админа", async () => {
    expect(await isStudentOnlyUser(STUDENT_ID)).toBe(true);
    expect(await isStudentOnlyUser(TEACHER_ID)).toBe(false);
    expect(await isStudentOnlyUser(DIRECTOR_ID)).toBe(false);
    expect(await isStudentOnlyUser("65f1000000000000000000ff")).toBe(false);

    // Платформенный админ даже с записью student не считается изолированным учеником
    storeOf(COL.schoolMembers).push({
      school_id: SCHOOL_ID,
      user_id: PLATFORM_ADMIN_ID,
      role: "student",
      full_name: "Platform Admin",
      joined_at: new Date(),
    });
    expect(await isStudentOnlyUser(PLATFORM_ADMIN_ID)).toBe(false);
  });
});

describe("Нюанс 4: requireSchoolAccess использует SCHOOL_ROLE_RANK и не даёт admin обходить minRole", () => {
  it("отклоняет legacy admin при minRole teacher/deputy/director и допускает только при exact admin или без minRole", async () => {
    await expect(requireSchoolAccess(ADMIN_ID, SCHOOL_ID, "director")).rejects.toThrow("Access denied: insufficient role");
    await expect(requireSchoolAccess(ADMIN_ID, SCHOOL_ID, "deputy")).rejects.toThrow("Access denied: insufficient role");
    await expect(requireSchoolAccess(ADMIN_ID, SCHOOL_ID, "teacher")).rejects.toThrow("Access denied: insufficient role");
    await expect(requireSchoolAccess(ADMIN_ID, SCHOOL_ID, "admin")).resolves.toMatchObject({ role: "admin" });
    await expect(requireSchoolAccess(ADMIN_ID, SCHOOL_ID)).resolves.toMatchObject({ role: "admin" });
  });

  it("соблюдает иерархию student < teacher < deputy < director", async () => {
    await expect(requireSchoolAccess(STUDENT_ID, SCHOOL_ID, "teacher")).rejects.toThrow("Access denied: insufficient role");
    await expect(requireSchoolAccess(TEACHER_ID, SCHOOL_ID, "deputy")).rejects.toThrow("Access denied: insufficient role");
    await expect(requireSchoolAccess(DEPUTY_ID, SCHOOL_ID, "director")).rejects.toThrow("Access denied: insufficient role");
    await expect(requireSchoolAccess(DEPUTY_ID, SCHOOL_ID, "deputy")).resolves.toMatchObject({ role: "deputy" });
    await expect(requireSchoolAccess(DIRECTOR_ID, SCHOOL_ID, "director")).resolves.toMatchObject({ role: "director" });
  });
});
