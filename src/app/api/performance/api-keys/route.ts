import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/api-auth";
import { log } from "@/lib/logger";
import { createApiKey, listApiKeys, MAX_KEYS_PER_OWNER, revokeAllApiKeys, revokeApiKey } from "@/lib/performance/api-keys";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { logSecurityEvent } from "@/lib/security/emergency";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };

async function authorize() {
  const auth = await requireApiAuth();
  if (auth.response) return auth;
  const rl = await checkRateLimitAsync(`perf-keys:${auth.user.id}`, 30, 60_000);
  if (!rl.ok) return { response: NextResponse.json({ error: "Слишком много запросов" }, { status: 429 }) };
  return auth;
}

function failed(op: string, error: unknown) {
  log.error(`[performance/api-keys] ${op}`, { error: error instanceof Error ? error.message : String(error) });
  return NextResponse.json({ error: "Не удалось выполнить операцию с ключом" }, { status: 500 });
}

export async function GET() {
  const auth = await authorize();
  if (auth.response) return auth.response;
  try {
    return NextResponse.json({ keys: await listApiKeys(auth.user!.id) }, { headers: NO_STORE });
  } catch (error) {
    return failed("GET", error);
  }
}

const createSchema = z.object({ label: z.string().trim().max(80).optional().default("") });

/** Новый ключ: полное значение возвращается только в этом ответе. */
export async function POST(req: Request) {
  const auth = await authorize();
  if (auth.response) return auth.response;
  const parsed = createSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Неверное название ключа" }, { status: 400 });
  try {
    const created = await createApiKey(auth.user!.id, parsed.data.label);
    if (!created) return NextResponse.json({ error: `Не больше ${MAX_KEYS_PER_OWNER} ключей` }, { status: 409 });
    void logSecurityEvent({
      eventType: "api_key_created",
      severity: "info",
      actorId: auth.user!.id,
      targetUserId: auth.user!.id,
      endpoint: "/api/performance/api-keys",
      meta: { prefix: created.info.prefix },
    });
    return NextResponse.json(created, { headers: NO_STORE });
  } catch (error) {
    return failed("POST", error);
  }
}

const revokeSchema = z.union([z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i) }), z.object({ all: z.literal(true) })]);

export async function DELETE(req: Request) {
  const auth = await authorize();
  if (auth.response) return auth.response;
  const parsed = revokeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Неверный ключ" }, { status: 400 });
  try {
    if ("all" in parsed.data) {
      const revoked = await revokeAllApiKeys(auth.user!.id);
      void logSecurityEvent({
        eventType: "api_key_revoked",
        severity: "warn",
        actorId: auth.user!.id,
        targetUserId: auth.user!.id,
        endpoint: "/api/performance/api-keys",
        meta: { all: true, count: revoked },
      });
      return NextResponse.json({ ok: true, revoked });
    }
    const ok = await revokeApiKey(auth.user!.id, parsed.data.id);
    if (ok) {
      void logSecurityEvent({
        eventType: "api_key_revoked",
        severity: "info",
        actorId: auth.user!.id,
        targetUserId: auth.user!.id,
        endpoint: "/api/performance/api-keys",
        meta: { keyId: parsed.data.id },
      });
    }
    return ok ? NextResponse.json({ ok }) : NextResponse.json({ error: "Ключ не найден" }, { status: 404 });
  } catch (error) {
    return failed("DELETE", error);
  }
}
