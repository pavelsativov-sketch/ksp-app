import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { log } from "@/lib/logger";
import { syncJournalForOwner } from "@/lib/performance/from-journal";
import { checkRateLimitAsync } from "@/lib/rate-limit";

export const runtime = "nodejs";

/** «Подтянуть из журнала Mekty»: пересобрать аналитику из личного журнала и школьных оценок учителя. */
export async function POST() {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  const rl = await checkRateLimitAsync(`perf-sync-journal:${auth.user.id}`, 10, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "Слишком много запросов, попробуйте через минуту" }, { status: 429 });
  try {
    return NextResponse.json(await syncJournalForOwner(auth.user.id));
  } catch (error) {
    log.error("[performance/sync-journal] POST", { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ error: "Не удалось подтянуть оценки из журнала" }, { status: 500 });
  }
}
