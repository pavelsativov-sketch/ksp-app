import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/api-auth";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { reserveQuotaOrResponse } from "@/lib/billing/quota";
import { listRecords } from "@/lib/performance/repo";
import { factsHash } from "@/lib/performance/explain";
import { buildGroupFacts, cacheGet, cacheSet, runGroupPlan, withGroupNames, type GroupPlanResult } from "@/lib/performance/recommend";
import { getThresholds } from "@/lib/performance/settings";
import { guardAiRequest, guardErrorResponse } from "@/lib/ai/guard";

export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({
  className: z.string().trim().min(1).max(40),
  subject: z.string().trim().min(1).max(120),
  topic: z.string().trim().min(1).max(240),
  studentKeys: z.array(z.string().trim().min(1).max(200)).min(1).max(40),
  locale: z.enum(["ru", "kk"]).default("ru"),
});

/** План доп. занятия (40 минут) для мини-группы с общим пробелом. */
export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  const rl = await checkRateLimitAsync(`performance:group:${auth.user.id}`, 20, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "Слишком много запросов. Подождите минуту." }, { status: 429 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
  const { className, subject, topic, studentKeys, locale } = parsed.data;
  const guard = await guardAiRequest({
    userId: auth.user.id,
    text: `${className} ${subject} ${topic}`,
    endpoint: "/api/performance/group-plan",
    lang: locale,
  });
  if (!guard.allowed) return guardErrorResponse(guard);

  let records, th;
  try {
    [records, th] = await Promise.all([listRecords(auth.user.id, { className, subject }), getThresholds(auth.user.id)]);
  } catch {
    return NextResponse.json({ error: locale === "kk" ? "Үлгерім деректері уақытша қолжетімсіз." : "Данные успеваемости временно недоступны." }, { status: 503 });
  }
  const { facts, students } = buildGroupFacts(records, className, subject, topic, studentKeys, locale, th);
  if (!students.length) return NextResponse.json({ error: locale === "kk" ? "Топта осы тақырып бойынша олқылығы бар оқушы жоқ." : "В группе нет учеников с пробелом по этой теме." }, { status: 404 });

  // Ключ хешируется в cacheSet; в кэше — план с метками S1…, имена подставляются здесь.
  const cacheKey = ["group", auth.user.id, className, subject, topic, locale, factsHash(facts), students.join("|")].join("|");
  const cached = await cacheGet<GroupPlanResult>(cacheKey);
  if (cached) return NextResponse.json(withGroupNames(cached, students));

  const quota = await reserveQuotaOrResponse(auth.user, "assist");
  if (!quota.ok) return quota.response;
  const result = await runGroupPlan(facts, topic, locale);
  await quota.reservation.finalize(result.source === "ai").catch(() => {});
  if (result.source === "ai") await cacheSet(cacheKey, result);
  return NextResponse.json(withGroupNames(result, students));
}
