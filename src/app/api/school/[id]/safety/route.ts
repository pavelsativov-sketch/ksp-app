import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/api-auth";
import { requireSchoolPermission } from "@/lib/school-permissions";
import { hasSchoolPermission } from "@/lib/school/role-matrix";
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
]);

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  try {
    const { id: schoolId } = await ctx.params;
    const member = await requireSchoolPermission(auth.user.id, schoolId, "school:safety:review");
    const canManageBlocks = hasSchoolPermission(member.role, member.granted_permissions, "school:safety:manage");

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

    return NextResponse.json(
      { incidents, activeBlocks, canManageBlocks },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ошибка";
    return NextResponse.json(
      { error: message },
      { status: message.startsWith("Access denied") ? 403 : 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  try {
    const { id: schoolId } = await ctx.params;
    await requireSchoolPermission(auth.user.id, schoolId, "school:safety:review");

    const parsed = actionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Некорректные данные" }, { status: 400 });
    }

    const db = await getDb();
    if (parsed.data.action === "unblock") {
      // Управление блокировками AI требует повышенного права school:safety:manage (только руководитель/директор).
      await requireSchoolPermission(auth.user.id, schoolId, "school:safety:manage");
      // Убеждаемся, что пользователь относится к этой школе
      const member = await db.collection(COL.schoolMembers).findOne({
        school_id: schoolId,
        user_id: parsed.data.target_user_id,
      });
      if (!member) {
        return NextResponse.json({ error: "Участник не найден в этой школе" }, { status: 404 });
      }
      const unblocked = await unblockUserAi(auth.user.id, parsed.data.target_user_id, parsed.data.note);
      await db.collection(COL.schoolAuditEvents).insertOne({
        school_id: schoolId,
        actor_id: auth.user.id,
        target_user_id: parsed.data.target_user_id,
        action: "ai_safety.unblocked",
        resource_type: "ai_safety_block",
        resource_id: parsed.data.target_user_id,
        note: parsed.data.note ?? null,
        created_at: new Date(),
      });
      return NextResponse.json({ ok: true, unblocked }, { headers: { "Cache-Control": "no-store" } });
    }

    const resolved = await resolveSafetyIncident(auth.user.id, parsed.data.incident_id, parsed.data.note, schoolId);
    if (!resolved) {
      return NextResponse.json({ error: "Инцидент не найден в этой школе" }, { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    await db.collection(COL.schoolAuditEvents).insertOne({
      school_id: schoolId,
      actor_id: auth.user.id,
      action: "ai_safety.incident_resolved",
      resource_type: "ai_safety_incident",
      resource_id: parsed.data.incident_id,
      note: parsed.data.note ?? null,
      created_at: new Date(),
    });
    return NextResponse.json({ ok: true, resolved }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ошибка";
    return NextResponse.json(
      { error: message },
      { status: message.startsWith("Access denied") ? 403 : 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
