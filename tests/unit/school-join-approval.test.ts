import { beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";

const SCHOOL_ID = new ObjectId("65f100000000000000000001");

const state = vi.hoisted(() => ({
  userId: "new-teacher",
  stores: new Map<string, Record<string, unknown>[]>(),
}));

function store(name: string) {
  if (!state.stores.has(name)) state.stores.set(name, []);
  return state.stores.get(name)!;
}
function matches(doc: Record<string, unknown>, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([key, value]) => {
    if (key === "code") return true;
    const field = doc[key];
    if (value instanceof ObjectId) return field instanceof ObjectId && field.equals(value);
    return field === value;
  });
}

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimitAsync: async () => ({ ok: true }), clientIpFromHeaders: () => "127.0.0.1" }));
vi.mock("@/lib/admin/auth", () => ({ getPlatformRole: async () => null }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => ({ id: state.userId, email: "t@example.invalid", fullName: "Новый Учитель" }) }));
vi.mock("@/lib/mongo", () => ({
  COL: { schools: "schools", schoolMembers: "school_members", schoolJoinRequests: "school_join_requests", schoolAuditEvents: "school_audit_events" },
  isMongoConfigured: () => true,
  getClient: async () => ({}),
  getDb: async () => ({
    collection: (name: string) => ({
      findOne: async (filter: Record<string, unknown>) => store(name).find((doc) => matches(doc, filter)) ?? null,
      find: (filter: Record<string, unknown>) => ({ toArray: async () => store(name).filter((doc) => matches(doc, filter)), project: function () { return this; } }),
      insertOne: async (doc: Record<string, unknown>) => {
        const saved = { _id: new ObjectId(), ...doc };
        store(name).push(saved);
        return { insertedId: saved._id };
      },
      updateOne: async (filter: Record<string, unknown>, update: { $set?: Record<string, unknown> }, opts?: { upsert?: boolean }) => {
        const found = store(name).find((doc) => matches(doc, filter));
        if (found) Object.assign(found, update.$set ?? {});
        else if (opts?.upsert) store(name).push({ _id: new ObjectId(), ...filter, ...(update.$set ?? {}) });
        return { matchedCount: found ? 1 : 0, modifiedCount: found ? 1 : 0 };
      },
      deleteOne: async () => ({ deletedCount: 0 }),
    }),
  }),
}));

import { joinSchoolAction, reviewJoinRequestAction } from "@/app/actions/school";

beforeEach(() => {
  state.stores.clear();
  store("schools").push({ _id: SCHOOL_ID, code: "SCH-2026-25", name: "Школа", settings: {} });
  store("school_members").push({ school_id: SCHOOL_ID.toString(), user_id: "director-1", role: "director", full_name: "Директор" });
  state.userId = "new-teacher";
});

describe("вступление в школу по коду", () => {
  it("по умолчанию создаёт заявку, а не участника", async () => {
    expect(await joinSchoolAction("SCH-2026-25")).toEqual({ ok: true, pending: true });
    expect(store("school_members").some((m) => m.user_id === "new-teacher")).toBe(false);
    expect(store("school_join_requests")).toMatchObject([{ user_id: "new-teacher", status: "pending" }]);
  });

  it("учитель не может подтвердить свою заявку; директор — может", async () => {
    await joinSchoolAction("SCH-2026-25");
    const requestId = String(store("school_join_requests")[0]!._id);
    expect(await reviewJoinRequestAction(SCHOOL_ID.toString(), requestId, "approve")).toEqual({ error: "Недостаточно прав" });

    state.userId = "director-1";
    expect(await reviewJoinRequestAction(SCHOOL_ID.toString(), requestId, "approve")).toEqual({ ok: true });
    expect(store("school_members").find((m) => m.user_id === "new-teacher")).toMatchObject({ role: "teacher" });
    expect(store("school_join_requests")[0]).toMatchObject({ status: "approved", reviewed_by: "director-1" });
  });

  it("если подтверждение выключено — вступает сразу", async () => {
    (store("schools")[0]!.settings as Record<string, unknown>).require_join_approval = false;
    expect(await joinSchoolAction("SCH-2026-25")).toEqual({ ok: true, pending: false });
    expect(store("school_members").some((m) => m.user_id === "new-teacher")).toBe(true);
  });
});
