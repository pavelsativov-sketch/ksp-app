import { redirect } from "next/navigation";

/** Старый адрес рабочей области: всё живёт на /school, параметры (?tab, ?os, ?url) сохраняются. */
export default async function LegacyWorkspacePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, item);
  }
  const qs = query.toString();
  redirect(qs ? `/school?${qs}` : "/school");
}
