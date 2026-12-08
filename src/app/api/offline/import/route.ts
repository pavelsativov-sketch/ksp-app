import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/api-auth";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { schoolIdFor } from "@/lib/performance/ingest";
import { parseOfflineResultInputs } from "@/lib/export/offline-results";
import { persistOfflineImport } from "@/lib/export/offline-results-server";
import { isEmergencyDisabled, logSecurityEvent } from "@/lib/security/emergency";
import { log } from "@/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILES = 60;
const MAX_TOTAL_BYTES = 8 * 1024 * 1024;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

const optsSchema = z.object({
  className: z.string().trim().max(40).optional().default(""),
  subject: z.string().trim().max(120).optional().default(""),
  assignmentId: z.string().trim().max(64).optional().default(""),
  dryRun: z
    .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
    .optional()
    .transform((v) => v === true || v === "true" || v === "1"),
});

/**
 * POST /api/offline/import
 * Imports one or more student offline HTML result files (.json) or pasted JSON code.
 * dryRun=true returns a preview of students, 1–10 grades, and detected knowledge gaps.
 * dryRun=false saves grades to Electronic Journal, gaps/records to Performance Analytics,
 * and linked attempts to Assignments.
 */
export async function POST(req: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  if (await isEmergencyDisabled("performanceImport")) {
    return fail("Импорт результатов временно отключён администратором.", 503);
  }
  const rl = await checkRateLimitAsync(`offline-import:${auth.user.id}`, 40, 60_000);
  if (!rl.ok) return fail("Слишком много загрузок, попробуйте через минуту", 429);

  try {
    const contentType = req.headers.get("content-type") ?? "";
    const inputs: Array<{ name: string; text: string }> = [];
    let rawOpts: Record<string, unknown> = {};

    if (contentType.includes("application/json")) {
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body || typeof body !== "object") return fail("Ожидается JSON с данными результата");
      rawOpts = {
        className: body.className,
        subject: body.subject,
        assignmentId: body.assignmentId,
        dryRun: body.dryRun,
      };
      if (typeof body.pastedJson === "string" && body.pastedJson.trim()) {
        inputs.push({ name: "Вставленный код", text: body.pastedJson });
      } else if (body.bundle) {
        inputs.push({ name: "JSON", text: JSON.stringify(body.bundle) });
      } else if (body.format === "mekty-offline-result") {
        inputs.push({ name: "JSON", text: JSON.stringify(body) });
      }
    } else {
      let form: FormData;
      try {
        form = await req.formData();
      } catch {
        return fail("Ожидается multipart/form-data с файлами .json");
      }
      rawOpts = {
        className: form.get("className") ?? undefined,
        subject: form.get("subject") ?? undefined,
        assignmentId: form.get("assignmentId") ?? undefined,
        dryRun: form.get("dryRun") ?? undefined,
      };
      const fileEntries = [...form.getAll("files"), ...form.getAll("file")].filter(
        (v): v is File => v instanceof File && v.size > 0,
      );
      if (fileEntries.length > MAX_FILES) {
        return fail(`За один раз можно загрузить не более ${MAX_FILES} файлов`, 413);
      }
      let totalBytes = 0;
      for (const file of fileEntries) {
        totalBytes += file.size;
        if (totalBytes > MAX_TOTAL_BYTES) {
          return fail("Суммарный размер файлов превышает 8 МБ", 413);
        }
        if (!/\.(json|txt)$/i.test(file.name)) {
          return fail(`Неподдерживаемый файл «${file.name}». Ожидается .json`, 400);
        }
        inputs.push({ name: file.name, text: await file.text() });
      }
      const pasted = form.get("pastedJson");
      if (typeof pasted === "string" && pasted.trim()) {
        inputs.push({ name: "Вставленный код", text: pasted });
      }
    }

    if (inputs.length === 0) {
      return fail("Выберите хотя бы один файл результата (.json) или вставьте код результата");
    }

    const optsParsed = optsSchema.safeParse(rawOpts);
    if (!optsParsed.success) return fail("Некорректные параметры загрузки");
    const opts = optsParsed.data;

    const schoolId = await schoolIdFor(auth.user.id);
    const parsed = parseOfflineResultInputs(inputs, {
      ownerId: auth.user.id,
      schoolId,
      overrideClassName: opts.className || undefined,
      overrideSubject: opts.subject || undefined,
      overrideAssignmentId: opts.assignmentId || undefined,
    });

    const gapTopicsSet = new Set<string>();
    for (const row of parsed.rows) {
      for (const g of row.gaps) {
        if (g.level === "gap") gapTopicsSet.add(g.topic);
      }
    }

    const summary = {
      totalStudents: parsed.rows.length,
      totalPerformanceRecords: parsed.performanceRecords.length,
      classes: [...new Set(parsed.rows.map((r) => r.className))],
      subjects: [...new Set(parsed.rows.map((r) => r.subject))],
      detectedGapsCount: gapTopicsSet.size,
      errors: parsed.errors,
      preview: parsed.rows.slice(0, 60).map((r) => ({
        studentName: r.studentName,
        className: r.className,
        subject: r.subject,
        workTitle: r.workTitle,
        date: r.date,
        score: r.score,
        maxScore: r.maxScore,
        scorePct: r.scorePct,
        grade10: r.grade10,
        gaps: r.gaps,
      })),
    };

    if (opts.dryRun) {
      return NextResponse.json(summary);
    }

    if (parsed.rows.length === 0) {
      return NextResponse.json(
        { ...summary, error: parsed.errors[0]?.message || "Нет валидных результатов для загрузки" },
        { status: 422 },
      );
    }

    const saved = await persistOfflineImport(auth.user.id, parsed);
    void logSecurityEvent({
      eventType: "performance_import",
      severity: "info",
      actorId: auth.user.id,
      targetUserId: auth.user.id,
      endpoint: "/api/offline/import",
      meta: { source: "offline", studentsCount: parsed.rows.length, recordCount: parsed.performanceRecords.length },
    });
    return NextResponse.json({ ...summary, ...saved });
  } catch (error) {
    log.error("[offline/import] POST", { error: error instanceof Error ? error.message : String(error) });
    return fail("Не удалось импортировать офлайн-результаты", 500);
  }
}
