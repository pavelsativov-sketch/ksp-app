/**
 * Ключи интеграции электронного журнала с аналитикой Mekty.
 * Ключ показывается учителю один раз; в базе хранится только sha256 и префикс.
 */
import { createHash, randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { COL, getDb } from "@/lib/mongo";

const KEY_PREFIX = "mk_perf_";
/** Сколько активных ключей может держать один учитель. */
export const MAX_KEYS_PER_OWNER = 10;

interface ApiKeyDoc {
  _id?: ObjectId;
  owner_id: string;
  label: string;
  key_hash: string;
  prefix: string;
  created_at: Date;
  last_used_at: Date | null;
}

export interface ApiKeyInfo {
  id: string;
  label: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export const hashApiKey = (key: string) => createHash("sha256").update(key).digest("hex");

const toInfo = (d: ApiKeyDoc): ApiKeyInfo => ({
  id: String(d._id),
  label: d.label,
  prefix: d.prefix,
  createdAt: d.created_at.toISOString(),
  lastUsedAt: d.last_used_at?.toISOString() ?? null,
});

async function col() {
  return (await getDb()).collection<ApiKeyDoc>(COL.performanceApiKeys);
}

export async function listApiKeys(ownerId: string): Promise<ApiKeyInfo[]> {
  const docs = await (await col()).find({ owner_id: ownerId }).sort({ created_at: -1 }).limit(MAX_KEYS_PER_OWNER).toArray();
  return docs.map(toInfo);
}

/** Создаёт ключ; null — достигнут лимит ключей. */
export async function createApiKey(ownerId: string, label: string): Promise<{ key: string; info: ApiKeyInfo } | null> {
  const c = await col();
  if ((await c.countDocuments({ owner_id: ownerId })) >= MAX_KEYS_PER_OWNER) return null;
  const key = KEY_PREFIX + randomBytes(24).toString("base64url");
  const doc: ApiKeyDoc = {
    owner_id: ownerId,
    label: label.trim().slice(0, 80) || "Электронный журнал",
    key_hash: hashApiKey(key),
    prefix: key.slice(0, KEY_PREFIX.length + 4),
    created_at: new Date(),
    last_used_at: null,
  };
  const res = await c.insertOne(doc);
  return { key, info: toInfo({ ...doc, _id: res.insertedId }) };
}

export async function revokeApiKey(ownerId: string, id: string): Promise<boolean> {
  if (!ObjectId.isValid(id)) return false;
  const res = await (await col()).deleteOne({ _id: new ObjectId(id), owner_id: ownerId });
  return res.deletedCount === 1;
}

/** «Отозвать все API-ключи» учителя; возвращает число удалённых. */
export async function revokeAllApiKeys(ownerId: string): Promise<number> {
  return (await (await col()).deleteMany({ owner_id: ownerId })).deletedCount;
}

/** Bearer-ключ → владелец (и отметка последнего использования). */
export async function resolveApiKey(key: string): Promise<{ ownerId: string; keyId: string } | null> {
  if (!key.startsWith(KEY_PREFIX) || key.length > 200) return null;
  const doc = await (await col()).findOneAndUpdate(
    { key_hash: hashApiKey(key) },
    { $set: { last_used_at: new Date() } },
    { returnDocument: "after" },
  );
  return doc ? { ownerId: doc.owner_id, keyId: String(doc._id) } : null;
}
