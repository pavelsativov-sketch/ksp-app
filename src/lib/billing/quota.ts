import "server-only";
import { NextResponse } from "next/server";
import { COL, getDb } from "@/lib/mongo";

/**
 * Учёт AI-операций без тарифных лимитов.
 *
 * Платные тарифы убраны, поэтому резерв больше не читает базу и никогда не
 * отказывает: AI-вызов не ждёт Mongo и не получает 503 при её недоступности.
 * Успешная операция пишет событие в ai_events «в фоне» — по нему админка
 * считает расход за месяц. Имена и сигнатуры сохранены для ~30 вызывающих.
 */

export type QuotaKind = "generation" | "assist" | "image";

export function utcMonthWindow(now = new Date()): { start: Date; end: Date } {
  return {
    start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
    end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
  };
}

export interface QuotaReservation {
  /** Остаток операций; лимитов нет — всегда null. */
  remaining: number | null;
  /** Зафиксировать результат: true — записать учёт, false — ничего не писать. */
  finalize(success: boolean): Promise<void>;
}

/** Структурный исход резервирования без привязки к NextResponse. */
export type QuotaResult =
  | { ok: true; reservation: QuotaReservation }
  | { ok: false; status: number; code: string; message: string };

/** Значения для HTTP-ответа при отказе (оставлено для совместимости вызывающих). */
export function quotaFailure(f: Extract<QuotaResult, { ok: false }>): {
  status: number;
  body: { error: string; code: string };
} {
  return { status: f.status, body: { error: f.message, code: f.code } };
}

function recordUsage(userId: string, kind: QuotaKind): void {
  void getDb()
    .then((db) => db.collection(COL.aiEvents).insertOne({
      user_id: userId, task: kind, kind: "slot", ok: true, createdAt: new Date(),
    }))
    .catch(() => {
      // учёт для статистики некритичен: AI-ответ уже выдан
    });
}

export async function reserveQuota(user: { id: string }, kind: QuotaKind): Promise<QuotaResult> {
  let settled = false;
  return {
    ok: true,
    reservation: {
      remaining: null,
      finalize: async (success) => {
        if (settled) return; // повторный finalize не пишет второй учёт
        settled = true;
        if (success) recordUsage(user.id, kind);
      },
    },
  };
}

/** HTTP-обёртка над reserveQuota (отказа не бывает, тип сохранён для вызывающих). */
export async function reserveQuotaOrResponse(
  user: { id: string },
  kind: QuotaKind,
): Promise<{ ok: true; reservation: QuotaReservation } | { ok: false; response: NextResponse }> {
  const result = await reserveQuota(user, kind);
  if (result.ok) return result;
  return { ok: false, response: NextResponse.json(quotaFailure(result).body, { status: result.status }) };
}
