import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * Сводка успеваемости школы объединена с отчётом школы: один экран, одни
 * фильтры и одно определение качества. Старый адрес ведёт туда же с фильтрами.
 */
export default async function SchoolPerformancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (["quarter", "from", "to", "class", "subject"].includes(key) && typeof value === "string") query.set(key, value);
  }
  redirect(query.size ? `/school/reports?${query}` : "/school/reports");
}
