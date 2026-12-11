/**
 * Общая точка записи результатов из любого источника (файл, демо, API, агент):
 * сохранить без дублей и запустить уведомление о новых пробелах.
 */
import "server-only";
import { log } from "@/lib/logger";
import { getUserSchools } from "@/lib/school";
import { getActiveSchool } from "@/lib/school/active";
import { notifyGapsAfterImport } from "./notify";
import { saveRecords, type SaveResult } from "./repo";
import type { PerformanceRecord } from "./types";

/** Школа учителя для сводки администрации; вне запроса (агент) — первая школа аккаунта. */
export async function schoolIdFor(userId: string): Promise<string | null> {
  try {
    return (await getActiveSchool(userId))?._id?.toString() ?? null;
  } catch {
    const schools = await getUserSchools(userId).catch(() => []);
    return schools[0]?._id?.toString() ?? null;
  }
}

export async function ingestRecords(ownerId: string, records: PerformanceRecord[], importId?: string): Promise<SaveResult> {
  const result = await saveRecords(ownerId, records, importId);
  void notifyGapsAfterImport(ownerId, records).catch((error) =>
    log.warn("[performance] notifyGapsAfterImport", { error: error instanceof Error ? error.message : String(error) }),
  );
  return result;
}

/** Запись без ownerId/schoolId — для ответа клиенту (предпросмотр, внешний API). */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- поля отбрасываются намеренно
export function publicRecord({ ownerId: _o, schoolId: _s, ...rest }: PerformanceRecord) {
  return rest;
}
