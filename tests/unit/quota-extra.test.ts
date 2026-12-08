import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";

/**
 * Квота: структурированный отказ, HTTP-обёртка и невалидный пользователь.
 * Базовый путь покрыт billing.test.ts — здесь границы и вспомогательные функции.
 */

const mock = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("@/lib/mongo", async (original) => ({
  ...(await original<typeof import("@/lib/mongo")>()),
  getDb: mock.getDb,
}));

import { getPlanForUser, quotaFailure, reserveQuota, reserveQuotaOrResponse, STALE_PENDING_MS, utcMonthWindow } from "@/lib/billing/quota";
import type { UserPlanUsage } from "@/lib/billing/quota";
import { aiEventsCollection } from "../helpers/ai-events-mock";

const userId = "111111111111111111111111";
const now = new Date("2026-09-17T12:30:00.000Z");
let user: Record<string, unknown> | null;
let events: Array<Record<string, unknown>>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(now);
  user = { _id: new ObjectId(userId) };
  events = [];
  mock.getDb.mockResolvedValue({
    collection: (name: string) => {
      if (name === "users") return { findOne: async () => user };
      if (name === "ai_events") return aiEventsCollection(() => events);
      throw new Error(`Unexpected collection ${name}`);
    },
  });
});
afterEach(() => vi.useRealTimers());

describe("quotaFailure", () => {
  const usage: UserPlanUsage = {
    plan: "free",
    limits: { kspPerMonth: 3, assistPerMonth: 30, handoutsWatermark: true, ktp: false, textbooks: 0, images: 0 },
    expiresAt: null,
    kspUsedThisMonth: 3,
    kspRemaining: 0,
    assistUsedThisMonth: 0,
    assistRemaining: 30,
    imagesUsedThisMonth: 0,
    imagesRemaining: 0,
  };

  it("returns status, code, message and usage for a generation overflow", () => {
    const failure = { ok: false as const, status: 429, code: "KSP_QUOTA_EXCEEDED", message: "Лимит исчерпан", usage };
    const { status, body } = quotaFailure(failure);
    expect(status).toBe(429);
    expect(body).toMatchObject({ error: "Лимит исчерпан", code: "KSP_QUOTA_EXCEEDED", plan: "free", kspRemaining: 0 });
  });

  it("returns 402 for an image overflow", () => {
    const failure = { ok: false as const, status: 402, code: "IMAGE_QUOTA_EXCEEDED", message: "Лимит изображений", usage };
    expect(quotaFailure(failure).status).toBe(402);
  });

  it("returns 503 without usage when the storage is unavailable", () => {
    const failure = { ok: false as const, status: 503, code: "QUOTA_UNAVAILABLE", message: "Проверка квоты временно недоступна.", usage: null };
    const { status, body } = quotaFailure(failure);
    expect(status).toBe(503);
    expect(body).not.toHaveProperty("plan");
  });
});

describe("reserveQuotaOrResponse", () => {
  it("returns a reservation on success", async () => {
    const result = await reserveQuotaOrResponse({ id: userId }, "generation");
    expect(result.ok).toBe(true);
  });

  it("allows repeated requests in open-access mode without blocking", async () => {
    for (let i = 0; i < 5; i++) {
      const r = await reserveQuotaOrResponse({ id: userId }, "generation");
      expect(r.ok).toBe(true);
      if (r.ok) await r.reservation.finalize(true);
    }
    expect((await getPlanForUser(userId)).kspUsedThisMonth).toBe(5);
  });
});

describe("reserveQuota: невалидный пользователь", () => {
  it("fails closed for a malformed user id", async () => {
    const result = await reserveQuota({ id: "bad" }, "generation");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(503);
  });

  it("fails closed when the user is not found", async () => {
    user = null;
    const result = await reserveQuota({ id: userId }, "generation");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(503);
  });

  it("fails closed when the user collection throws", async () => {
    mock.getDb.mockRejectedValue(new Error("offline"));
    const result = await reserveQuota({ id: userId }, "generation");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(503);
      expect(result.code).toBe("QUOTA_UNAVAILABLE");
    }
  });
});

describe("getPlanForUser: невалидный пользователь", () => {
  it("throws for a malformed user id", async () => {
    await expect(getPlanForUser("bad")).rejects.toThrow("Invalid billing user");
  });

  it("throws when the user is not found", async () => {
    user = null;
    await expect(getPlanForUser(userId)).rejects.toThrow("Billing user not found");
  });
});

describe("admin bonus generations (open-access mode)", () => {
  it("keeps unlimited KSP access regardless of bonus fields", async () => {
    user = { _id: new ObjectId(userId), bonus_generations: 1, bonus_generations_month: { month: "2026-09", count: 2 } };
    expect((await getPlanForUser(userId)).limits.kspPerMonth).toBeNull();
    for (let i = 0; i < 6; i++) expect((await reserveQuota({ id: userId }, "generation")).ok).toBe(true);
  });

  it("ignores a bonus granted for another month while staying unlimited", async () => {
    user = { _id: new ObjectId(userId), bonus_generations_month: { month: "2026-08", count: 10 } };
    expect((await getPlanForUser(userId)).limits.kspPerMonth).toBeNull();
  });
});

describe("идемпотентность и учёт слотов (open-access)", () => {
  const reserveOk = async () => {
    const r = await reserveQuota({ id: userId }, "generation");
    if (!r.ok) throw new Error("expected reservation");
    return r.reservation;
  };

  it("finalize(true) записывает слот учёта ровно один раз", async () => {
    const reservation = await reserveOk();
    await reservation.finalize(true);
    await reservation.finalize(true);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: "slot", ok: true });
  });

  it("finalize(false) не записывает использованный слот", async () => {
    const reservation = await reserveOk();
    await reservation.finalize(false);
    await reservation.finalize(true);
    expect(events).toHaveLength(0);
  });

  it("STALE_PENDING_MS остаётся валидным порогом очистки зависших слотов", () => {
    expect(STALE_PENDING_MS).toBeGreaterThanOrEqual(60_000);
  });
});

describe("utcMonthWindow", () => {
  it("returns the first and last millisecond of the UTC month", () => {
    expect(utcMonthWindow(new Date("2026-09-17T12:30:00.000Z"))).toEqual({
      start: new Date("2026-09-01T00:00:00.000Z"),
      end: new Date("2026-10-01T00:00:00.000Z"),
    });
  });

  it("handles December → January rollover", () => {
    expect(utcMonthWindow(new Date("2026-12-31T23:59:59.999Z"))).toEqual({
      start: new Date("2026-12-01T00:00:00.000Z"),
      end: new Date("2027-01-01T00:00:00.000Z"),
    });
  });
});
