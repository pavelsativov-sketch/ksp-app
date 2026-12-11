import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/api-auth";
import { checkRateLimitAsync, clientIp } from "@/lib/rate-limit";
import { verifyAndUnlockOs2fa } from "@/lib/security/os-totp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const verifySchema = z.object({
  code: z.string().trim().min(6, "Введите код подтверждения").max(24, "Слишком длинный код"),
  useBackupCode: z.boolean().optional().default(false),
});

/**
 * POST /api/os/2fa/verify — подтверждение 6-значного TOTP-кода или резервного кода.
 * При первичном входе активирует 2FA и один раз возвращает 8 резервных кодов.
 * При успехе выставляет httpOnly SameSite=Lax cookie `mekty_os_2fa` (см. session-token.ts).
 */
export async function POST(req: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;

  const ip = clientIp(req);
  const [byUser, byIp] = await Promise.all([
    checkRateLimitAsync(`os:2fa:verify:user:${auth.user.id}`, 10, 15 * 60_000),
    checkRateLimitAsync(`os:2fa:verify:ip:${ip}`, 30, 15 * 60_000),
  ]);
  if (!byUser.ok || !byIp.ok) {
    return NextResponse.json(
      { error: "Слишком много попыток ввода кода. Попробуйте через 15 минут." },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Некорректный код" },
      { status: 400 },
    );
  }

  try {
    const result = await verifyAndUnlockOs2fa(
      auth.user.id,
      parsed.data.code,
      parsed.data.useBackupCode,
    );
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, lockedUntil: result.lockedUntil },
        { status: result.status, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      {
        ok: true,
        newlyEnrolled: result.newlyEnrolled,
        backupCodes: result.backupCodes,
        backupCodesRemaining: result.backupCodesRemaining,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Не удалось проверить код 2FA." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
