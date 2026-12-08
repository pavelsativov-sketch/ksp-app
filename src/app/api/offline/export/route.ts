import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/api-auth";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { resolveWatermark } from "@/lib/billing/watermark";
import { COL, getDb, toObjectId } from "@/lib/mongo";
import { getAccessiblePlan, getSubjectById } from "@/lib/plans-repo";
import type { AssignmentDoc } from "@/lib/assignments";
import { sorSochWorkSchema } from "@/lib/ai/sor-soch-generator";
import { entModoWorkSchema } from "@/lib/ai/ent-modo-models";
import { deckSlidesSchema, DECK_THEMES } from "@/lib/materials/deck-types";
import {
  buildOfflineWorkHtml,
  entModoToOfflineSpec,
  planToOfflineSpec,
  safeDownloadFileName,
  sorSochVariantToOfflineSpec,
} from "@/lib/export/offline-work-html";
import { buildOfflineDeckHtml } from "@/lib/export/offline-deck-html";
import { log } from "@/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

function htmlResponse(html: string, fileName: string) {
  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Cache-Control": "no-store",
    },
  });
}

/**
 * GET /api/offline/export?assignmentId=... | ?planId=...
 * Downloads a standalone offline HTML file for a teacher's assignment or plan tasks.
 */
export async function GET(req: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  const rl = await checkRateLimitAsync(`offline-export:${auth.user.id}`, 60, 60_000);
  if (!rl.ok) return fail("Слишком много запросов. Повторите через минуту.", 429);

  try {
    const url = new URL(req.url);
    const assignmentId = url.searchParams.get("assignmentId");
    const planId = url.searchParams.get("planId");
    const watermark = await resolveWatermark(auth.user);

    if (assignmentId) {
      const oid = toObjectId(assignmentId);
      if (!oid) return fail("Некорректный ID выдачи", 400);
      const db = await getDb();
      const doc = await db
        .collection<AssignmentDoc>(COL.assignments)
        .findOne({ _id: oid, owner_id: auth.user.id });
      if (!doc) return fail("Выдача не найдена", 404);

      const html = buildOfflineWorkHtml({
        workId: `assignment:${doc._id.toHexString()}`,
        assignmentId: doc._id.toHexString(),
        assignmentCode: doc.code,
        planId: doc.source?.planId,
        title: doc.title,
        topic: doc.title,
        subject: doc.subject || "Предмет",
        grade: doc.grade ?? null,
        className: doc.grade ? `${doc.grade} класс` : "",
        kind: doc.source?.sorSochWorkId ? "sor" : doc.source?.entModoWorkId ? "test" : "homework",
        language: "ru",
        feedbackMode: doc.feedbackMode ?? "correct_only",
        tasks: doc.tasks.map((task) => ({
          stageTitle: "Задания",
          topic: task.objectiveCode || doc.title,
          task,
        })),
        watermark,
      });
      return htmlResponse(html, safeDownloadFileName(`${doc.title} (офлайн)`, "html"));
    }

    if (planId) {
      const plan = await getAccessiblePlan(planId, auth.user.id);
      if (!plan) return fail("План не найден", 404);
      const subj = plan.subject_id ? await getSubjectById(plan.subject_id).catch(() => null) : null;
      const spec = planToOfflineSpec(plan, {
        subject: subj?.name_ru || "Предмет",
        watermark,
      });
      if (spec.tasks.length === 0) {
        return fail("В этом плане пока нет интерактивных заданий", 422);
      }
      const html = buildOfflineWorkHtml(spec);
      return htmlResponse(html, safeDownloadFileName(`${spec.title} (офлайн)`, "html"));
    }

    return fail("Укажите assignmentId или planId", 400);
  } catch (error) {
    log.error("[offline/export] GET", { error: error instanceof Error ? error.message : String(error) });
    return fail("Не удалось сформировать офлайн HTML", 500);
  }
}

const postSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("sor_soch"),
    workId: z.string().max(64).optional(),
    assignmentId: z.string().max(64).optional(),
    assignmentCode: z.string().max(16).optional(),
    variant: z.union([z.literal(1), z.literal(2)]).default(1),
    work: sorSochWorkSchema,
  }),
  z.object({
    kind: z.literal("ent_modo"),
    workId: z.string().max(64).optional(),
    assignmentId: z.string().max(64).optional(),
    assignmentCode: z.string().max(16).optional(),
    work: entModoWorkSchema,
  }),
  z.object({
    kind: z.literal("deck"),
    title: z.string().trim().min(1).max(200),
    theme: z.enum(DECK_THEMES).default("network"),
    language: z.enum(["ru", "kk"]).default("ru"),
    slides: deckSlidesSchema,
  }),
]);

/**
 * POST /api/offline/export
 * Generates a standalone offline HTML file for SOR/SOCH, ENT/MODO, or a Presentation Deck.
 */
export async function POST(req: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  const rl = await checkRateLimitAsync(`offline-export:${auth.user.id}`, 60, 60_000);
  if (!rl.ok) return fail("Слишком много запросов. Повторите через минуту.", 429);

  try {
    const body = await req.json().catch(() => null);
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      return fail("Некорректные данные для экспорта в HTML", 400);
    }

    const watermark = await resolveWatermark(auth.user);
    const data = parsed.data;

    if (data.kind === "sor_soch") {
      const spec = sorSochVariantToOfflineSpec(data.work, data.variant, {
        workId: data.workId,
        assignmentId: data.assignmentId,
        assignmentCode: data.assignmentCode,
        watermark,
      });
      const html = buildOfflineWorkHtml(spec);
      return htmlResponse(
        html,
        safeDownloadFileName(`${data.work.workType} - ${data.work.subject} - В${data.variant} (офлайн)`, "html"),
      );
    }

    if (data.kind === "ent_modo") {
      const spec = entModoToOfflineSpec(data.work, {
        workId: data.workId,
        assignmentId: data.assignmentId,
        assignmentCode: data.assignmentCode,
        watermark,
      });
      const html = buildOfflineWorkHtml(spec);
      return htmlResponse(
        html,
        safeDownloadFileName(`${data.work.examKind.toUpperCase()} - ${data.work.subject} (офлайн)`, "html"),
      );
    }

    const html = buildOfflineDeckHtml({
      title: data.title,
      theme: data.theme,
      slides: data.slides,
      language: data.language,
      watermark,
    });
    return htmlResponse(html, safeDownloadFileName(`Презентация - ${data.title} (офлайн)`, "html"));
  } catch (error) {
    log.error("[offline/export] POST", { error: error instanceof Error ? error.message : String(error) });
    return fail("Не удалось сформировать офлайн HTML", 500);
  }
}
