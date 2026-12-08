import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { clearOs2faCookie } from "@/lib/security/os-totp";
import { getDb, COL } from "@/lib/mongo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/os/2fa/lock — немедленно заблокировать доступ к рабочей области ОС
 * (удаляет 2FA-cookie до повторного подтверждения кода).
 */
export async function POST() {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;

  await clearOs2faCookie();
  try {
    const db = await getDb();
    await db.collection(COL.auditLog).insertOne({
      school_id: "os-security",
      user_id: auth.user.id,
      action: "os_2fa_locked",
      meta: {},
      created_at: new Date(),
    });
  } catch {
    /* ignore audit error */
  }
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
