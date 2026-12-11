import { NextResponse, type NextRequest } from "next/server";
import {
  OS_2FA_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  authCookieOptions,
  inspectOs2faForSession,
  inspectSessionToken,
  renewSessionToken,
  type VerifiedTokenInfo,
} from "@/lib/session-token";
import { isValidHostHeader, maxPayloadBytesForPath } from "@/lib/security/anti-phishing";

const PROTECTED_PREFIXES = [
  "/admin",
  "/dashboard",
  "/favorites",
  "/assignments",
  "/quiz/host",
  "/plans/new",
  "/gradebook",
  "/longterm",
  "/import",
  "/kits",
  "/templates",
  "/textbooks",
  "/notifications",
  "/profile",
  "/school",
  "/ai",
  "/analytics",
  "/welcome",
] as const;

const AUTH_PAGES = new Set(["/login", "/register", "/forgot-password", "/reset-password", "/auth/2fa"]);

// Защищённые API, требующие обязательного подтверждения по QR-аутентификатору (2FA)
const OS_API_PREFIXES = [
  "/api/workspace",
  "/api/agents",
  "/api/school",
  "/api/performance",
  "/api/ai",
  "/api/admin",
] as const;
const OS_API_EXEMPT_EXACT = new Set([
  // Внутренний вызов продолжения задачи агента (защищён HMAC verifyContinuation)
  "/api/agents/task/continue",
]);
const OS_API_EXEMPT_PREFIXES = ["/api/os/2fa"] as const;

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Скользящее продление: активный пользователь получает свежий JWT, когда осталось
 * меньше половины окна. Не продлеваем: /api/auth/* (опрос статуса — не активность,
 * POST там — выход) и не-GET запросы страниц (server actions входа/выхода/смены
 * пароля сами пишут cookie, и наш Set-Cookie не должен с ними спорить).
 */
async function renewSessionCookie(request: NextRequest, response: NextResponse, session: VerifiedTokenInfo | null) {
  if (!session) return;
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api/auth/")) return;
  const isApi = pathname.startsWith("/api/");
  if (!isApi && request.method !== "GET") return;
  const renewed = await renewSessionToken(session);
  if (renewed) response.cookies.set(SESSION_COOKIE_NAME, renewed, authCookieOptions(SESSION_MAX_AGE_SECONDS));
}

function allowedOrigins(request: NextRequest): Set<string> {
  const allowed = new Set<string>([request.nextUrl.origin]);
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) {
    try {
      allowed.add(new URL(appUrl).origin);
    } catch {
      /* ignore malformed APP_URL */
    }
  }
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (forwardedHost && isValidHostHeader(forwardedHost)) {
    allowed.add(`${forwardedProto}://${forwardedHost}`);
  }
  const host = request.headers.get("host")?.trim();
  if (host && isValidHostHeader(host)) {
    allowed.add(`${request.nextUrl.protocol}//${host}`);
  }
  return allowed;
}

/**
 * Defense-in-depth CSRF защита для всех изменяющих API-запросов:
 * если браузер передал Origin, Sec-Fetch-Site: cross-site или Referer с внешнего домена,
 * запрос немедленно отклоняется.
 */
function isCrossSiteMutation(request: NextRequest): boolean {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) return false;
  const origins = allowedOrigins(request);

  const origin = request.headers.get("origin");
  if (origin) {
    return !origins.has(origin);
  }
  const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite === "cross-site") return true;

  // Fallback для старых клиентов/прокси без Origin и Sec-Fetch-Site
  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (!origins.has(refOrigin)) return true;
    } catch {
      return true;
    }
  }
  return false;
}

function requiresOs2faApi(pathname: string): boolean {
  if (OS_API_EXEMPT_EXACT.has(pathname)) return false;
  if (OS_API_EXEMPT_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) return false;
  return OS_API_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const requestId = request.headers.get("x-request-id") || crypto.randomUUID();
  const isApi = pathname === "/api" || pathname.startsWith("/api/");

  // Защита от Host Header Injection (подмена домена в письмах и фишинговых ссылках)
  const rawHost = request.headers.get("host");
  const rawForwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ?? null;
  if (!isValidHostHeader(rawHost) || !isValidHostHeader(rawForwardedHost)) {
    const invalidHostRes = NextResponse.json(
      { error: "Некорректный заголовок Host" },
      { status: 400 },
    );
    invalidHostRes.headers.set("x-request-id", requestId);
    invalidHostRes.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    return invalidHostRes;
  }

  if (isApi) {
    if (isCrossSiteMutation(request)) {
      const blocked = NextResponse.json(
        { error: "Запрос с внешнего источника отклонён" },
        { status: 403 },
      );
      blocked.headers.set("x-request-id", requestId);
      blocked.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
      return blocked;
    }

    // Ограничение размера тела запроса (защита от OOM/DoS гигантским JSON)
    if (MUTATING_METHODS.has(request.method.toUpperCase())) {
      const rawLength = request.headers.get("content-length");
      if (rawLength) {
        const bytes = Number(rawLength);
        const limit = maxPayloadBytesForPath(pathname);
        if (Number.isFinite(bytes) && bytes > limit) {
          const tooLarge = NextResponse.json(
            { error: "Размер запроса превышает допустимый лимит" },
            { status: 413 },
          );
          tooLarge.headers.set("x-request-id", requestId);
          tooLarge.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
          return tooLarge;
        }
      }
    }

    const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const session = sessionToken ? await inspectSessionToken(sessionToken) : null;

    // Граничная проверка 2FA для всех пользовательских API системы ОС и агентов
    if (process.env.MONGODB_URI && requiresOs2faApi(pathname)) {
      if (!session) {
        const unauth = NextResponse.json({ error: "Требуется вход" }, { status: 401 });
        unauth.headers.set("x-request-id", requestId);
        unauth.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
        return unauth;
      }
      const verified2fa = await inspectOs2faForSession(request.cookies.get(OS_2FA_COOKIE_NAME)?.value, session);
      if (!verified2fa) {
        const locked = NextResponse.json(
          { error: "Требуется 2FA-подтверждение доступа к ОС", code: "OS_2FA_REQUIRED" },
          { status: 403 },
        );
        locked.headers.set("x-request-id", requestId);
        locked.headers.set("Cache-Control", "no-store");
        locked.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
        return locked;
      }
    }

    const response = NextResponse.next();
    response.headers.set("x-request-id", requestId);
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    await renewSessionCookie(request, response, session);
    return response;
  }

  // В окружениях с настроенной БД защищённые кабинеты требуют валидный подписанный JWT-токен сессии
  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  let session: VerifiedTokenInfo | null = null;
  if (isProtected && process.env.MONGODB_URI) {
    session = await inspectSessionToken(request.cookies.get(SESSION_COOKIE_NAME)?.value);
    if (!session) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", `${pathname}${search}`);
      const redirectRes = NextResponse.redirect(loginUrl);
      redirectRes.headers.set("x-request-id", requestId);
      return redirectRes;
    }
    // Обязательное подтверждение по QR-аутентификатору (2FA) для защиты личных данных
    const verified2fa = await inspectOs2faForSession(request.cookies.get(OS_2FA_COOKIE_NAME)?.value, session);
    if (!verified2fa) {
      const twoFaUrl = new URL("/auth/2fa", request.url);
      twoFaUrl.searchParams.set("next", `${pathname}${search}`);
      const redirectRes = NextResponse.redirect(twoFaUrl);
      redirectRes.headers.set("x-request-id", requestId);
      redirectRes.headers.set("Cache-Control", "no-store");
      return redirectRes;
    }
  }

  const response = NextResponse.next();
  response.headers.set("x-request-id", requestId);
  await renewSessionCookie(request, response, session);

  // Страницы аутентификации никогда нельзя встраивать во фрейм (защита от фишинга / clickjacking)
  if (AUTH_PAGES.has(pathname)) {
    response.headers.set("X-Frame-Options", "DENY");
    response.headers.set("Cache-Control", "private, no-store");
    if (pathname === "/forgot-password" || pathname === "/reset-password") {
      response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    }
  }

  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/school" ||
    pathname.startsWith("/school/")
  ) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

export const config = {
  matcher: [
    "/api/:path*",
    "/login",
    "/register",
    "/forgot-password",
    "/reset-password",
    "/auth/2fa",
    "/admin/:path*",
    "/dashboard/:path*",
    "/favorites/:path*",
    "/assignments/:path*",
    "/quiz/host/:path*",
    "/plans/new",
    "/gradebook/:path*",
    "/longterm/:path*",
    "/import/:path*",
    "/kits/:path*",
    "/templates/:path*",
    "/textbooks/:path*",
    "/notifications/:path*",
    "/profile/:path*",
    "/school/:path*",
    "/ai/:path*",
    "/analytics",
    "/analytics/:path*",
    "/welcome",
  ],
};
