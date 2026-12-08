import { NextResponse } from "next/server";
import { z } from "zod";
import { AdminError, requirePlatformModerator } from "@/lib/admin/auth";
import { COL, getDb } from "@/lib/mongo";
import {
  resolveSafetyIncident,
  unblockUserAi,
  type AiSafetyBlockDoc,
  type AiSafetyIncidentDoc,
} from "@/lib/ai/guard";

export const runtime = "nodejs";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("unblock"),
    target_user_id: z.string().regex(/^[a-f\d]{24}$/i),
    note: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("resolve"),
    incident_id: z.string().regex(/^[a-f\d]{24}$/i),
    note: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("manual_block"),
    target_user_id: z.string().regex(/^[a-f\d]{24}$/i),
    duration_minutes: z.number().int().min(15).max(7 * 24 * 60).default(120),
    note: z.string().trim().max(300).optional(),
  }),
]);

export async function GET(req: Request) {
  try {
    const { role } = await requirePlatformModerator();
    const url = new URL(req.url);
    const statusFilter = url.searchParams.get("status");
    const db = await getDb();
    const now = new Date();

    const incidentQuery: Record<string, unknown> = {};
    if (statusFilter === "open" || statusFilter === "reviewed" || statusFilter === "unblocked") {
      incidentQuery.status = statusFilter;
    }

    const [incidents, activeBlocks] = await Promise.all([
      db.collection<AiSafetyIncidentDoc>(COL.aiSafetyIncidents)
        .find(incidentQuery)
        .sort({ created_at: -1 })
        .limit(150)
        .toArray(),
      db.collection<AiSafetyBlockDoc>(COL.aiSafetyBlocks)
        .find({ blocked_until: { $gt: now }, unblocked_at: null })
        .sort({ blocked_until: -1 })
        .limit(100)
        .toArray(),
    ]);

    return NextResponse.json(
      { role, incidents, activeBlocks },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    if (error instanceof AdminError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Ошибка загрузки очереди модерации" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const { user, role } = await requirePlatformModerator();
    const parsed = actionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Некорректные данные" }, { status: 400 });
    }

    const db = await getDb();
    const now = new Date();

    if (parsed.data.action === "unblock") {
      const ok = await unblockUserAi(user.id, parsed.data.target_user_id, parsed.data.note);
      await db.collection(COL.platformAuditEvents).insertOne({
        actor_id: user.id,
        actor_role: role,
        target_user_id: parsed.data.target_user_id,
        action: "moderation.ai_unblocked",
        note: parsed.data.note ?? null,
        created_at: now,
      });
      return NextResponse.json({ ok: true, unblocked: ok }, { headers: { "Cache-Control": "no-store" } });
    }

    if (parsed.data.action === "resolve") {
      const ok = await resolveSafetyIncident(user.id, parsed.data.incident_id, parsed.data.note);
      await db.collection(COL.platformAuditEvents).insertOne({
        actor_id: user.id,
        actor_role: role,
        action: "moderation.incident_resolved",
        resource_id: parsed.data.incident_id,
        note: parsed.data.note ?? null,
        created_at: now,
      });
      return NextResponse.json({ ok: true, resolved: ok }, { headers: { "Cache-Control": "no-store" } });
    }

    const blockedUntil = new Date(now.getTime() + parsed.data.duration_minutes * 60_000);
    await db.collection<AiSafetyBlockDoc>(COL.aiSafetyBlocks).updateOne(
      { user_id: parsed.data.target_user_id },
      {
        $set: {
          school_ids: [],
          role: "teacher",
          blocked_until: blockedUntil,
          reason_category: "prompt_injection",
          score: 8,
          incident_id: "manual",
          unblocked_by: null,
          unblocked_at: null,
          updated_at: now,
        },
        $setOnInsert: { user_id: parsed.data.target_user_id, created_at: now },
      },
      { upsert: true },
    );
    await db.collection(COL.platformAuditEvents).insertOne({
      actor_id: user.id,
      actor_role: role,
      target_user_id: parsed.data.target_user_id,
      action: "moderation.ai_manual_block",
      duration_minutes: parsed.data.duration_minutes,
      note: parsed.data.note ?? null,
      created_at: now,
    });
    return NextResponse.json(
      { ok: true, blockedUntil: blockedUntil.toISOString() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AdminError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Ошибка выполнения действия модерации" }, { status: 500 });
  }
}
