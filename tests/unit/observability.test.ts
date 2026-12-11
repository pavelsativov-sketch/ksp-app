import { describe, expect, it } from "vitest";
import { buildSentryEnvelope } from "@/lib/logger";
import { scrubClientError, scrubPath } from "@/lib/client-error";

describe("Sentry envelope и клиентские ошибки без PII", () => {
  it("строит envelope на /envelope/ с учётом пути в DSN", () => {
    const env = buildSentryEnvelope("https://pubkey@o1.ingest.sentry.io/prefix/42", "boom", { a: 1 }, 1_765_000_000_000)!;
    expect(env.url).toBe("https://o1.ingest.sentry.io/prefix/api/42/envelope/");
    expect(env.authHeader).toContain("sentry_key=pubkey");
    const [header, item, event] = env.body.trim().split("\n").map((line) => JSON.parse(line));
    expect(item.type).toBe("event");
    expect(event.event_id).toBe(header.event_id);
    expect(event.message.formatted).toBe("boom");
    expect(buildSentryEnvelope("not a dsn", "x")).toBeNull();
  });

  it("вырезает email, телефоны и токены из текста и пути", () => {
    expect(scrubClientError("fail for teacher@school.kz +7 777 123 45 67")).toBe("fail for [email] [number]");
    expect(scrubPath("/my/abcdefghijklmnop1234?pin=1")).toBe("/my/:id");
    expect(scrubPath("/plans/507f1f77bcf86cd799439011/edit")).toBe("/plans/:id/edit");
  });
});
