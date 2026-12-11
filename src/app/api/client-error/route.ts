import { NextResponse } from "next/server";
import { z } from "zod";
import { log } from "@/lib/logger";
import { checkRateLimitAsync, clientIp } from "@/lib/rate-limit";
import { scrubClientError, scrubPath } from "@/lib/client-error";

export const runtime = "nodejs";

const schema = z.object({
  message: z.string().max(2000),
  digest: z.string().max(100).optional(),
  path: z.string().max(500).optional(),
});

/**
 * POST /api/client-error — сбой, пойманный global-error.tsx (sendBeacon).
 * Лимит по IP, без cookie/пользователя: в Sentry уходит только текст, digest и путь.
 */
export async function POST(request: Request) {
  const rl = await checkRateLimitAsync(`client-error:${clientIp(request)}`, 10, 60_000);
  if (!rl.ok) return new NextResponse(null, { status: 429 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new NextResponse(null, { status: 400 });

  log.error("client error", {
    source: "global-error",
    message: scrubClientError(parsed.data.message),
    ...(parsed.data.digest ? { digest: parsed.data.digest } : {}),
    ...(parsed.data.path ? { path: scrubPath(parsed.data.path) } : {}),
  });
  return new NextResponse(null, { status: 204 });
}
