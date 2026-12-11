import { NextResponse } from "next/server";
import { z } from "zod";
import { log } from "@/lib/logger";
import { resolveApiKey } from "@/lib/performance/api-keys";
import { parseTemplateObjects } from "@/lib/performance/import";
import { ingestRecords, publicRecord, schoolIdFor } from "@/lib/performance/ingest";
import { listRecords } from "@/lib/performance/repo";
import { logImport, newImportId } from "@/lib/performance/imports";
import { checkRateLimitAsync, clientIp } from "@/lib/rate-limit";
import { isEmergencyDisabled, logSecurityEvent } from "@/lib/security/emergency";

export const runtime = "nodejs";

/** Одна загрузка через API; файл больше — частями. Тело ограничено и прокси (2 МБ). */
const MAX_API_RECORDS = 5000;
const MAX_READ = 5000;

const cell = z.union([z.string().max(500), z.number()]).optional();
const recordSchema = z.object({
  className: z.string().max(40).optional(),
  studentName: z.string().min(1).max(160),
  subject: z.string().max(120).optional(),
  topic: z.string().max(240).optional(),
  section: z.string().max(240).optional(),
  kind: z.string().max(40).optional(),
  date: z.string().max(20),
  score: cell,
  maxScore: cell,
  attendance: z.string().max(20).optional(),
});
const postSchema = z.object({
  className: z.string().max(40).optional(),
  subject: z.string().max(120).optional(),
  records: z.array(recordSchema).min(1).max(MAX_API_RECORDS),
});
const getSchema = z.object({
  className: z.string().max(40).optional(),
  subject: z.string().max(120).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

async function authorize(req: Request): Promise<{ ownerId: string } | NextResponse> {
  // Сначала лимит по IP: перебор ключей не должен быть бесплатным.
  const ipRl = await checkRateLimitAsync(`perf-api-ip:${clientIp(req)}`, 120, 60_000);
  if (!ipRl.ok) return fail("Слишком много запросов", 429);
  const key = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!key) return fail("Нужен заголовок Authorization: Bearer <ключ>", 401);
  const owner = await resolveApiKey(key);
  if (!owner) {
    void logSecurityEvent({
      eventType: "api_key_invalid",
      severity: "warn",
      endpoint: "/api/v1/performance/results",
      meta: { prefix: key.slice(0, 12) },
    });
    return fail("Ключ не найден или отозван", 401);
  }
  const rl = await checkRateLimitAsync(`perf-api:${owner.keyId}`, 60, 60_000);
  if (!rl.ok) return fail("Превышен лимит: 60 запросов в минуту на ключ", 429);
  return { ownerId: owner.ownerId };
}

/** Внешний электронный журнал присылает оценки учителя (source "api"). */
export async function POST(req: Request) {
  try {
    if (await isEmergencyDisabled("performanceImport")) {
      return fail("Приём оценок по API временно отключён администратором.", 503);
    }
    const auth = await authorize(req);
    if (auth instanceof NextResponse) return auth;
    const parsed = postSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Неверный формат тела", issues: parsed.error.issues.slice(0, 10) }, { status: 400 });
    }
    const { records, errors } = parseTemplateObjects(parsed.data.records, {
      ownerId: auth.ownerId,
      schoolId: await schoolIdFor(auth.ownerId),
      source: "api",
      className: parsed.data.className,
      subject: parsed.data.subject,
    });
    const importId = newImportId();
    const saved = records.length ? await ingestRecords(auth.ownerId, records, importId) : { saved: 0, updated: 0 };
    if (records.length) {
      // У API нет галочки согласия: в журнале загрузок consent = null.
      await logImport(auth.ownerId, {
        id: importId,
        source: "api",
        rows: parsed.data.records.length,
        records: records.length,
        errors: errors.length,
        consent: false,
      });
      void logSecurityEvent({
        eventType: "performance_import",
        severity: "info",
        actorId: auth.ownerId,
        targetUserId: auth.ownerId,
        endpoint: "/api/v1/performance/results",
        meta: { source: "api", recordCount: records.length },
      });
    }
    return NextResponse.json({ accepted: records.length, ...saved, errors }, { status: records.length ? 200 : 422 });
  } catch (error) {
    log.error("[v1/performance/results] POST", { error: error instanceof Error ? error.message : String(error) });
    return fail("Не удалось сохранить результаты", 500);
  }
}

/** Записи учителя-владельца ключа (по классу/предмету/периоду). */
export async function GET(req: Request) {
  try {
    if (await isEmergencyDisabled("performanceExport")) {
      return fail("Чтение результатов по API временно отключено администратором.", 503);
    }
    const auth = await authorize(req);
    if (auth instanceof NextResponse) return auth;
    const q = getSchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!q.success) return fail("Неверные параметры запроса", 400);
    const all = await listRecords(auth.ownerId, q.data);
    return NextResponse.json(
      { total: all.length, truncated: all.length > MAX_READ, records: all.slice(-MAX_READ).map(publicRecord) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    log.error("[v1/performance/results] GET", { error: error instanceof Error ? error.message : String(error) });
    return fail("Не удалось получить результаты", 500);
  }
}
