import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getActiveSchool } from "@/lib/school/active";
import { requireSchoolPermission } from "@/lib/school-permissions";
import { hasSchoolPermission } from "@/lib/school/role-matrix";
import { getDict } from "@/lib/i18n/server";
import { COL, getDb } from "@/lib/mongo";
import { NoSchool } from "@/components/school/no-school";
import { SchoolSafetyPanel } from "@/components/school/safety-panel";
import type { AiSafetyBlockDoc, AiSafetyIncidentDoc } from "@/lib/ai/guard";

export const dynamic = "force-dynamic";

export default async function SchoolSafetyPage({
  searchParams,
}: {
  searchParams: Promise<{ school?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/school/safety");

  const sp = await searchParams;
  const activeSchool = await getActiveSchool(user.id);
  const schoolId = sp.school || activeSchool?._id?.toString();
  if (!schoolId) return <NoSchool />;

  const { locale } = await getDict();
  const isKk = locale === "kk";

  let canManageBlocks = false;
  try {
    const member = await requireSchoolPermission(user.id, schoolId, "school:safety:review");
    canManageBlocks = hasSchoolPermission(member.role, member.granted_permissions, "school:safety:manage");
  } catch {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 md:px-6">
        <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-6 text-sm text-destructive">
          {isKk
            ? "Қолжетімділік жоқ: AI қауіпсіздік журналы тек мектеп басшысы мен орынбасарларына ашық."
            : "Доступ запрещён: журнал безопасности AI доступен только Руководителю (Директору) и Замам."}
        </div>
      </div>
    );
  }

  const db = await getDb();
  const now = new Date();
  const [incidents, activeBlocks] = await Promise.all([
    db.collection<AiSafetyIncidentDoc>(COL.aiSafetyIncidents)
      .find({ school_ids: schoolId })
      .sort({ created_at: -1 })
      .limit(100)
      .toArray(),
    db.collection<AiSafetyBlockDoc>(COL.aiSafetyBlocks)
      .find({ school_ids: schoolId, blocked_until: { $gt: now }, unblocked_at: null })
      .sort({ blocked_until: -1 })
      .limit(50)
      .toArray(),
  ]);

  const serializedIncidents = incidents.map((inc) => ({
    id: inc._id?.toString() ?? "",
    user_id: inc.user_id,
    role: inc.role,
    endpoint: inc.endpoint,
    category: inc.category,
    severity: inc.severity,
    score: inc.score,
    factors: inc.factors ?? [],
    action_taken: inc.action_taken,
    block_duration_minutes: inc.block_duration_minutes,
    status: inc.status,
    snippet_redacted: inc.snippet_redacted,
    created_at: new Date(inc.created_at).toISOString(),
  }));

  const serializedBlocks = activeBlocks.map((b) => ({
    id: b._id?.toString() ?? "",
    user_id: b.user_id,
    role: b.role,
    reason_category: b.reason_category,
    score: b.score,
    blocked_until: new Date(b.blocked_until).toISOString(),
  }));

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-6">
      <header className="mb-6">
        <p className="editorial-kicker">{isKk ? "Қауіпсіздік" : "Безопасность AI"}</p>
        <h1 className="editorial-display mt-1 text-3xl">
          {isKk ? "Мектептегі AI-цензура және бұғаттаулар" : "AI-цензура и блокировки школы"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isKk
            ? "Промптты айналып өту әрекеттері, тәуекел факторлары және уақытша бұғаттауларды басқару."
            : "Попытки обхода промптов, факторы риска и управление временными блокировками участников школы."}
        </p>
      </header>

      <SchoolSafetyPanel
        schoolId={schoolId}
        initialIncidents={serializedIncidents}
        initialBlocks={serializedBlocks}
        canManageBlocks={canManageBlocks}
        locale={isKk ? "kk" : "ru"}
      />
    </div>
  );
}
