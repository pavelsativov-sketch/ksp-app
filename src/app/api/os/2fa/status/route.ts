import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { getOrInitOs2faStatus } from "@/lib/security/os-totp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/os/2fa/status — статус 2FA для доступа к рабочей области ОС.
 * При первом входе (configured === false) генерирует индивидуальный QR-код
 * и секретный ключ для привязки в приложении-аутентификаторе.
 */
export async function GET() {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;

  const rl = await checkRateLimitAsync(`os:2fa:status:${auth.user.id}`, 30, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Слишком много запросов. Повторите через минуту." },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const status = await getOrInitOs2faStatus(auth.user.id, auth.user.email);
    return NextResponse.json(status, {
      headers: {
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex, nofollow, noarchive",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Не удалось получить статус 2FA." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
