import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { requireApiAuth } from "@/lib/api-auth";
import { verifyPassword, type UserDoc } from "@/lib/auth";
import { COL, getDb } from "@/lib/mongo";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import {
  confirmOs2faRebind,
  regenerateOs2faBackupCodes,
  startOs2faRebind,
  verifyCurrentOs2faCode,
  writeSecurityAudit,
} from "@/lib/security/os-totp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

const proofSchema = {
  code: z.string().trim().regex(/^\d{6}$/, "Код — 6 цифр").optional(),
  password: z.string().min(1).max(128).optional(),
};
const manageSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("regenerate_backup"), ...proofSchema }).strict(),
  z.object({ action: z.literal("rebind_start"), ...proofSchema }).strict(),
  z.object({ action: z.literal("rebind_confirm"), code: z.string().trim().regex(/^\d{6}$/, "Код — 6 цифр") }).strict(),
]);

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: NO_STORE });
}

/** Подтверждение личности текущим кодом аутентификатора или паролем аккаунта. */
async function proveIdentity(userId: string, code?: string, password?: string): Promise<NextResponse | null> {
  if (code) {
    const res = await verifyCurrentOs2faCode(userId, code);
    return res.ok ? null : fail(res.error, res.status);
  }
  if (password) {
    const db = await getDb();
    const doc = await db.collection<UserDoc>(COL.users).findOne(
      { _id: new ObjectId(userId) },
      { projection: { password_hash: 1 } },
    );
    if (doc && (await verifyPassword(password, doc.password_hash))) return null;
    await writeSecurityAudit(userId, "os_2fa_manage_password_failed");
    return fail("Неверный пароль.", 400);
  }
  return fail("Подтвердите действие кодом из приложения или паролем.", 400);
}

/**
 * POST /api/os/2fa/manage — управление 2FA из профиля:
 * - regenerate_backup: новые резервные коды (показываются один раз);
 * - rebind_start: QR для нового телефона (нужен текущий код или пароль);
 * - rebind_confirm: код из нового приложения заменяет ключ.
 */
export async function POST(req: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;

  const rl = await checkRateLimitAsync(`os:2fa:manage:${auth.user.id}`, 10, 15 * 60_000);
  if (!rl.ok) return fail("Слишком много попыток. Попробуйте через 15 минут.", 429);

  const parsed = manageSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Некорректный запрос", 400);
  const input = parsed.data;

  try {
    if (input.action === "rebind_confirm") {
      const res = await confirmOs2faRebind(auth.user.id, input.code);
      if (!res.ok) return fail(res.error, res.status);
      return NextResponse.json({ ok: true, backupCodes: res.backupCodes }, { headers: NO_STORE });
    }

    const denied = await proveIdentity(auth.user.id, input.code, input.password);
    if (denied) return denied;

    if (input.action === "regenerate_backup") {
      const codes = await regenerateOs2faBackupCodes(auth.user.id);
      if (!codes) return fail("Двухфакторная защита ещё не настроена.", 400);
      return NextResponse.json({ ok: true, backupCodes: codes }, { headers: NO_STORE });
    }

    const started = await startOs2faRebind(auth.user.id, auth.user.email);
    if (!started) return fail("Двухфакторная защита ещё не настроена.", 400);
    return NextResponse.json({ ok: true, ...started }, { headers: NO_STORE });
  } catch {
    return fail("Не удалось выполнить действие с 2FA. Попробуйте позже.", 503);
  }
}
