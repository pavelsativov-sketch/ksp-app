import { NextResponse } from "next/server";
import { z } from "zod";
import { handoutKspContextSchema } from "@/lib/validation/ksp";
import { optionalBooleanFlag } from "@/lib/validation/boolean-flag";
import { requireApiAuth } from "@/lib/api-auth";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { generateHandout } from "@/lib/handouts/generate";
import { buildCombinedDocx } from "@/lib/handouts/docx";
import { handoutQuota, quotaErrorResponse } from "@/lib/ai/quota-bridge";
import { reserveQuotaOrResponse } from "@/lib/billing/quota";
import { saveToOwnedPlan } from "@/lib/materials/plan-materials";

export const runtime = "nodejs";

/**
 * Объединённый комплект «Рабочий лист + Памятки»: оба материала
 * генерируются параллельно и упаковываются в один .docx
 * (памятки начинаются с новой страницы).
 */
const bodySchema = z.object({
  topic: z.string().trim().min(1).max(2_000),
  subject: z.string().trim().min(1).max(200),
  grade: z.coerce.number().int().min(1).max(11),
  language: z.enum(["ru", "kz"]).default("ru"),
  worksheetCount: z.coerce.number().int().min(3).max(10).default(6),
  memosCount: z.coerce.number().int().min(3).max(30).default(12),
  withImages: optionalBooleanFlag,
  kspContext: handoutKspContextSchema.optional(),
  /** Урок, в который ложатся оба материала: так они видны в комплекте и в «Моих материалах». */
  planId: z.string().trim().max(64).optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;

  const rl = await checkRateLimitAsync(`ai:${auth.user.id}`, 30, 3600_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Превышен лимит запросов. Попробуйте позже." },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.resetAt - Date.now()) / 1000)) } },
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues.map((i) => i.message).join(", ") },
      { status: 400 },
    );
  }

  // Комплект — одна AI-операция для учителя: один слот assist на весь запрос.
  // Внутренние generateHandout текст не резервируют, только картинки.
  const textSlot = await reserveQuotaOrResponse(auth.user, "assist");
  if (!textSlot.ok) return textSlot.response;
  const imageQuota = handoutQuota(auth.user.id);
  const quota = {
    reserve: async (kind: "assist" | "image") => (kind === "image" ? imageQuota.reserve(kind) : { ok: true }),
  };
  let delivered = false;
  try {
    const { topic, subject, grade, language, worksheetCount, memosCount, withImages, kspContext } = parsed.data;
    const [worksheet, memos] = await Promise.all([
      generateHandout({ kind: "worksheet", topic, subject, grade, language, count: worksheetCount, withImages, kspContext, quota }),
      generateHandout({ kind: "flashcards", topic, subject, grade, language, count: memosCount, withImages, quota }),
    ]);
    if (worksheet.kind !== "worksheet" || memos.kind !== "flashcards") {
      throw new Error("Unexpected handout kinds");
    }
    const buffer = await buildCombinedDocx([worksheet, memos]);
    // Word-файл комплекта общий, поэтому в урок кладём сами материалы: docx соберётся при открытии.
    await Promise.all([
      saveToOwnedPlan({ planId: parsed.data.planId, ownerId: auth.user.id, kind: "worksheet", title: worksheet.title, payload: { handout: worksheet } }),
      saveToOwnedPlan({ planId: parsed.data.planId, ownerId: auth.user.id, kind: "flashcards", title: memos.title, payload: { handout: memos } }),
    ]);
    delivered = true;
    return NextResponse.json(
      { worksheet, memos, docxBase64: buffer.toString("base64") },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const quotaResponse = quotaErrorResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error("Combined handout generation failed", error);
    return NextResponse.json({ error: "Не удалось создать комплект. Повторите попытку позже." }, { status: 500 });
  } finally {
    await textSlot.reservation.finalize(delivered).catch(() => {});
  }
}
