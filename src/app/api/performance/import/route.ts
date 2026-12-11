import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/api-auth";
import { log } from "@/lib/logger";
import { extractRowsFromOfficeFile } from "@/lib/office-table-import";
import { parsePerformanceRows } from "@/lib/performance/import";
import { ingestRecords, publicRecord, schoolIdFor } from "@/lib/performance/ingest";
import { MAX_IMPORT_ROWS } from "@/lib/performance/repo";
import { logImport, newImportId } from "@/lib/performance/imports";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { isEmergencyDisabled, logSecurityEvent } from "@/lib/security/emergency";

export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024;
const PREVIEW_ROWS = 20;

const optionsSchema = z.object({
  className: z.string().trim().max(40).optional().default(""),
  subject: z.string().trim().max(120).optional().default(""),
  topic: z.string().trim().max(240).optional().default(""),
  dryRun: z.union([z.boolean(), z.enum(["true", "false", "1", "0"])]).optional().transform((v) => v === true || v === "true" || v === "1"),
  /** Галочка «Я имею право загружать эти данные…» — обязательна для записи (не для предпросмотра). */
  consent: z.union([z.boolean(), z.enum(["true", "false", "1", "0"])]).optional().transform((v) => v === true || v === "true" || v === "1"),
});

const jsonSchema = optionsSchema.extend({
  rows: z.array(z.array(z.union([z.string().max(500), z.number(), z.null()]))).min(1).max(MAX_IMPORT_ROWS + 100),
});

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function readInput(
  req: Request,
): Promise<{ rows: string[][]; opts: z.infer<typeof optionsSchema>; fileName: string | null } | NextResponse> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const parsed = jsonSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("Неверный формат: ожидается { rows: string[][] }");
    const { rows, ...opts } = parsed.data;
    return { rows: rows.map((r) => r.map((c) => (c === null ? "" : String(c)))), opts, fileName: null };
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("Ожидается multipart/form-data с файлом");
  }
  const file = form.get("file");
  if (!(file instanceof File)) return fail("Файл не получен");
  if (file.size === 0) return fail("Файл пуст");
  if (file.size > MAX_BYTES) return fail("Файл больше 5 МБ");
  if (!/\.(xlsx|csv|tsv|txt)$/i.test(file.name)) return fail("Поддерживаются .xlsx, .csv и .tsv");
  const opts = optionsSchema.safeParse({
    className: form.get("className") ?? undefined,
    subject: form.get("subject") ?? undefined,
    topic: form.get("topic") ?? undefined,
    dryRun: form.get("dryRun") ?? undefined,
    consent: form.get("consent") ?? undefined,
  });
  if (!opts.success) return fail("Неверные параметры формы");
  try {
    return { rows: await extractRowsFromOfficeFile(file, file.name), opts: opts.data, fileName: file.name };
  } catch {
    return fail("Не удалось прочитать файл. Сохраните его как .xlsx или .csv (UTF-8)", 422);
  }
}

/** Загрузка оценок из Excel/CSV или строк JSON. dryRun — только предпросмотр без записи. */
export async function POST(req: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  if (await isEmergencyDisabled("performanceImport")) {
    return fail("Импорт оценок временно отключён администратором.", 503);
  }
  const rl = await checkRateLimitAsync(`perf-import:${auth.user.id}`, 30, 60_000);
  if (!rl.ok) return fail("Слишком много загрузок, попробуйте через минуту", 429);
  try {
    const input = await readInput(req);
    if (input instanceof NextResponse) return input;
    const { rows, opts, fileName } = input;
    if (rows.length > MAX_IMPORT_ROWS + 100) return fail(`В файле больше ${MAX_IMPORT_ROWS} строк`, 413);
    const schoolId = await schoolIdFor(auth.user.id);
    const parsed = parsePerformanceRows(rows, {
      ownerId: auth.user.id,
      schoolId,
      source: "excel",
      className: opts.className,
      subject: opts.subject,
      topic: opts.topic,
    });
    if (parsed.records.length > MAX_IMPORT_ROWS) return fail(`За одну загрузку — не больше ${MAX_IMPORT_ROWS} оценок`, 413);
    const summary = {
      layout: parsed.layout,
      total: parsed.records.length,
      errors: parsed.errors,
      classes: [...new Set(parsed.records.map((r) => `${r.className} · ${r.subject}`))],
      students: new Set(parsed.records.map((r) => `${r.className}\u0001${r.studentKey}`)).size,
    };
    if (opts.dryRun) {
      return NextResponse.json({ ...summary, preview: parsed.records.slice(0, PREVIEW_ROWS).map(publicRecord) });
    }
    if (!parsed.records.length) return NextResponse.json({ ...summary, error: "Нет строк для загрузки" }, { status: 422 });
    if (!opts.consent) {
      return fail("Подтвердите: «Я имею право загружать эти данные учеников и использую их только для обучения»", 400);
    }
    const importId = newImportId();
    const saved = await ingestRecords(auth.user.id, parsed.records, importId);
    await logImport(auth.user.id, {
      id: importId,
      source: "excel",
      fileName,
      rows: rows.length,
      records: parsed.records.length,
      errors: parsed.errors.length,
      consent: true,
    });
    void logSecurityEvent({
      eventType: "performance_import",
      severity: "info",
      actorId: auth.user.id,
      targetUserId: auth.user.id,
      endpoint: "/api/performance/import",
      meta: { source: "excel", recordCount: parsed.records.length, studentsCount: summary.students },
    });
    return NextResponse.json({ ...summary, ...saved, importId });
  } catch (error) {
    log.error("[performance/import] POST", { error: error instanceof Error ? error.message : String(error) });
    return fail("Не удалось загрузить оценки", 500);
  }
}
