import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/api-auth";
import { log } from "@/lib/logger";
import { deleteImport, listImports } from "@/lib/performance/imports";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { logSecurityEvent } from "@/lib/security/emergency";

export const runtime = "nodejs";

/** Журнал загрузок учителя (без ФИО учеников: только файл, счётчики, согласие). */
export async function GET() {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  try {
    return NextResponse.json({ imports: await listImports(auth.user.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    log.error("[performance/imports] GET", { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ error: "Не удалось получить журнал загрузок" }, { status: 500 });
  }
}

const deleteSchema = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i) });

/** «Удалить этот импорт»: запись журнала и все оценки, записанные этой загрузкой. */
export async function DELETE(req: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  const rl = await checkRateLimitAsync(`perf-imports-del:${auth.user.id}`, 20, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "Слишком много запросов" }, { status: 429 });
  const parsed = deleteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Неверный id загрузки" }, { status: 400 });
  try {
    const res = await deleteImport(auth.user.id, parsed.data.id);
    if (!res.found) return NextResponse.json({ error: "Загрузка не найдена" }, { status: 404 });
    void logSecurityEvent({
      eventType: "performance_import",
      severity: "info",
      actorId: auth.user.id,
      targetUserId: auth.user.id,
      endpoint: "/api/performance/imports",
      meta: { action: "delete", importId: parsed.data.id, recordCount: res.deletedRecords },
    });
    return NextResponse.json({ ok: true, deleted: res.deletedRecords });
  } catch (error) {
    log.error("[performance/imports] DELETE", { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ error: "Не удалось удалить загрузку" }, { status: 500 });
  }
}
