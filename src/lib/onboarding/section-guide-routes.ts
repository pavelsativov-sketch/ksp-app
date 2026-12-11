/**
 * Лёгкая часть 3D-гидов: маршрут → id гида и отметки «уже показан».
 * Тексты гидов (section-guides.ts, >1000 строк) грузятся через import() только
 * когда гид действительно открывается, чтобы не попадать в бандл каждой страницы.
 */

/** Определяет id 3D-гида для текущего маршрута. */
export function resolveSectionGuideId(pathname: string): string | null {
  const path = pathname.split("?")[0] || "/";
  if (path === "/dashboard") return "dashboard";
  if (path === "/plans/new") return "plans-new";
  if (path === "/plans" || path.startsWith("/plans/")) return "plans";
  if (path === "/longterm" || path.startsWith("/longterm/")) return "longterm";
  if (path === "/gradebook" || path.startsWith("/gradebook/") || path === "/assignments" || path.startsWith("/assignments/")) {
    return "gradebook";
  }
  if (path === "/import" || path.startsWith("/import/")) return "import";
  if (path === "/ai" || path.startsWith("/ai/")) return "ai-history";
  if (path === "/analytics" || path.startsWith("/analytics/")) return "analytics";
  if (path === "/library" || path.startsWith("/library/")) return "library";
  if (path === "/textbooks" || path.startsWith("/textbooks/")) return "textbooks";
  if (path === "/kits" || path.startsWith("/kits/")) return "kits";
  if (path === "/templates" || path.startsWith("/templates/")) return "templates";
  if (path === "/school" || path.startsWith("/school/workspace") || path.startsWith("/school/agents")) {
    return "school-os";
  }
  if (path.startsWith("/school/reports")) return "school-reports";
  if (path.startsWith("/school/")) return "school-cabinet";
  if (path === "/favorites" || path.startsWith("/favorites/")) return "favorites";
  if (path === "/profile" || path.startsWith("/profile/") || path === "/notifications" || path === "/feedback") {
    return "profile";
  }
  if (path === "/admin" || path.startsWith("/admin/")) return "admin";
  return null;
}

const STORAGE_PREFIX = "mekty:section-guide:v1:";

export function guideStorageKey(userKey: string): string {
  return `${STORAGE_PREFIX}${userKey.toLowerCase().trim() || "anon"}`;
}

export function readSeenSections(userKey: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(guideStorageKey(userKey));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === "string"));
  } catch {
    return new Set();
  }
}

export function markSectionSeen(userKey: string, sectionId: string): void {
  if (typeof window === "undefined") return;
  try {
    const seen = readSeenSections(userKey);
    seen.add(sectionId);
    window.localStorage.setItem(guideStorageKey(userKey), JSON.stringify([...seen]));
  } catch {
    /* приватный режим / переполненный localStorage — не ломаем работу */
  }
}
