// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AdminShell } from "@/components/admin/admin-shell";
import type { AdminControlCenterExtras } from "@/lib/admin/control-center";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin",
}));

afterEach(() => {
  cleanup();
});

const sampleExtras: AdminControlCenterExtras = {
  envStatuses: [
    {
      key: "MERCURY_API_KEY",
      name: "Inception Mercury 3",
      group: "text_ai",
      configured: true,
      hint: "Основной генератор КСП",
    },
    {
      key: "PRESENTON_API_KEY",
      name: "Presenton Cloud v3 (.pptx)",
      group: "media_ai",
      configured: true,
      hint: "Дизайнерские презентации",
    },
    {
      key: "RESEND_API_KEY",
      name: "Resend (Почтовый шлюз)",
      group: "infra",
      configured: false,
      hint: "Запросы приходят в админку",
    },
  ],
  providerHealth: [
    {
      provider: "Inception Mercury 3",
      model: "mercury-3",
      calls: 42,
      okCount: 41,
      failCount: 1,
      successRate: 98,
      avgDurationMs: 2400,
      lastError: null,
      lastSeenAt: "2026-11-18T03:00:00.000Z",
    },
  ],
  schools: [
    {
      id: "s1",
      name: "Гимназия №15",
      code: "GYM15",
      city: "Алматы",
      region: "Алматы",
      academicYear: "2026-2027",
      membersCount: 12,
      studentsCount: 340,
      createdAt: "2026-11-10T00:00:00.000Z",
    },
  ],
  recentPlans: [
    {
      id: "66f000000000000000000001",
      title: "Квадратные уравнения",
      grade: 8,
      language: "ru",
      visibility: "public",
      hidden: false,
      ownerId: "u1",
      ownerEmail: "teacher@school.kz",
      ownerName: "Алия Сериковна",
      likesCount: 5,
      viewsCount: 28,
      createdAt: "2026-11-18T02:00:00.000Z",
    },
  ],
  auditRows: [
    {
      id: "a1",
      action: "reset_2fa",
      adminId: "adm1",
      adminEmail: "admin@mekty.kz",
      targetUserId: "u1",
      targetEmail: "teacher@school.kz",
      summary: "teacher@school.kz · потерян телефон",
      at: "2026-11-18T02:30:00.000Z",
    },
  ],
  counts: {
    totalPlans: 120,
    publicPlans: 45,
    sorSochCount: 18,
    schoolDocsCount: 9,
    journalStudentsCount: 230,
    assignmentsCount: 34,
  },
  siteAnalytics: {
    pageViews30d: 1850,
    exports30d: 94,
    returningUsers30d: 16,
    topPages: [{ path: "/plans/new", views: 410 }],
  },
  userEmailMap: {
    u1: { email: "teacher@school.kz", name: "Алия Сериковна" },
  },
};

describe("AdminShell control center (вкладки грузятся отдельными чанками)", () => {
  it("switches across all admin sections and renders live data", async () => {
    render(
      <AdminShell
        initialTab="overview"
        data={{
          query: { q: "", page: 1 },
          pages: 1,
          matchedUsers: 2,
          stats: {
            totalUsers: 25,
            month: "2026-11",
            generations: 80,
            images: 30,
            requests: 200,
            errors: 4,
            tokens: 150000,
            avgDuration: 2100,
          },
          users: [
            { id: "u1", email: "teacher@school.kz", name: "Алия Сериковна", createdAt: "2026-11-01T00:00:00.000Z", generations: 12, images: 4 },
            { id: "u2", email: "free@school.kz", name: "Марат К.", createdAt: "2026-11-12T00:00:00.000Z", generations: 2, images: 0 },
          ],
        }}
        overview={{
          totalUsers: 25,
          newUsers7: 4,
          newUsers30: 15,
          activeUsers7: 11,
          plans7: 30,
          plans30: 120,
          generations7: 25,
          generations30: 80,
          failures7: 1,
          failures30: 4,
          daily: [{ day: "2026-11-18", users: 2, plans: 6, generations: 5 }],
        }}
        feedbackRows={[
          {
            id: "fb1",
            userId: "u2",
            userEmail: "free@school.kz",
            contactName: "Марат",
            contactInfo: "+77771234567",
            rating: 5,
            comment: "Хотим подключить всю школу",
            category: "school_lead",
            status: "new",
            createdAt: "2026-11-18T03:10:00.000Z",
          },
        ]}
        queue={[]}
        hiddenPlans={[]}
        extras={sampleExtras}
      />,
    );

    // 1. Дашборд показывает баннер о новой заявке
    expect(await screen.findByText(/Требуют внимания/i, {}, { timeout: 5000 })).toBeTruthy();

    // 2. Заявки и поддержка
    fireEvent.click(screen.getByRole("button", { name: /Заявки и поддержка/i }));
    expect(await screen.findByText(/Хотим подключить всю школу/i, {}, { timeout: 5000 })).toBeTruthy();

    // 3. Пользователи
    fireEvent.click(screen.getByRole("button", { name: /Пользователи/i }));
    expect(await screen.findByText("free@school.kz", {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByText("teacher@school.kz")).toBeTruthy();

    // 4. ИИ и система
    fireEvent.click(screen.getByRole("button", { name: /ИИ и система/i }));
    expect(await screen.findByText("Presenton Cloud v3 (.pptx)", {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByText("mercury-3")).toBeTruthy();

    // 5. Уроки и школы
    fireEvent.click(screen.getByRole("button", { name: /Уроки и школы/i }));
    expect(await screen.findByText("Квадратные уравнения", {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByText("Гимназия №15")).toBeTruthy();

    // 6. Аудит
    fireEvent.click(screen.getByRole("button", { name: /Аудит и трафик/i }));
    expect(await screen.findByText("Сброс 2FA", {}, { timeout: 5000 })).toBeTruthy();
  }, 30_000); // вкладки грузятся отдельными чанками: под нагрузкой полного прогона 5 с не хватает
});
