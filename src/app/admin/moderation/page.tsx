import { redirect, notFound } from "next/navigation";
import { AdminError, requirePlatformModerator } from "@/lib/admin/auth";
import { PLATFORM_ROLE_LABELS } from "@/lib/admin/roles";
import { COL, getDb } from "@/lib/mongo";
import type { UserDoc } from "@/lib/auth";
import type { AiSafetyBlockDoc, AiSafetyIncidentDoc } from "@/lib/ai/guard";
import { ModerationClient } from "@/components/admin/moderation-client";
import { HiddenPlansList, ModerationQueue } from "@/components/admin/moderation-controls";
import { listHiddenPlans, listModerationQueue } from "@/lib/moderation";

export const dynamic = "force-dynamic";

export default async function AdminModerationPage() {
  let actorRole: "platform_moderator" | "platform_admin" = "platform_moderator";
  try {
    const { role } = await requirePlatformModerator();
    actorRole = role === "platform_admin" ? "platform_admin" : "platform_moderator";
  } catch (error) {
    if (error instanceof AdminError && error.status === 401) {
      redirect("/login?next=/admin/moderation");
    }
    notFound();
  }

  const db = await getDb();
  const now = new Date();
  const [incidents, activeBlocks, dbModerators, planReports, hiddenPlans] = await Promise.all([
    db.collection<AiSafetyIncidentDoc>(COL.aiSafetyIncidents)
      .find({})
      .sort({ created_at: -1 })
      .limit(100)
      .toArray(),
    db.collection<AiSafetyBlockDoc>(COL.aiSafetyBlocks)
      .find({ blocked_until: { $gt: now }, unblocked_at: null })
      .sort({ blocked_until: -1 })
      .limit(100)
      .toArray(),
    actorRole === "platform_admin"
      ? db.collection<UserDoc>(COL.users)
          .find({ platform_role: "platform_moderator" }, { projection: { email: 1, full_name: 1 } })
          .sort({ created_at: -1 })
          .toArray()
      : Promise.resolve([]),
    listModerationQueue().catch(() => []),
    listHiddenPlans().catch(() => []),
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

  const serializedModerators = dbModerators.map((m) => ({
    id: m._id.toString(),
    email: m.email,
    fullName: m.full_name,
  }));

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {PLATFORM_ROLE_LABELS.ru[actorRole]}
          </p>
          <h1 className="text-2xl font-bold text-foreground">Модерация платформы и безопасности AI</h1>
          <p className="text-sm text-muted-foreground">
            Очередь срабатываний AI-цензуры, временных блокировок и жалоб на публичные планы библиотеки.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-sm">
          <div className="rounded-xl border border-border bg-card px-4 py-2">
            <span className="text-muted-foreground">Инцидентов AI: </span>
            <strong className="text-foreground">{serializedIncidents.length}</strong>
          </div>
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2">
            <span className="text-amber-800 dark:text-amber-200">Активных блокировок: </span>
            <strong className="text-amber-900 dark:text-amber-100">{serializedBlocks.length}</strong>
          </div>
          <div className="rounded-xl border border-border bg-card px-4 py-2">
            <span className="text-muted-foreground">Жалоб на КСП: </span>
            <strong className="text-foreground">{planReports.length}</strong>
          </div>
        </div>
      </div>

      <ModerationClient
        actorRole={actorRole}
        initialIncidents={serializedIncidents}
        initialBlocks={serializedBlocks}
        initialModerators={serializedModerators}
      />

      <section className="mt-6 space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            Жалобы на публичные планы библиотеки ({planReports.length})
          </h2>
          <p className="text-xs text-muted-foreground">
            Скрытие убирает план из библиотеки и по ссылкам для всех, кроме автора; действие пишется в аудит.
          </p>
        </div>
        <ModerationQueue items={planReports} />
        <HiddenPlansList items={hiddenPlans} />
      </section>
    </main>
  );
}
