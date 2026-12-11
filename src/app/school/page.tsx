import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isMongoConfigured } from "@/lib/mongo";
import { getOrInitOs2faStatus } from "@/lib/security/os-totp";
import { sysInfo } from "@/lib/school/sys-info";
import { SchoolWorkspace, type OsTab } from "@/components/school/school-workspace";
import { Os2faGate } from "@/components/workspace/os-2fa-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Рабочая область — Mekty" };

/** Deep-link на вкладку ОС: ?os=browser (коннекторы, задачи) или старый ?tab=… с /school/workspace. */
const TAB_BY_PARAM: Partial<Record<string, OsTab>> = {
  os: "os",
  files: "files",
  "file-manager": "files",
  browser: "browser",
  log: "log",
  "agent-log": "log",
};

export default async function SchoolWorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ os?: string; tab?: string; url?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/school");

  if (isMongoConfigured()) {
    const twoFactor = await getOrInitOs2faStatus(user.id, user.email);
    if (!twoFactor.unlocked) {
      return <Os2faGate initialStatus={twoFactor} userEmail={user.email} />;
    }
  }

  const sp = await searchParams;
  const requested = sp.tab ?? sp.os ?? "";
  // Адрес из ссылки открываем только как http(s): прочие схемы во вкладку браузера не попадают.
  const initialUrl = sp.url && /^https?:\/\//i.test(sp.url) ? sp.url : undefined;
  const initialTab: OsTab = TAB_BY_PARAM[requested] ?? (initialUrl ? "browser" : "os");

  return <SchoolWorkspace sysInfo={await sysInfo()} initialTab={initialTab} initialUrl={initialUrl} />;
}
