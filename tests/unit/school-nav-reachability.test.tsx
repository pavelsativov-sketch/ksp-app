/**
 * Разделы школы должны быть достижимы из бокового меню (sidebar-config).
 *
 * Проверка по факту: страница существует в `src/app/school/<раздел>` — значит
 * на неё должна вести ссылка из меню хотя бы одной роли. Раньше разделы
 * перечислял рельс `school-rail.tsx`, который нигде не рендерился, и часть
 * страниц была недостижима.
 *
 * Обратная сторона: в меню нет ссылок на несуществующие страницы, а учитель
 * не видит пунктов, которыми не может пользоваться.
 */
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { buildSidebarModel, type SidebarContext, type SidebarModel } from "@/components/app/sidebar-config";

const SCHOOL_DIR = join(process.cwd(), "src", "app", "school");

/** Существующие разделы школы. */
function existingSections(): string[] {
  return readdirSync(SCHOOL_DIR).filter((entry) => statSync(join(SCHOOL_DIR, entry)).isDirectory());
}

/** Все адреса меню: пункты, подпункты и подвал. */
function hrefs(model: SidebarModel): string[] {
  return [
    ...model.groups.flatMap((g) => g.items.flatMap((i) => [i.href, ...(i.children ?? []).map((c) => c.href)])),
    ...model.footer.map((i) => i.href),
  ];
}

/**
 * Страницы без собственного пункта меню: «Классы» и «Ученики» открываются из
 * «Участники и роли», создание школы — из обзора и экрана «Подключите школу»,
 * workspace — старый адрес рабочей области.
 */
const NOT_IN_MENU = ["workspace", "classes", "students", "create"];

const ctx = (extra: Omit<SidebarContext, "locale">, locale: "ru" | "kk" = "ru") => buildSidebarModel({ locale, ...extra });
const director = ctx({ schoolRole: "director" });
const teacher = ctx({ schoolRole: "teacher" });
const noSchoolTeacher = ctx({ schoolRole: null });

describe("навигация школы", () => {
  it.each(existingSections().filter((s) => !NOT_IN_MENU.includes(s)))("раздел %s достижим из меню", (section) => {
    const all = new Set([...hrefs(director), ...hrefs(teacher), ...hrefs(noSchoolTeacher)]);
    expect(all.has(`/school/${section}`), `нет пункта меню для раздела ${section}`).toBe(true);
  });

  it("в меню нет ссылок на несуществующие разделы школы", () => {
    for (const model of [director, teacher, noSchoolTeacher]) {
      const missing = hrefs(model)
        .filter((href) => href.startsWith("/school/"))
        .map((href) => href.replace("/school/", "").split(/[/?]/)[0])
        .filter((slug) => !existingSections().includes(slug));
      expect(missing, `нет таких страниц: ${missing.join(", ")}`).toEqual([]);
    }
  });

  it("учитель видит журнал, аналитику, КСП, генераторы и ИИ-агента, но не управление школой", () => {
    const list = hrefs(teacher);
    for (const href of ["/gradebook", "/analytics", "/plans", "/school/sor-soch", "/school/iom", "/school"]) {
      expect(list).toContain(href);
    }
    for (const href of ["/school/vsk", "/school/settings", "/school/teachers", "/school/reports", "/school/safety"]) {
      expect(list).not.toContain(href);
    }
  });

  it("без школы нет «Подключений»: страница требует школу", () => {
    expect(hrefs(noSchoolTeacher)).not.toContain("/school/connectors");
    expect(hrefs(teacher)).toContain("/school/connectors");
  });

  it("руководство видит посещаемость, КТП, согласование, отчёт, участников, настройки и безопасность", () => {
    const list = hrefs(director);
    for (const href of [
      "/school/attendance",
      "/school/quality",
      "/school/curriculum",
      "/school/approvals",
      "/school/reports",
      "/school/teachers",
      "/school/settings",
      "/school/safety",
      "/school/vsk",
    ]) {
      expect(list).toContain(href);
    }
    // Сводка /analytics/school объединена с отчётом школы — отдельного пункта нет.
    expect(list).not.toContain("/analytics/school");
  });

  it("подписи подпунктов переведены на казахский", () => {
    const labelsOf = (model: SidebarModel) => model.groups.flatMap((g) => g.items.flatMap((i) => (i.children ?? []).map((c) => c.label)));
    const ru = labelsOf(director);
    const kk = labelsOf(ctx({ schoolRole: "director" }, "kk"));
    expect(kk.length).toBe(ru.length);
    const same = kk.filter((label, i) => label === ru[i]);
    expect(same, `не переведены: ${same.join(", ")}`).toEqual([]);
  });

  it("в меню нет «Школьной ОС»", () => {
    for (const locale of ["ru", "kk"] as const) {
      const labels = ctx({ schoolRole: "teacher" }, locale).groups.flatMap((g) => g.items.flatMap((i) => [i.label, ...(i.children ?? []).map((c) => c.label)]));
      expect(labels.join(" | ")).not.toMatch(/Школьная ОС|Мектеп ОЖ/u);
    }
  });

  it("казахские подписи разделов в словаре не являются копией русских", async () => {
    const { dictionaries } = await import("@/lib/i18n/dictionaries");
    const ruNav = dictionaries.ru.school.nav as Record<string, string>;
    const kkNav = dictionaries.kk.school.nav as Record<string, string>;
    const keys = Object.keys(kkNav);
    expect(keys.length).toBeGreaterThan(5);
    // Аббревиатуры и имена продуктов совпадают в обоих языках.
    const SAME_IN_BOTH = new Set(["vsk", "ksp", "workspace"]);
    const untranslated = keys.filter((key) => kkNav[key] === ruNav[key] && !SAME_IN_BOTH.has(key));
    expect(untranslated, `подписи не переведены: ${untranslated.join(", ")}`).toEqual([]);
  });
});
