import { requestPermission } from '../permissions';
import type { ToolCtx } from './index';

/**
 * Подтверждение учителя с полными гарантиями ожидания: пульс раннера
 * идёт во время ожидания (иначе задачу через 180 с сочтут мёртвой), «Стоп»
 * прерывает ожидание, а ждать дольше жизни функции нельзя.
 */
export async function confirmWithTeacher(ctx: Partial<ToolCtx> & { userId: string }, description: string): Promise<boolean> {
  if (ctx.signal?.aborted) return false;
  const allowed = await requestPermission(ctx.userId, description, 'high', { signal: ctx.signal, onWait: ctx.beat, deadline: ctx.deadline });
  return allowed && !ctx.signal?.aborted;
}
