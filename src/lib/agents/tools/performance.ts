import { z } from 'zod';
import type { ToolCtx } from './index';

type Ctx = Partial<ToolCtx>;

/**
 * За один вызов агент передаёт порцию журнала; длинный журнал — несколькими вызовами.
 * Порция ~50 строк: длинный вызов модель обрезает посреди JSON, и строки терялись
 * молча. Рецепт «Забрать оценки» тоже отправляет журнал такими порциями.
 */
export const MAX_ROWS_PER_CALL = 50;

const cell = z.union([z.string().max(300), z.number()]).optional();
const rowSchema = z.object({
  className: z.string().max(40).optional(),
  studentName: z.string().min(1).max(160),
  subject: z.string().max(120).optional(),
  topic: z.string().max(240).optional(),
  section: z.string().max(240).optional(),
  kind: z.string().max(40).optional(),
  date: z.string().max(20),
  score: cell,
  maxScore: cell,
  attendance: z.string().max(20).optional(),
});
const argsSchema = z.object({
  className: z.string().max(40).optional(),
  subject: z.string().max(120).optional(),
  rows: z.array(rowSchema).min(1).max(MAX_ROWS_PER_CALL),
});

export const performanceTools = {
  /** Сохранить оценки, прочитанные агентом из журнала BilimClass, в аналитику Mekty владельца задачи. */
  savePerformanceRows: async (args: Record<string, unknown>, ctx?: Ctx) => {
    if (!ctx?.userId) return { success: false, error: 'Нет пользователя сессии' };
    const parsed = argsSchema.safeParse(args);
    if (!parsed.success) {
      return { success: false, error: `Неверные строки: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}` };
    }
    try {
      const { parseTemplateObjects } = await import('@/lib/performance/import');
      const { ingestRecords, schoolIdFor } = await import('@/lib/performance/ingest');
      const { records, errors } = parseTemplateObjects(parsed.data.rows, {
        ownerId: ctx.userId,
        schoolId: await schoolIdFor(ctx.userId),
        source: 'bilimclass',
        className: parsed.data.className,
        subject: parsed.data.subject,
      });
      if (!records.length) return { success: false, error: 'Ни одна строка не распознана', errors: errors.slice(0, 10) };
      const saved = await ingestRecords(ctx.userId, records);
      return {
        success: true,
        accepted: records.length,
        ...saved,
        errors: errors.slice(0, 10),
        message: `Сохранено в аналитику: ${records.length} записей${errors.length ? `, пропущено строк: ${errors.length}` : ''}. Аналитика: /analytics`,
      };
    } catch {
      return { success: false, error: 'Не удалось сохранить оценки в аналитику' };
    }
  },
};
