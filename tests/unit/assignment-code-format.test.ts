import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ rate: vi.fn(), get: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimitAsync: mock.rate, clientIp: () => "1.1.1.1" }));
vi.mock("@/lib/assignments", () => ({ getPublicAssignment: mock.get }));

import { GET } from "@/app/api/assignments/code/[code]/route";

const call = (code: string) => GET(new Request(`http://x/api/assignments/code/${code}`), { params: Promise.resolve({ code }) });

beforeEach(() => {
  vi.clearAllMocks();
  mock.rate.mockResolvedValue({ ok: true });
  mock.get.mockResolvedValue(null);
});

describe("GET /api/assignments/code/[code]", () => {
  it("rejects a malformed code before touching the limiter or the database", async () => {
    for (const code of ["abc", "12345", "1234567", "x".repeat(5000)]) {
      expect((await call(code)).status).toBe(404);
    }
    expect(mock.rate).not.toHaveBeenCalled();
    expect(mock.get).not.toHaveBeenCalled();
  });

  it("looks up a six-digit code", async () => {
    expect((await call("123456")).status).toBe(404);
    expect(mock.get).toHaveBeenCalledWith("123456");
    expect(mock.rate).toHaveBeenCalledWith("assign:get:code:123456", 120, 60_000);
  });
});
