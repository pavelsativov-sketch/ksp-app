import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/api-auth";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { reserveQuotaOrResponse } from "@/lib/billing/quota";
import { listRecords } from "@/lib/performance/repo";
import { syncPracticeResults } from "@/lib/performance/from-assignments";
import { cacheGet, cacheSet, prepareRecommendations, runRecommendations, type RecommendationsResult } from "@/lib/performance/recommend";
import { getThresholds } from "@/lib/performance/settings";
import { guardAiRequest, guardErrorResponse } from "@/lib/ai/guard";

export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({
  className: z.string().trim().min(1).max(40),
  subject: z.string().trim().min(1).max(120),
  studentKey: z.string().trim().min(1).max(200),
  locale: z.enum(["ru", "kk"]).default("ru"),
});

/** Персональные рекомендации по ученику: ИИ получает только проверенные факты. */
export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  const rl = await checkRateLimitAsync(`performance:rec:${auth.user.id}`, 20, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "Слишком много запросов. Подождите минуту." }, { status: 429 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
  const { className, subject, studentKey, locale } = parsed.data;
  const guard = await guardAiRequest({
    userId: auth.user.id,
    text: `${className} ${subject} ${studentKey}`,
    endpoint: "/api/performance/recommendations",
    lang: locale,
  });
  if (!guard.allowed) return guardErrorResponse(guard);

  let records, thresholds;
  try {
    await syncPracticeResults(auth.user.id);
    [records, thresholds] = await Promise.all([listRecords(auth.user.id, { className, subject }), getThresholds(auth.user.id)]);
  } catch {
    return NextResponse.json({ error: locale === "kk" ? "Үлгерім деректері уақытша қолжетімсіз." : "Данные успеваемости временно недоступны." }, { status: 503 });
  }
  const input = { ownerId: auth.user.id, className, subject, studentKey, lang: locale, thresholds };
  const prepared = prepareRecommendations(records, input);
  if (!prepared) return NextResponse.json({ error: locale === "kk" ? "Оқушы деректерде табылмады." : "Ученик не найден в данных." }, { status: 404 });

  // В кэше нет ФИО (факты без имени); имя ученика подставляется при чтении.
  const cached = await cacheGet<Omit<RecommendationsResult, "studentName">>(prepared.cacheKey);
  if (cached) return NextResponse.json({ ...cached, studentName: prepared.profile.studentName, cached: true });

  const quota = await reserveQuotaOrResponse(auth.user, "assist");
  if (!quota.ok) return quota.response;
  const result = await runRecommendations(prepared, locale);
  await quota.reservation.finalize(result.source === "ai").catch(() => {});
  if (result.source === "ai") {
    const { studentName: _name, ...anonymous } = result; // eslint-disable-line @typescript-eslint/no-unused-vars
    await cacheSet(prepared.cacheKey, anonymous);
  }
  return NextResponse.json({ ...result, cached: false });
}
