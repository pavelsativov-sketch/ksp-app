// @vitest-environment jsdom
import * as React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/components/three/three-stage", () => ({ ThreeStage: () => null }));

import { AppShell } from "@/components/app/app-shell";
import { buildSidebarModel, type SidebarContext } from "@/components/app/sidebar-config";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response("{}"))),
  );
});

afterEach(() => {
  cleanup();
});

describe("MVP Sidebar Information Architecture (sidebar-config)", () => {
  const roleScenarios: Array<{ name: string; ctx: Omit<SidebarContext, "locale"> }> = [
    { name: "student", ctx: { schoolRole: "student", platformRole: "user" } },
    { name: "teacher", ctx: { schoolRole: "teacher", platformRole: "user" } },
    { name: "deputy", ctx: { schoolRole: "deputy", platformRole: "user" } },
    { name: "director", ctx: { schoolRole: "director", platformRole: "user" } },
    { name: "platform_moderator", ctx: { schoolRole: "teacher", platformRole: "platform_moderator", isModerator: true } },
    { name: "platform_admin", ctx: { schoolRole: "director", platformRole: "platform_admin", isAdmin: true, isModerator: true } },
  ];

  it("не допускает дублирующихся названий пунктов меню ни для одной роли (RU и KK)", () => {
    for (const locale of ["ru", "kk"] as const) {
      for (const scenario of roleScenarios) {
        const model = buildSidebarModel({ locale, ...scenario.ctx });
        const topLabels = [...model.groups.flatMap((g) => g.items.map((i) => i.label)), ...model.footer.map((i) => i.label)];
        expect(new Set(topLabels).size, `Дубли в меню для ${scenario.name} (${locale}): ${topLabels.join(", ")}`).toBe(topLabels.length);
      }
    }
  });

  it("строго изолирует меню роли Ученик (без КСП, школы, управления и админки)", () => {
    const model = buildSidebarModel({ locale: "ru", schoolRole: "student", platformRole: "user", unreadNotifications: 3 });
    expect(model.showCreateCta).toBe(false);
    expect(model.roleTone).toBe("student");
    const hrefs = [...model.groups.flatMap((g) => g.items.map((i) => i.href)), ...model.footer.map((i) => i.href)];
    expect(hrefs).toEqual(["/analytics", "/notifications", "/profile", "/feedback"]);
    expect(model.groups[0]?.items[1]?.badge).toBe(3);
  });

  it("разделяет права Учителя, Руководителя/Замов, Модератора и Администратора в меню", () => {
    const teacher = buildSidebarModel({ locale: "ru", schoolRole: "teacher", platformRole: "user" });
    const teacherHrefs = teacher.groups.flatMap((g) => g.items.map((i) => i.href));
    expect(teacher.showCreateCta).toBe(true);
    expect(teacherHrefs).toContain("/analytics");
    expect(teacherHrefs).toContain("/gradebook");
    expect(teacherHrefs).not.toContain("/school/teachers");
    expect(teacherHrefs).not.toContain("/school/safety");
    expect(teacherHrefs).not.toContain("/admin/moderation");
    expect(teacherHrefs).not.toContain("/admin");

    const deputy = buildSidebarModel({ locale: "ru", schoolRole: "deputy", platformRole: "user" });
    const deputyHrefs = deputy.groups.flatMap((g) => g.items.map((i) => i.href));
    expect(deputyHrefs).not.toContain("/analytics/school");
    expect(deputyHrefs).toContain("/school/settings");
    expect(deputyHrefs).toContain("/school/teachers");
    expect(deputyHrefs).toContain("/school/approvals");
    expect(deputyHrefs).toContain("/school/reports");
    expect(deputyHrefs).toContain("/school/safety");
    expect(deputyHrefs).not.toContain("/admin/moderation");

    const moderator = buildSidebarModel({ locale: "ru", schoolRole: "teacher", platformRole: "platform_moderator", isModerator: true });
    const modHrefs = moderator.groups.flatMap((g) => g.items.map((i) => i.href));
    expect(modHrefs).toContain("/admin/moderation");
    expect(modHrefs).not.toContain("/admin");

    const admin = buildSidebarModel({ locale: "ru", schoolRole: "director", platformRole: "platform_admin", isAdmin: true, isModerator: true });
    const adminHrefs = admin.groups.flatMap((g) => g.items.map((i) => i.href));
    expect(adminHrefs).toContain("/admin/moderation");
    expect(adminHrefs).toContain("/admin");
  });
});

describe("AppShell interactive MVP sidebar", () => {
  it("отображает карточку роли, 2FA-бейдж, раскрывает подразделы по шеврону и сворачивает меню", () => {
    render(
      <AppShell
        userName="Айжан Серикова"
        userEmail="director@school.kz"
        schoolRole="director"
        schoolName="Школа-лицей №42"
        unreadNotifications={5}
        account={null}
      >
        <p>Контент</p>
      </AppShell>,
    );

    expect(screen.getAllByText("Руководитель").length).toBeGreaterThan(0);
    expect(screen.getByText("Школа-лицей №42")).toBeTruthy();
    expect(screen.getByText("QR 2FA")).toBeTruthy();
    expect(screen.getByText("Создать урок / КСП")).toBeTruthy();
    expect(screen.getByText("Безопасность AI")).toBeTruthy();

    // По умолчанию подразделы «КСП и уроки» скрыты на /dashboard; по клику на шеврон раскрываются
    expect(screen.queryByText("Импорт из Word")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Раскрыть раздел: КСП и уроки/i }));
    expect(screen.getByText("Импорт из Word")).toBeTruthy();
    expect(screen.getByText("История ИИ")).toBeTruthy();

    // Сворачивание боковой панели сохраняется в localStorage
    fireEvent.click(screen.getByRole("button", { name: "Свернуть меню" }));
    expect(localStorage.getItem("mekty:sidebar-collapsed")).toBe("1");
    expect(screen.getByRole("button", { name: "Развернуть меню" })).toBeTruthy();
  });
});
