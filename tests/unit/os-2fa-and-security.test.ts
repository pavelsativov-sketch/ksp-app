import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { SignJWT } from "jose";

// server-only в vitest-среде
vi.mock("server-only", () => ({}));

import {
  base32Decode,
  base32Encode,
  buildOtpAuthUri,
  computeTotp,
  decryptTotpSecret,
  encryptTotpSecret,
  generateBackupCodes,
  generateQrDataUrl,
  generateTotpSecret,
  normalizeBackupCode,
  verifyTotpCode,
} from "@/lib/security/os-totp";
import {
  isValidHostHeader,
  maxPayloadBytesForPath,
  sanitizeNextPath,
} from "@/lib/security/anti-phishing";
import {
  getSessionSecretBytes,
  OS_2FA_COOKIE_NAME,
  SESSION_COOKIE_NAME,
} from "@/lib/session-token";
import { proxy } from "@/proxy";

describe("OS 2FA TOTP core & crypto", () => {
  it("encodes and decodes Base32 round-trip", () => {
    const original = Buffer.from("12345678901234567890", "utf8");
    const encoded = base32Encode(original);
    expect(encoded).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(base32Decode(encoded)).toEqual(original);
  });

  it("matches RFC 6238 SHA-1 test vector", () => {
    // RFC 6238: secret = "12345678901234567890", T = 59s -> step 1 -> 287082 (6 digits of 94287082)
    const secret = base32Encode(Buffer.from("12345678901234567890", "utf8"));
    expect(computeTotp(secret, 1)).toBe("287082");
  });

  it("verifies valid TOTP codes and blocks replay of already used steps", () => {
    const secret = generateTotpSecret();
    const nowMs = 1_760_000_000_000;
    const step = Math.floor(nowMs / 1000 / 30);
    const code = computeTotp(secret, step);

    expect(verifyTotpCode(secret, code, nowMs, null)).toBe(step);
    // Повторное использование того же шага должно быть отклонено (replay protection)
    expect(verifyTotpCode(secret, code, nowMs, step)).toBeNull();
    // Неверный код
    expect(verifyTotpCode(secret, "000000", nowMs, null)).toBeNull();
  });

  it("encrypts and decrypts TOTP secret with AES-256-GCM and rejects tampering", () => {
    const secret = generateTotpSecret();
    const encrypted = encryptTotpSecret(secret);
    expect(encrypted.startsWith("v1.")).toBe(true);
    expect(encrypted).not.toContain(secret);
    expect(decryptTotpSecret(encrypted)).toBe(secret);

    // Повреждённый ciphertext не должен расшифровываться
    const tampered = encrypted.slice(0, -2) + "AA";
    expect(decryptTotpSecret(tampered)).toBeNull();
  });

  it("generates otpauth URI, QR data URL, and unique backup codes", async () => {
    const secret = generateTotpSecret();
    const uri = buildOtpAuthUri("teacher@school.kz", secret, "Mekty OS");
    expect(uri).toContain("otpauth://totp/Mekty%20OS%3Ateacher%40school.kz?");
    expect(uri).toContain(`secret=${secret}`);

    const qr = await generateQrDataUrl(uri);
    expect(qr.startsWith("data:image/png;base64,")).toBe(true);

    const { codes, hashes } = generateBackupCodes();
    expect(codes).toHaveLength(8);
    expect(hashes).toHaveLength(8);
    for (const c of codes) {
      expect(c).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      expect(normalizeBackupCode(c)).toHaveLength(8);
    }
  });
});

describe("Anti-phishing & proxy security hardening", () => {
  it("sanitizes redirect paths and rejects open-redirect payloads", () => {
    expect(sanitizeNextPath("/school/workspace?tab=files")).toBe("/school/workspace?tab=files");
    expect(sanitizeNextPath("//evil.example")).toBeUndefined();
    expect(sanitizeNextPath("/\\evil.example")).toBeUndefined();
    expect(sanitizeNextPath("/%2F%2Fevil.example")).toBeUndefined();
    expect(sanitizeNextPath("/%252F%252Fevil.example")).toBeUndefined();
    expect(sanitizeNextPath("https://evil.example")).toBeUndefined();
    expect(sanitizeNextPath("/javascript:alert(1)")).toBeUndefined();
  });

  it("validates Host headers against Host Header Injection", () => {
    expect(isValidHostHeader("mekty.kz")).toBe(true);
    expect(isValidHostHeader("localhost:3000")).toBe(true);
    expect(isValidHostHeader("[::1]:3000")).toBe(true);
    expect(isValidHostHeader("mekty.kz@evil.com")).toBe(false);
    expect(isValidHostHeader("evil.com/phish")).toBe(false);
    expect(isValidHostHeader("evil.com\r\nX-Injected: 1")).toBe(false);
  });

  it("blocks Host Header Injection in proxy with 400", async () => {
    const req = new NextRequest("https://mekty.kz/login", {
      headers: { "x-forwarded-host": "mekty.kz@evil.example" },
    });
    const res = await proxy(req);
    expect(res.status).toBe(400);
  });

  it("blocks cross-site Referer fallback on mutating API requests", async () => {
    const req = new NextRequest("https://mekty.kz/api/feedback", {
      method: "POST",
      headers: {
        host: "mekty.kz",
        referer: "https://phishing.evil.example/fake-form",
      },
    });
    const res = await proxy(req);
    expect(res.status).toBe(403);
  });

  it("rejects oversized API payloads with 413", async () => {
    expect(maxPayloadBytesForPath("/api/feedback")).toBe(2 * 1024 * 1024);
    expect(maxPayloadBytesForPath("/api/textbooks/upload")).toBe(55 * 1024 * 1024);

    const req = new NextRequest("https://mekty.kz/api/feedback", {
      method: "POST",
      headers: {
        host: "mekty.kz",
        origin: "https://mekty.kz",
        "content-length": String(5 * 1024 * 1024),
      },
    });
    const res = await proxy(req);
    expect(res.status).toBe(413);
  });

  it("sets X-Frame-Options: DENY and no-store on /login to prevent clickjacking phishing", async () => {
    const req = new NextRequest("https://mekty.kz/login");
    const res = await proxy(req);
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("enforces OS 2FA cookie on /api/workspace/* and /api/agents/* when MongoDB is configured", async () => {
    const prevMongo = process.env.MONGODB_URI;
    process.env.MONGODB_URI = "mongodb://localhost:27017/test";
    const userId = "507f1f77bcf86cd799439011";
    const otherUserId = "507f1f77bcf86cd799439022";
    const secret = getSessionSecretBytes();

    const sessionJwt = await new SignJWT({ sub: userId, email: "u@test.kz", fullName: "U" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(secret);

    const valid2faJwt = await new SignJWT({ sub: userId, scope: "os-2fa" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(secret);

    const foreign2faJwt = await new SignJWT({ sub: otherUserId, scope: "os-2fa" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(secret);

    try {
      // Без 2FA-cookie -> 403 OS_2FA_REQUIRED
      const lockedReq = new NextRequest("https://mekty.kz/api/workspace/files", {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${sessionJwt}` },
      });
      const lockedRes = await proxy(lockedReq);
      expect(lockedRes.status).toBe(403);
      expect(await lockedRes.json()).toMatchObject({ code: "OS_2FA_REQUIRED" });

      // Чужая 2FA-cookie -> 403 OS_2FA_REQUIRED
      const foreignReq = new NextRequest("https://mekty.kz/api/agents/terminal", {
        method: "POST",
        headers: {
          host: "mekty.kz",
          origin: "https://mekty.kz",
          cookie: `${SESSION_COOKIE_NAME}=${sessionJwt}; ${OS_2FA_COOKIE_NAME}=${foreign2faJwt}`,
        },
      });
      const foreignRes = await proxy(foreignReq);
      expect(foreignRes.status).toBe(403);

      // Валидная сессия + валидная 2FA-cookie того же пользователя -> 200
      const okReq = new NextRequest("https://mekty.kz/api/workspace/files", {
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${sessionJwt}; ${OS_2FA_COOKIE_NAME}=${valid2faJwt}`,
        },
      });
      const okRes = await proxy(okReq);
      expect(okRes.status).toBe(200);
    } finally {
      if (prevMongo === undefined) delete process.env.MONGODB_URI;
      else process.env.MONGODB_URI = prevMongo;
    }
  });
});
