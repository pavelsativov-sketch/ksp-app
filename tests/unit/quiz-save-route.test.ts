import { beforeEach, describe, expect, it, vi } from "vitest";

/** «Сохранить результаты в аналитику»: только ведущий, только с согласием, через ingestRecords. */

const OWNER = "c".repeat(24);

const mocks = vi.hoisted(() => ({
  room: null as Record<string, unknown> | null,
  getCurrentUser: vi.fn(),
  ingestRecords: vi.fn(async (_owner: string, records: unknown[]) => ({ saved: records.length, updated: 0 })),
  logImport: vi.fn(async () => {}),
  checkRateLimitAsync: vi.fn(async () => ({ ok: true, remaining: 10, resetAt: Date.now() + 60_000 })),
}));

vi.mock("@/lib/mongo", () => ({
  COL: { quizRooms: "quiz_rooms" },
  isMongoConfigured: () => true,
  getDb: async () => ({ collection: () => ({ findOne: async () => mocks.room }) }),
}));
vi.mock("@/lib/auth", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimitAsync: mocks.checkRateLimitAsync }));
vi.mock("@/lib/performance/ingest", () => ({ ingestRecords: mocks.ingestRecords, schoolIdFor: async () => null }));
vi.mock("@/lib/performance/imports", () => ({ logImport: mocks.logImport, newImportId: () => "f".repeat(24) }));
vi.mock("@/lib/security/emergency", () => ({ isEmergencyDisabled: async () => false, logSecurityEvent: async () => {} }));

import { POST } from "@/app/api/quiz/[code]/save/route";

const params = { params: Promise.resolve({ code: "123456" }) };
const BODY = { className: "7А", subject: "Математика", topic: "Дроби", consent: true };
const save = (body: unknown) =>
  POST(new Request("http://localhost/api/quiz/123456/save", { method: "POST", body: JSON.stringify(body) }), params);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUser.mockResolvedValue({ id: OWNER, email: "t@e.st" });
  mocks.room = {
    code: "123456",
    ownerId: OWNER,
    students: { s_a: { name: "Алия" }, s_b: { name: "Ерлан" } },
    answers: { "0": { s_a: 1, s_b: 0 } },
  };
});

describe("POST /api/quiz/[code]/save", () => {
  it("saves one test record per answer through ingestRecords and logs the import", async () => {
    const res = await save(BODY);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ total: 2, students: 2 });
    const records = mocks.ingestRecords.mock.calls[0]![1] as Array<{ source: string; kind: string; scorePct: number }>;
    expect(records.map((r) => [r.source, r.kind, r.scorePct])).toEqual([
      ["quiz", "test", 100],
      ["quiz", "test", 0],
    ]);
    expect(mocks.logImport).toHaveBeenCalledWith(OWNER, expect.objectContaining({ source: "quiz", consent: true }));
  });

  it("requires the consent checkbox", async () => {
    expect((await save({ ...BODY, consent: false })).status).toBe(400);
    expect(mocks.ingestRecords).not.toHaveBeenCalled();
  });

  it("only the room host can save", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: "d".repeat(24), email: "x@e.st" });
    expect((await save(BODY)).status).toBe(403);
    expect(mocks.ingestRecords).not.toHaveBeenCalled();
  });

  it("is rate-limited", async () => {
    mocks.checkRateLimitAsync.mockResolvedValueOnce({ ok: false, remaining: 0, resetAt: Date.now() });
    expect((await save(BODY)).status).toBe(429);
  });
});
