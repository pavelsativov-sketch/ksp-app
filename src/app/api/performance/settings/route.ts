import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { log } from "@/lib/logger";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { getPerformanceSettings, performanceSettingsSchema, savePerformanceSettings } from "@/lib/performance/settings";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };

async function authorize() {
  const auth = await requireApiAuth();
  if (auth.response) return auth;
  const rl = await checkRateLimitAsync(`perf-settings:${auth.user.id}`, 30, 60_000);
  if (!rl.ok) return { response: NextResponse.json({ error: "Слишком много запросов" }, { status: 429 }) };
  return auth;
}

export async function GET() {
  const auth = await authorize();
  if (auth.response) return auth.response;
  return NextResponse.json({ settings: await getPerformanceSettings(auth.user!.id) }, { headers: NO_STORE });
}

/** Пороги меняют только подсветку и группировку в аналитике, не оценки. */
export async function PUT(req: Request) {
  const auth = await authorize();
  if (auth.response) return auth.response;
  const parsed = performanceSettingsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Пробел 30–60%, «внимание» — от пробела + 5 до 85%" }, { status: 400 });
  }
  try {
    await savePerformanceSettings(auth.user!.id, parsed.data);
    return NextResponse.json({ settings: parsed.data }, { headers: NO_STORE });
  } catch (error) {
    log.error("[performance/settings] PUT", { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ error: "Не удалось сохранить настройки" }, { status: 500 });
  }
}
