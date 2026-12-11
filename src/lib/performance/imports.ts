/**
 * Журнал загрузок оценок (performance_imports): какой файл/источник, сколько строк и ошибок,
 * согласие учителя на обработку. Записи performance_results несут import_id —
 * загрузку можно удалить целиком («Удалить этот импорт»).
 */
import { ObjectId } from "mongodb";
import { COL, getDb } from "@/lib/mongo";
import type { PerformanceSource } from "./types";

/** Версия текста согласия: при изменении формулировки — новая версия. */
export const CONSENT_VERSION = "2026-12-v1";
export const CONSENT_TEXT = {
  ru: "Я имею право загружать эти данные учеников и использую их только для обучения",
  kk: "Мен осы оқушылардың деректерін жүктеуге құқылымын және оларды тек оқыту үшін пайдаланамын",
} as const;

const MAX_LIST = 50;

interface ImportDoc {
  _id: ObjectId;
  owner_id: string;
  source: PerformanceSource;
  file_name: string | null;
  rows: number;
  records: number;
  errors: number;
  consent: { version: string; at: Date } | null;
  created_at: Date;
}

export interface ImportLogEntry {
  id: string;
  source: PerformanceSource;
  fileName: string | null;
  rows: number;
  records: number;
  errors: number;
  consentVersion: string | null;
  createdAt: string;
}

export function newImportId(): string {
  return new ObjectId().toHexString();
}

export async function logImport(
  ownerId: string,
  entry: { id: string; source: PerformanceSource; fileName?: string | null; rows: number; records: number; errors: number; consent: boolean },
): Promise<void> {
  const now = new Date();
  await (await getDb()).collection<ImportDoc>(COL.performanceImports).insertOne({
    _id: new ObjectId(entry.id),
    owner_id: ownerId,
    source: entry.source,
    file_name: entry.fileName ? entry.fileName.slice(0, 200) : null,
    rows: entry.rows,
    records: entry.records,
    errors: entry.errors,
    consent: entry.consent ? { version: CONSENT_VERSION, at: now } : null,
    created_at: now,
  });
}

export async function listImports(ownerId: string): Promise<ImportLogEntry[]> {
  const docs = await (await getDb())
    .collection<ImportDoc>(COL.performanceImports)
    .find({ owner_id: ownerId })
    .sort({ created_at: -1 })
    .limit(MAX_LIST)
    .toArray();
  return docs.map((d) => ({
    id: d._id.toHexString(),
    source: d.source,
    fileName: d.file_name,
    rows: d.rows,
    records: d.records,
    errors: d.errors,
    consentVersion: d.consent?.version ?? null,
    createdAt: d.created_at.toISOString(),
  }));
}

/** Удаляет загрузку и её записи. Записи, перезаписанные более поздней загрузкой, принадлежат уже ей. */
export async function deleteImport(ownerId: string, id: string): Promise<{ found: boolean; deletedRecords: number }> {
  if (!ObjectId.isValid(id)) return { found: false, deletedRecords: 0 };
  const db = await getDb();
  const res = await db.collection<ImportDoc>(COL.performanceImports).deleteOne({ _id: new ObjectId(id), owner_id: ownerId });
  if (!res.deletedCount) return { found: false, deletedRecords: 0 };
  const del = await db.collection(COL.performanceResults).deleteMany({ owner_id: ownerId, import_id: id });
  return { found: true, deletedRecords: del.deletedCount };
}
