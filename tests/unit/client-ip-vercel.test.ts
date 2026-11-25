import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIpFromHeaders } from "@/lib/rate-limit";

afterEach(() => vi.unstubAllEnvs());

describe("clientIpFromHeaders", () => {
  it("uses Vercel's x-real-ip on Vercel, so visitors no longer share one 'unknown' rate-limit bucket", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("TRUSTED_IP_HEADER", "");
    expect(clientIpFromHeaders(new Headers({ "x-real-ip": "203.0.113.7" }))).toBe("203.0.113.7");
  });

  it("ignores x-real-ip outside Vercel, where a client could spoof it", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("TRUSTED_IP_HEADER", "");
    expect(clientIpFromHeaders(new Headers({ "x-real-ip": "203.0.113.7" }))).toBe("unknown");
  });

  it("ignores a client-sent cf-connecting-ip unless it is the configured trusted header", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("TRUSTED_IP_HEADER", "");
    expect(clientIpFromHeaders(new Headers({ "cf-connecting-ip": "198.51.100.1", "x-real-ip": "203.0.113.7" }))).toBe("203.0.113.7");
    vi.stubEnv("VERCEL", "");
    expect(clientIpFromHeaders(new Headers({ "cf-connecting-ip": "198.51.100.1" }))).toBe("unknown");
    vi.stubEnv("TRUSTED_IP_HEADER", "cf-connecting-ip");
    expect(clientIpFromHeaders(new Headers({ "cf-connecting-ip": "198.51.100.1" }))).toBe("198.51.100.1");
  });

  it("prefers an explicit trusted header over Vercel's x-real-ip", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("TRUSTED_IP_HEADER", "x-client-ip");
    expect(clientIpFromHeaders(new Headers({ "x-client-ip": "192.0.2.5, 10.0.0.1", "x-real-ip": "203.0.113.7" }))).toBe("192.0.2.5");
  });
});
