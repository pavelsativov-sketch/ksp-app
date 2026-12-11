import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { invalidateUserSessionCache } from "@/lib/auth";
import {
  inspectOs2faForSession,
  inspectSessionToken,
  OS_2FA_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  SESSION_WARN_BEFORE_SECONDS,
} from "@/lib/session-token";

export const runtime = "nodejs";

export interface SessionStatusPayload {
  authenticated: boolean;
  expired: boolean;
  twoFaRequired: boolean;
  shouldWarn: boolean;
  remainingSec: number;
  expiresAt: string | null;
  maxAgeSec: number;
  warnBeforeSec: number;
}

export async function GET(request: NextRequest) {
  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const twoFaToken = request.cookies.get(OS_2FA_COOKIE_NAME)?.value;

  const session = await inspectSessionToken(sessionToken);
  if (!session) {
    const body: SessionStatusPayload = {
      authenticated: false,
      expired: Boolean(sessionToken),
      twoFaRequired: false,
      shouldWarn: false,
      remainingSec: 0,
      expiresAt: null,
      maxAgeSec: SESSION_MAX_AGE_SECONDS,
      warnBeforeSec: SESSION_WARN_BEFORE_SECONDS,
    };
    return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
  }

  const twoFa = await inspectOs2faForSession(twoFaToken, session);
  const effectiveRemainingSec = twoFa
    ? Math.min(session.remainingSec, twoFa.remainingSec)
    : session.remainingSec;
  const effectiveExpiresAtMs = twoFa
    ? Math.min(session.expiresAtMs, twoFa.expiresAtMs)
    : session.expiresAtMs;

  const body: SessionStatusPayload = {
    authenticated: true,
    expired: effectiveRemainingSec <= 0,
    twoFaRequired: !twoFa,
    shouldWarn: effectiveRemainingSec > 0 && effectiveRemainingSec <= SESSION_WARN_BEFORE_SECONDS,
    remainingSec: Math.max(0, effectiveRemainingSec),
    expiresAt: new Date(effectiveExpiresAtMs).toISOString(),
    maxAgeSec: SESSION_MAX_AGE_SECONDS,
    warnBeforeSec: SESSION_WARN_BEFORE_SECONDS,
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}

/** Сбрасывает сессию и 2FA-куку для принудительного повторного входа с QR-аутентификацией. */
export async function POST(request: NextRequest) {
  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await inspectSessionToken(sessionToken);
  if (session?.subject) {
    invalidateUserSessionCache(session.subject);
  }
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
  store.delete(OS_2FA_COOKIE_NAME);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
