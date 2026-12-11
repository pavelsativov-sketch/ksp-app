import { NextResponse } from "next/server";
import { checkRateLimitAsync } from "@/lib/rate-limit";

const DAY_MS = 24 * 60 * 60_000;
const HOUR_MS = 60 * 60_000;

/** Новых задач агента (включая «Использование компьютера») в сутки на пользователя. */
export const AGENT_TASKS_PER_DAY = 50;
/** Новых Linux-сред в час с одного IP: защита от фермы бесплатных аккаунтов. */
export const SANDBOX_CREATES_PER_HOUR_PER_IP = 10;

const tooMany = (error: string) => NextResponse.json({ error }, { status: 429 });

export async function checkAgentDailyCap(userId: string): Promise<NextResponse | null> {
  const rl = await checkRateLimitAsync(`agent:new:day:${userId}`, AGENT_TASKS_PER_DAY, DAY_MS);
  return rl.ok
    ? null
    : tooMany(`Дневной лимит запусков агента (${AGENT_TASKS_PER_DAY}) исчерпан. Попробуйте завтра.`);
}

export class SandboxCreateLimitError extends Error {
  readonly status = 429;
}

/** Хук перед созданием новой Linux-среды: не больше N новых сред в час с одного IP. */
export function sandboxCreateGuard(ip: string): () => Promise<void> {
  return async () => {
    const rl = await checkRateLimitAsync(`agent:sandbox:create:ip:${ip}`, SANDBOX_CREATES_PER_HOUR_PER_IP, HOUR_MS);
    if (!rl.ok) {
      throw new SandboxCreateLimitError("Слишком много новых Linux-сред с вашего адреса. Попробуйте через час.");
    }
  };
}
