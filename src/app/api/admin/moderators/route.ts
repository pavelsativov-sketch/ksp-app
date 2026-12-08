import { NextResponse } from "next/server";
import { z } from "zod";
import { AdminError, requireAdmin, setPlatformModeratorRole } from "@/lib/admin/auth";
import { COL, getDb } from "@/lib/mongo";
import type { UserDoc } from "@/lib/auth";

export const runtime = "nodejs";

const updateSchema = z.object({
  user_id: z.string().regex(/^[a-f\d]{24}$/i),
  enabled: z.boolean(),
});

export async function GET() {
  try {
    await requireAdmin();
    const db = await getDb();
    const moderators = await db.collection<UserDoc>(COL.users)
      .find({ platform_role: "platform_moderator" }, { projection: { email: 1, full_name: 1, platform_role: 1, created_at: 1 } })
      .sort({ created_at: -1 })
      .toArray();
    return NextResponse.json(
      {
        moderators: moderators.map((m) => ({
          id: m._id.toString(),
          email: m.email,
          fullName: m.full_name,
          platformRole: m.platform_role ?? "user",
        })),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    if (error instanceof AdminError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Ошибка загрузки списка модераторов" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    const parsed = updateSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Некорректные данные" }, { status: 400 });
    }
    await setPlatformModeratorRole(admin.id, parsed.data.user_id, parsed.data.enabled);
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Ошибка обновления роли модератора" }, { status: 500 });
  }
}
