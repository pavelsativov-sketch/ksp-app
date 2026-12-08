import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/api-auth";
import { COL, getDb } from "@/lib/mongo";
import {
  createOrRotateLinkWithMeta,
  DEFAULT_LINK_TTL_DAYS,
  getLinkStatus,
  MAX_LINK_TTL_DAYS,
  revokeLink,
} from "@/lib/performance/student-links";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { isEmergencyDisabled, logSecurityEvent } from "@/lib/security/emergency";
import { log } from "@/lib/logger";

const baseSchema = z.object({
  className: z.string().trim().min(1).max(64),
  studentKey: z.string().trim().min(1).max(200),
});

const createSchema = baseSchema.extend({
  ttlDays: z.number().int().min(1).max(MAX_LINK_TTL_DAYS).optional().default(DEFAULT_LINK_TTL_DAYS),
  pin: z
    .string()
    .trim()
    .regex(/^\d{4,6}$/, "PIN должен состоять из 4–6 цифр")
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

/** Получить статус активной ссылки ученика (срок, последнее открытие, PIN). */
export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth();
    if (auth.response) return auth.response;
    const rl = await checkRateLimitAsync(`perf-links:get:${auth.user.id}`, 120, 60_000);
    if (!rl.ok) return NextResponse.json({ error: "Слишком много запросов" }, { status: 429 });
    const url = new URL(req.url);
    const parsed = baseSchema.safeParse({
      className: url.searchParams.get("className") ?? "",
      studentKey: url.searchParams.get("studentKey") ?? "",
    });
    if (!parsed.success) return NextResponse.json({ error: "Неверные параметры" }, { status: 400 });
    const status = await getLinkStatus(auth.user.id, parsed.data.className, parsed.data.studentKey);
    return NextResponse.json({ status }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    log.error("[performance/student-links] GET", { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ error: "Не удалось получить статус ссылки" }, { status: 500 });
  }
}

/** Выпустить (или перевыпустить) личную ссылку для ученика из своих записей. */
export async function POST(req: Request) {
  try {
    const auth = await requireApiAuth();
    if (auth.response) return auth.response;
    if (await isEmergencyDisabled("studentLinks")) {
      return NextResponse.json({ error: "Выпуск личных ссылок учеников временно отключён администратором." }, { status: 503 });
    }
    const rl = await checkRateLimitAsync(`perf-links:${auth.user.id}`, 60, 60_000);
    if (!rl.ok) return NextResponse.json({ error: "Слишком много запросов" }, { status: 429 });

    const parsed = createSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Неверные параметры" }, { status: 400 });
    }
    const { className, studentKey, ttlDays, pin } = parsed.data;

    // Только ученик, который есть в записях этого учителя.
    const rec = await (await getDb())
      .collection<{ owner_id: string; class_name: string; student_key: string }>(COL.performanceResults)
      .findOne({ owner_id: auth.user.id, class_name: className, student_key: studentKey }, { projection: { _id: 1 } });
    if (!rec) return NextResponse.json({ error: "Ученик не найден" }, { status: 404 });

    const created = await createOrRotateLinkWithMeta(auth.user.id, className, studentKey, { ttlDays, pin: pin ?? null });
    void logSecurityEvent({
      eventType: "student_link_created",
      severity: "info",
      actorId: auth.user.id,
      targetUserId: auth.user.id,
      endpoint: "/api/performance/student-links",
      meta: { ttlDays, hasPin: created.hasPin },
    });
    return NextResponse.json(
      { token: created.token, path: `/my/${created.token}`, expiresAt: created.expiresAt, hasPin: created.hasPin },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    log.error("[performance/student-links] POST", { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ error: "Не удалось создать ссылку" }, { status: 500 });
  }
}

/** Отозвать ссылку: она сразу перестаёт открываться. */
export async function DELETE(req: Request) {
  try {
    const auth = await requireApiAuth();
    if (auth.response) return auth.response;
    const rl = await checkRateLimitAsync(`perf-links:${auth.user.id}`, 60, 60_000);
    if (!rl.ok) return NextResponse.json({ error: "Слишком много запросов" }, { status: 429 });
    const parsed = baseSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Неверные параметры" }, { status: 400 });

    const revoked = await revokeLink(auth.user.id, parsed.data.className, parsed.data.studentKey);
    if (revoked) {
      void logSecurityEvent({
        eventType: "student_link_revoked",
        severity: "info",
        actorId: auth.user.id,
        targetUserId: auth.user.id,
        endpoint: "/api/performance/student-links",
        meta: { revoked: true },
      });
    }
    return NextResponse.json({ revoked });
  } catch (error) {
    log.error("[performance/student-links] DELETE", { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ error: "Не удалось отозвать ссылку" }, { status: 500 });
  }
}
