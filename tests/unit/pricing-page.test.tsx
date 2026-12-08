import { describe, expect, it, vi } from "vitest";

const redirectMock = vi.fn((path: string) => {
  throw new Error(`NEXT_REDIRECT:${path}`);
});
vi.mock("next/navigation", () => ({
  redirect: (path: string) => redirectMock(path),
}));

import PricingPage from "@/app/pricing/page";

describe("Mekty open access (pricing removed)", () => {
  it("redirects /pricing away from any paid tariff page", () => {
    expect(() => PricingPage()).toThrow("NEXT_REDIRECT:/");
    expect(redirectMock).toHaveBeenCalledWith("/");
  });
});
