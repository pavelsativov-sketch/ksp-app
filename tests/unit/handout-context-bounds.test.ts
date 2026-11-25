import { describe, expect, it } from "vitest";
import { handoutKspContextSchema } from "@/lib/validation/ksp";

describe("handoutKspContextSchema", () => {
  it("accepts a plan-sized lesson context", () => {
    const ok = handoutKspContextSchema.safeParse({
      learningObjectives: ["5.1.1.1 Понимать дроби"],
      assessmentCriteria: ["Сравнивает дроби"],
      stages: [{ stage: "start", activities: "Разминка" }],
    });
    expect(ok.success).toBe(true);
  });

  it("rejects unbounded arrays and strings that would go into the AI prompt", () => {
    expect(handoutKspContextSchema.safeParse({ learningObjectives: Array(51).fill("x") }).success).toBe(false);
    expect(handoutKspContextSchema.safeParse({ assessmentCriteria: ["x".repeat(5_001)] }).success).toBe(false);
    expect(handoutKspContextSchema.safeParse({ stages: [{ stage: "start", activities: "x".repeat(5_001) }] }).success).toBe(false);
    expect(handoutKspContextSchema.safeParse({ stages: Array(11).fill({ stage: "s", activities: "" }) }).success).toBe(false);
  });
});
