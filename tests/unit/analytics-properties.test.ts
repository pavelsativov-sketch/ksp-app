import { describe, expect, it } from "vitest";
import { sanitizeClientProperties } from "@/lib/analytics";

describe("sanitizeClientProperties", () => {
  it("keeps flat primitives and truncates long strings", () => {
    expect(sanitizeClientProperties({ page: "/plans", n: 3, ok: true, none: null, long: "x".repeat(600) }))
      .toEqual({ page: "/plans", n: 3, ok: true, none: null, long: "x".repeat(500) });
  });

  it("drops nested values, operator keys and non-finite numbers", () => {
    expect(sanitizeClientProperties({ obj: { a: 1 }, arr: [1], $where: "x", inf: Infinity, keep: "y" }))
      .toEqual({ keep: "y" });
  });

  it("keeps at most 30 keys", () => {
    const many = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`k${i}`, i]));
    expect(Object.keys(sanitizeClientProperties(many))).toHaveLength(30);
  });
});
