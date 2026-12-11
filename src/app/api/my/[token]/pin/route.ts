import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { checkRateLimitAsync, clientIpFromHeaders } from "@/lib/rate-limit";
import {
  hashStudentToken,
  isWellFormedStudentToken,
  PIN_COOKIE_MAX_AGE_SECONDS,
  PIN_COOKIE_NAME,
  signPinPass,
  verifyLinkPinByToken,
} from "@/lib/performance/student-links";
import { isEmergencyDisabled, logSecurityEvent } from "@/lib/security/emergency";

export const runtime = "nodejs";

const bodySchema = z.object({
  pin: z.string().trim().regex(/^\d{4,6}$/, "Введите PIN-код из 4–6 цифр"),
});

/** Проверка PIN-кода личной ссылки ученика (/my/[token]). */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isWellFormedStudentToken(token)) {
    return NextResponse.json({ error: "Ссылка недействительна" }, { status: 404 });
  }
  if (await isEmergencyDisabled("studentLinks")) {
    return NextResponse.json({ error: "Доступ по ссылкам учеников временно приостановлен." }, { status: 503 });
  }

  const ip = clientIpFromHeaders(await headers());
  // Два лимита: по IP и по самой ссылке — смена IP не даёт перебрать PIN из 4 цифр.
  const [rl, rlToken] = await Promise.all([
    checkRateLimitAsync(`perf-my-pin:${ip}`, 10, 15 * 60_000),
    checkRateLimitAsync(`perf-my-pin-token:${hashStudentToken(token).slice(0, 32)}`, 10, 15 * 60_000),
  ]);
  if (!rl.ok || !rlToken.ok) {
    return NextResponse.json({ error: "Слишком много попыток ввода PIN. Попробуйте позже." }, { status: 429 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Неверный формат PIN" }, { status: 400 });
  }

  const check = await verifyLinkPinByToken(token, parsed.data.pin);
  if (!check.ok) {
    void logSecurityEvent({
      eventType: "student_link_pin_failed",
      severity: "warn",
      endpoint: "/api/my/[token]/pin",
      meta: { tokenPrefix: token.slice(0, 6) },
    });
    return NextResponse.json({ error: "Неверный PIN-код или срок ссылки истёк" }, { status: 403 });
  }

  const res = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  res.cookies.set(PIN_COOKIE_NAME, signPinPass(check.tokenHash), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: `/my/${token}`,
    maxAge: PIN_COOKIE_MAX_AGE_SECONDS,
  });
  return res;
}
