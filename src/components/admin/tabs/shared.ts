import type { getAdminDashboard } from "@/lib/admin/queries";

export type DashboardData = Awaited<ReturnType<typeof getAdminDashboard>>;

export function fmtNum(value: number): string {
  return Number(value || 0).toLocaleString("ru-RU");
}

export function fmtKzDate(value: string | null, withTime = true): string {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString("ru-RU", {
      timeZone: "Asia/Almaty",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    });
  } catch {
    return value;
  }
}
