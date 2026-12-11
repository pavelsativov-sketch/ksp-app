import { z } from 'zod';
import { previewTable } from '../bilimclass-extract';
import { confirmWithTeacher } from './confirm';
import type { ToolCtx } from './index';

/**
 * Одно подтверждение на пакет. Учитель видит таблицу «ученик — дата — значение»
 * и разрешает её целиком; дальше ввод именно этих значений (и Enter после них)
 * и заранее названные кнопки проходят без вопроса на каждую ячейку.
 *
 * shortcut: разрешение живёт в памяти функции; продолжение задачи в новой
 * сессии спросит заново — перенести в Mongo, если пакеты станут длиннее сессии.
 */
interface Approval {
  typed: string[];
  clicks: string[];
  expiresAt: number;
}

const APPROVAL_TTL_MS = 10 * 60_000;
const MAX_BATCH_ROWS = 60;
const approvals = new Map<string, Approval>();

const norm = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase();

function current(taskId: string | undefined): Approval | null {
  if (!taskId) return null;
  const approval = approvals.get(taskId);
  if (!approval) return null;
  if (approval.expiresAt < Date.now()) {
    approvals.delete(taskId);
    return null;
  }
  return approval;
}

export function grantApproval(taskId: string, grant: { typed?: string[]; clicks?: string[] }): void {
  approvals.set(taskId, {
    typed: (grant.typed ?? []).map(norm).filter(Boolean),
    clicks: (grant.clicks ?? []).map(norm).filter(Boolean),
    expiresAt: Date.now() + APPROVAL_TTL_MS,
  });
}

export function revokeApproval(taskId: string): void {
  approvals.delete(taskId);
}

/** Тратит одно разрешённое значение ввода; false — нужно обычное подтверждение. */
export function consumeTyped(taskId: string | undefined, text: string): boolean {
  const approval = current(taskId);
  const index = approval ? approval.typed.indexOf(norm(text)) : -1;
  if (!approval || index < 0) return false;
  approvals.set(taskId!, { ...approval, typed: approval.typed.filter((_, i) => i !== index) });
  return true;
}

/** Тратит одно разрешённое нажатие кнопки с такой подписью. */
export function consumeClick(taskId: string | undefined, label: string): boolean {
  const approval = current(taskId);
  const wanted = norm(label);
  const index = approval ? approval.clicks.findIndex((click) => wanted.includes(click)) : -1;
  if (!approval || index < 0) return false;
  approvals.set(taskId!, { ...approval, clicks: approval.clicks.filter((_, i) => i !== index) });
  return true;
}

const rowSchema = z.object({
  studentName: z.string().trim().min(1).max(160),
  date: z.string().trim().min(1).max(20),
  value: z.string().trim().min(1).max(20),
});
const argsSchema = z.object({
  title: z.string().trim().min(1).max(200),
  rows: z.array(rowSchema).min(1).max(MAX_BATCH_ROWS),
});

export const batchApprovalTools = {
  /** Показать учителю пакет ячеек журнала и получить одно подтверждение на весь пакет. */
  requestBatchApproval: async (args: Record<string, unknown>, ctx?: Partial<ToolCtx>) => {
    if (!ctx?.userId || !ctx.taskId) return { success: false, error: 'Нет пользователя сессии' };
    const parsed = argsSchema.safeParse(args);
    if (!parsed.success) {
      return { success: false, error: `Нужны title и rows (studentName, date, value), не больше ${MAX_BATCH_ROWS} строк за пакет` };
    }
    const { title, rows } = parsed.data;
    const description = `${title}\n${previewTable(rows)}\nВсего ячеек: ${rows.length}. После подтверждения агент внесёт их без отдельных вопросов.`;
    const allowed = await confirmWithTeacher({ ...ctx, userId: ctx.userId }, description);
    if (!allowed) {
      return ctx.signal?.aborted
        ? { success: false, error: 'Задача остановлена пользователем' }
        : { success: false, denied: true, error: 'Учитель не подтвердил пакет. Не вноси эти значения.' };
    }
    grantApproval(ctx.taskId, { typed: rows.map((row) => row.value) });
    return { success: true, approved: rows.length, message: `Пакет подтверждён: ${rows.length} ячеек. Вноси значения из списка, сверяя сохранение на экране.` };
  },
};
