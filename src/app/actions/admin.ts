"use server";

import { AdminError } from "@/lib/admin/auth";
import { listModerationQueue, resolveReport, setPlanHidden } from "@/lib/moderation";

type Failure = { ok: false; error: string; status: number; retryAfter?: number };
function failure(error: unknown): Failure {
  // Never forward raw Mongo errors to the client.
  if (error instanceof AdminError) return { ok: false, error: error.message, status: error.status, retryAfter: error.retryAfter };
  return { ok: false, error: "Операция временно недоступна. Обновите список перед повтором.", status: 503 };
}

export async function hidePlanAction(input: unknown): Promise<Failure | { ok: true }> {
  try {
    await setPlanHidden(input, true);
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function unhidePlanAction(input: unknown): Promise<Failure | { ok: true }> {
  try {
    await setPlanHidden(input, false);
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function resolveReportAction(input: unknown): Promise<Failure | { ok: true }> {
  try {
    await resolveReport(input);
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export type ModerationQueue = Awaited<ReturnType<typeof listModerationQueue>>;
export async function moderationQueueAction(): Promise<Failure | { ok: true; items: ModerationQueue }> {
  try {
    const items = await listModerationQueue();
    return { ok: true, items };
  } catch (error) {
    return failure(error);
  }
}

/** Одноразовая ссылка сброса пароля по запросу учителя в поддержку. */
export async function createPasswordResetLinkAction(
  input: unknown,
): Promise<Failure | { ok: true; email: string; resetUrl: string; expiresAt: string }> {
  try {
    const { createAdminPasswordResetLink } = await import("@/lib/admin/users");
    const result = await createAdminPasswordResetLink(input);
    return { ok: true, ...result };
  } catch (error) {
    return failure(error);
  }
}
