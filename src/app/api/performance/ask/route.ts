import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/api-auth";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { reserveQuotaOrResponse } from "@/lib/billing/quota";
import { listRecords } from "@/lib/performance/repo";
import { syncPracticeResults } from "@/lib/performance/from-assignments";
import { askAssistant, askAssistantLabeled, buildDataContext, detectLang, withAskNames, type AskResult } from "@/lib/performance/ask";
import { getThresholds } from "@/lib/performance/settings";
import { guardAiRequest } from "@/lib/ai/guard";
import { factsHash } from "@/lib/performance/explain";
import { cacheGet, cacheSet } from "@/lib/performance/recommend";

export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({
  question: z.string().trim().min(2).max(500),
  className: z.string().trim().max(40).optional(),
  subject: z.string().trim().max(120).optional(),
  locale: z.enum(["ru", "kk"]).default("ru"),
});

/** ИИ-ассистент: отвечает только по данным учителя и показывает, на каких фактах основан ответ. */
export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  const rl = await checkRateLimitAsync(`performance:ask:${auth.user.id}`, 20, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "Слишком много запросов. Подождите минуту." }, { status: 429 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
  const { question, className, subject, locale } = parsed.data;
  const lang = detectLang(question, locale);

  const guard = await guardAiRequest({
    userId: auth.user.id,
    text: question,
    endpoint: "/api/performance/ask",
    lang,
  });
  if (!guard.allowed) {
    return NextResponse.json(
      {
        error: guard.message,
        code: guard.code,
        category: guard.category,
        blockedUntil: guard.blockedUntil ?? null,
        retryAfterSec: guard.retryAfterSec ?? null,
      },
      {
        status: guard.status,
        headers: guard.retryAfterSec ? { "Retry-After": String(guard.retryAfterSec) } : undefined,
      },
    );
  }

  let records, th;
  try {
    await syncPracticeResults(auth.user.id);
    [records, th] = await Promise.all([
      listRecords(auth.user.id, { className: className || undefined, subject: subject || undefined }),
      getThresholds(auth.user.id),
    ]);
  } catch {
    return NextResponse.json({ error: locale === "kk" ? "Үлгерім деректері уақытша қолжетімсіз." : "Данные успеваемости временно недоступны." }, { status: 503 });
  }
  const ctx = buildDataContext(records, lang, th);
  if (!ctx.facts.length) return NextResponse.json(await askAssistant(question, ctx, lang));

  // Ключ хешируется в cacheSet; в кэше — ответ с метками S1…, имена подставляются здесь.
  const cacheKey = ["ask", auth.user.id, lang, question.toLowerCase(), factsHash(ctx.facts), ctx.names.join("|")].join("|");
  const cached = await cacheGet<AskResult>(cacheKey);
  if (cached) return NextResponse.json(withAskNames(cached, ctx.names));

  const quota = await reserveQuotaOrResponse(auth.user, "assist");
  if (!quota.ok) return quota.response;
  const result = await askAssistantLabeled(question, ctx, lang);
  await quota.reservation.finalize(result.source === "ai").catch(() => {});
  if (result.source === "ai") await cacheSet(cacheKey, result);
  return NextResponse.json(withAskNames(result, ctx.names));
}
