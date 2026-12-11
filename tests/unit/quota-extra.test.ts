import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Учёт AI-операций без тарифов: резерв не читает базу и не отказывает,
 * успешная операция пишет одно событие в ai_events в фоне.
 */

const mock = vi.hoisted(() => ({ getDb: vi.fn(), insertOne: vi.fn() }));
vi.mock("@/lib/mongo", async (original) => ({
  ...(await original<typeof import("@/lib/mongo")>()),
  getDb: mock.getDb,
}));

import { quotaFailure, reserveQuota, reserveQuotaOrResponse, utcMonthWindow } from "@/lib/billing/quota";

const user = { id: "111111111111111111111111" };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.clearAllMocks();
  mock.insertOne.mockResolvedValue({ insertedId: "x" });
  mock.getDb.mockResolvedValue({ collection: () => ({ insertOne: mock.insertOne }) });
});

describe("reserveQuota", () => {
  it("always succeeds without touching the database", async () => {
    const result = await reserveQuota(user, "generation");
    expect(result).toMatchObject({ ok: true, reservation: { remaining: null } });
    expect(mock.getDb).not.toHaveBeenCalled();
  });

  it("records exactly one usage event on success, even if finalize repeats", async () => {
    const result = await reserveQuota(user, "assist");
    if (!result.ok) throw new Error("unexpected");
    await result.reservation.finalize(true);
    await result.reservation.finalize(true);
    await flush();
    expect(mock.insertOne).toHaveBeenCalledTimes(1);
    expect(mock.insertOne.mock.calls[0]![0]).toMatchObject({ user_id: user.id, task: "assist", kind: "slot", ok: true });
  });

  it("records nothing on failure", async () => {
    const result = await reserveQuota(user, "image");
    if (!result.ok) throw new Error("unexpected");
    await result.reservation.finalize(false);
    await flush();
    expect(mock.insertOne).not.toHaveBeenCalled();
  });

  it("never fails when Mongo is down", async () => {
    mock.getDb.mockRejectedValue(new Error("db down"));
    const result = await reserveQuota(user, "generation");
    if (!result.ok) throw new Error("unexpected");
    await expect(result.reservation.finalize(true)).resolves.toBeUndefined();
    await flush();
  });
});

describe("reserveQuotaOrResponse", () => {
  it("passes the reservation through", async () => {
    const result = await reserveQuotaOrResponse(user, "assist");
    expect(result.ok).toBe(true);
  });
});

describe("helpers", () => {
  it("maps a failure to an HTTP body", () => {
    expect(quotaFailure({ ok: false, status: 429, code: "X", message: "m" })).toEqual({ status: 429, body: { error: "m", code: "X" } });
  });

  it("builds a UTC month window", () => {
    const { start, end } = utcMonthWindow(new Date("2026-12-31T23:30:00.000Z"));
    expect(start.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(end.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});
