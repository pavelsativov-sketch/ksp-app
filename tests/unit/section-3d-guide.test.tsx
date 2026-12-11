// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  SECTION_GUIDES,
  guideStorageKey,
  resolveSectionGuide,
} from "@/lib/onboarding/section-guides";
import { Section3DGuide } from "@/components/onboarding/section-3d-guide";

describe("Section 3D Guides catalog & one-time modal", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("maps every major app route to a valid RU/KK 3D section guide", () => {
    const routes: Array<[string, string]> = [
      ["/dashboard", "dashboard"],
      ["/plans/new", "plans-new"],
      ["/plans", "plans"],
      ["/plans/507f1f77bcf86cd799439011", "plans"],
      ["/longterm", "longterm"],
      ["/gradebook", "gradebook"],
      ["/assignments/123", "gradebook"],
      ["/import", "import"],
      ["/ai/history", "ai-history"],
      ["/analytics", "analytics"],
      ["/library", "library"],
      ["/textbooks", "textbooks"],
      ["/kits", "kits"],
      ["/templates", "templates"],
      ["/school", "school-os"],
      ["/school/workspace", "school-os"],
      ["/school/dashboard", "school-cabinet"],
      ["/school/reports", "school-reports"],
      ["/favorites", "favorites"],
      ["/profile", "profile"],
      ["/admin", "admin"],
    ];

    for (const [path, expectedId] of routes) {
      const guide = resolveSectionGuide(path);
      expect(guide, `Route ${path} should resolve to a guide`).not.toBeNull();
      expect(guide!.id).toBe(expectedId);
      expect(guide!.ru.steps).toHaveLength(3);
      expect(guide!.kk.steps).toHaveLength(3);
      expect(guide!.ru.highlights).toHaveLength(3);
      expect(guide!.kk.highlights).toHaveLength(3);
    }

    expect(Object.keys(SECTION_GUIDES).length).toBeGreaterThanOrEqual(16);
  });

  it("opens once on first visit, walks through 3 steps, and does not reopen on next visit", async () => {
    const userKey = "teacher@school.kz";
    const { rerender, unmount } = render(
      <Section3DGuide pathname="/dashboard" userKey={userKey} locale="ru" />,
    );

    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(350);
      await vi.dynamicImportSettled();
    });

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Ваш командный центр Mekty")).toBeInTheDocument();
    expect(screen.getByText("Шаг 1 из 3")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Далее/i }));
    expect(screen.getByText("Шаг 2 из 3")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Далее/i }));
    expect(screen.getByText("Шаг 3 из 3")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Понятно, начать работу/i }));
    expect(screen.queryByRole("dialog")).toBeNull();

    // Сохранено в localStorage
    const stored = JSON.parse(window.localStorage.getItem(guideStorageKey(userKey)) ?? "[]");
    expect(stored).toContain("dashboard");

    // Повторный заход на /dashboard больше не открывает гид автоматически
    unmount();
    const { rerender: rerenderSecond } = render(
      <Section3DGuide pathname="/dashboard" userKey={userKey} locale="ru" />,
    );
    await act(async () => {
      vi.advanceTimersByTime(500);
      await vi.dynamicImportSettled();
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    // В тот же день новый раздел (/library) сам гид не открывает — не больше одного автопоказа в день
    rerenderSecond(<Section3DGuide pathname="/library" userKey={userKey} locale="ru" />);
    await act(async () => {
      vi.advanceTimersByTime(350);
      await vi.dynamicImportSettled();
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    // На следующий день гид нового раздела открывается разово
    window.localStorage.setItem(`mekty:guide-auto-day:${userKey}`, "2000-01-01");
    rerenderSecond(<Section3DGuide pathname="/kits" userKey={userKey} locale="ru" />);
    rerenderSecond(<Section3DGuide pathname="/library" userKey={userKey} locale="ru" />);
    await act(async () => {
      vi.advanceTimersByTime(350);
      await vi.dynamicImportSettled();
    });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Открытая коллекция уроков коллег")).toBeInTheDocument();
  });

  it("supports manual replay via replayNonce and suppresses auto-open over OS 2FA gate", async () => {
    const userKey = "teacher2@school.kz";
    const gate = document.createElement("div");
    gate.setAttribute("data-os-2fa-gate", "true");
    document.body.appendChild(gate);

    const { rerender } = render(
      <Section3DGuide pathname="/school/workspace" userKey={userKey} locale="kk" replayNonce={0} />,
    );
    await act(async () => {
      vi.advanceTimersByTime(400);
      await vi.dynamicImportSettled();
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    // При ручном нажатии кнопки 3D-гид открывается на казахском языке
    rerender(
      <Section3DGuide pathname="/school/workspace" userKey={userKey} locale="kk" replayNonce={1} />,
    );
    await act(async () => {
      vi.advanceTimersByTime(50);
      await vi.dynamicImportSettled();
    });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("2FA қорғалған жұмыс кеңістігі")).toBeInTheDocument();
  });
});
