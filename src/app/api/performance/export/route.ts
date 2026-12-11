import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/api-auth";
import { getLocale } from "@/lib/i18n/server";
import { log } from "@/lib/logger";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { toCsv } from "@/lib/school-report-export";
import { listRecords } from "@/lib/performance/repo";
import { buildExportSheets, sheetsToCsvRows } from "@/lib/performance/export-report";
import { buildXlsx } from "@/lib/performance/xlsx";
import { getThresholds } from "@/lib/performance/settings";
import { resolveStudentRef } from "@/lib/performance/student-ref";
import { isEmergencyDisabled, logSecurityEvent } from "@/lib/security/emergency";

const querySchema = z.object({
  format: z.enum(["xlsx", "csv", "pdf"]).default("xlsx"),
  class: z.string().trim().min(1).max(64),
  subject: z.string().trim().max(120).optional(),
  student: z.string().trim().max(200).optional(),
});

function fileName(parts: (string | undefined)[], ext: string): string {
  return `${["mekty", ...parts.filter(Boolean)].join("_")}.${ext}`;
}

function disposition(name: string): string {
  const ascii = name.replace(/[^\w.-]+/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/** Выгрузка отчёта учителя: Excel, CSV или страница для печати в PDF. Только свои записи. */
export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth();
    if (auth.response) return auth.response;
    if (await isEmergencyDisabled("performanceExport")) {
      return NextResponse.json({ error: "Выгрузка отчётов временно отключена администратором." }, { status: 503 });
    }
    const url = new URL(req.url);
    const parsed = querySchema.safeParse(Object.fromEntries([...url.searchParams].filter(([, v]) => v !== "")));
    if (!parsed.success) return NextResponse.json({ error: "Укажите класс для выгрузки" }, { status: 400 });
    const q = parsed.data;

    if (q.format === "pdf") {
      const target = new URL("/analytics/report", url.origin);
      target.searchParams.set("class", q.class);
      if (q.subject) target.searchParams.set("subject", q.subject);
      if (q.student) target.searchParams.set("student", q.student);
      target.searchParams.set("print", "1");
      return NextResponse.redirect(target, 303);
    }

    const rl = await checkRateLimitAsync(`perf-export:${auth.user.id}`, 30, 60_000);
    if (!rl.ok) return NextResponse.json({ error: "Слишком много выгрузок, подождите минуту" }, { status: 429 });

    const [records, th] = await Promise.all([listRecords(auth.user.id, { className: q.class, subject: q.subject }), getThresholds(auth.user.id)]);
    const locale = await getLocale();
    // ?student= — непрозрачный id; старый формат (ключ-ФИО) ещё принимаем.
    const studentKey = q.student ? (resolveStudentRef(auth.user.id, records, q.student)?.studentKey ?? q.student) : undefined;
    const sheets = buildExportSheets(records, { className: q.class, subject: q.subject, studentKey }, locale, th);
    if (!sheets) return NextResponse.json({ error: locale === "kk" ? "Жүктеуге деректер жоқ" : "Нет данных для выгрузки" }, { status: 404 });

    const name = fileName([q.class, q.subject, q.student], q.format);
    const headers = { "Content-Disposition": disposition(name), "Cache-Control": "private, no-store" };
    void logSecurityEvent({
      eventType: "performance_export",
      severity: "info",
      actorId: auth.user.id,
      targetUserId: auth.user.id,
      endpoint: "/api/performance/export",
      meta: { format: q.format, recordCount: records.length, singleStudent: Boolean(q.student) },
    });
    if (q.format === "csv") {
      return new NextResponse(toCsv(sheetsToCsvRows(sheets)), { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" } });
    }
    const bytes = await buildXlsx(sheets);
    return new NextResponse(Buffer.from(bytes), {
      headers: { ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
    });
  } catch (error) {
    log.error("[performance/export] GET", { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ error: "Не удалось сформировать отчёт" }, { status: 500 });
  }
}
