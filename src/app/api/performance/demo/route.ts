import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { log } from "@/lib/logger";
import { buildDemoRecords } from "@/lib/performance/demo";
import { ingestRecords, schoolIdFor } from "@/lib/performance/ingest";
import { deleteRecords } from "@/lib/performance/repo";
import { checkRateLimitAsync } from "@/lib/rate-limit";

export const runtime = "nodejs";

async function authorize() {
  const auth = await requireApiAuth();
  if (auth.response) return auth;
  const rl = await checkRateLimitAsync(`perf-demo:${auth.user.id}`, 10, 60_000);
  if (!rl.ok) return { response: NextResponse.json({ error: "Слишком много запросов" }, { status: 429 }) };
  return auth;
}

/** Загрузить демо-журнал 7А/7Б (синтетические данные) в аналитику текущего учителя. */
export async function POST() {
  const auth = await authorize();
  if (auth.response) return auth.response;
  try {
    const userId = auth.user!.id;
    // Пересобираем с нуля: демо «текущей недели» не копит устаревшие даты.
    await deleteRecords(userId, { source: "demo" });
    const records = buildDemoRecords(userId, await schoolIdFor(userId));
    const saved = await ingestRecords(userId, records);
    return NextResponse.json({ total: records.length, ...saved });
  } catch (error) {
    log.error("[performance/demo] POST", { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ error: "Не удалось загрузить демо-данные" }, { status: 500 });
  }
}

/** Удалить демо-данные (другие источники не трогаются). */
export async function DELETE() {
  const auth = await authorize();
  if (auth.response) return auth.response;
  try {
    const deleted = await deleteRecords(auth.user!.id, { source: "demo" });
    return NextResponse.json({ deleted });
  } catch (error) {
    log.error("[performance/demo] DELETE", { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ error: "Не удалось удалить демо-данные" }, { status: 500 });
  }
}
