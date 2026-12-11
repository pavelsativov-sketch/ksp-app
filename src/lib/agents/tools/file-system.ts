import { getWorkspaceRuntime } from '@/lib/workspace/runtime';

export const fileSystemTools = {
  writeFile: async ({ filename, content }: { filename: string; content: string }, ctx?: { taskId?: string; userId?: string }) => {
    if (typeof filename !== 'string' || typeof content !== 'string' || content.length > 200_000) {
      return { success: false, error: 'Filename or content missing/too large' };
    }
    try {
      if (!ctx?.userId) throw new Error('Нет пользователя сессии');
      const runtime = await getWorkspaceRuntime(ctx.userId);
      await runtime.writeFile(filename, content);
      return { success: true, message: `Файл ${filename} сохранён в изолированной рабочей среде` };
    } catch (e) {
      return { success: false, error: e instanceof Error ? e.message : 'write failed' };
    }
  },
  readFile: async ({ filename }: { filename: string }, ctx?: { taskId?: string; userId?: string }) => {
    try {
      if (!ctx?.userId) throw new Error('Нет пользователя сессии');
      const runtime = await getWorkspaceRuntime(ctx.userId);
      const content = await runtime.readFile(filename);
      const truncated = content.length > 3000;
      return { success: true, content: content.slice(0, 3000), ...(truncated ? { truncated: true, totalChars: content.length } : {}) };
    } catch (e) {
      return { success: false, error: e instanceof Error ? e.message : 'read failed' };
    }
  },
  listFiles: async ({}: Record<string, never>, ctx?: { taskId?: string; userId?: string }) => {
    try {
      if (!ctx?.userId) throw new Error('Нет пользователя сессии');
      const runtime = await getWorkspaceRuntime(ctx.userId);
      const files = (await runtime.listFiles()).map((file) => file.name);
      return { success: true, files: files.slice(0, 100) };
    } catch (e) {
      return { success: false, error: e instanceof Error ? e.message : 'list failed' };
    }
  },
};
