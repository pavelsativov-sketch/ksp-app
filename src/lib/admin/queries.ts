import "server-only";
import type { Filter } from "mongodb";
import { COL, getDb, toObjectId } from "@/lib/mongo";
import type { UserDoc } from "@/lib/auth";
import { utcMonthWindow } from "@/lib/billing/quota";
import { limitAdmin, requireAdmin } from "./auth";

export type AdminSearchParams = Record<string, string | string[] | undefined>;
const PAGE_SIZE = 25;
const MAX_PAGE = 10000;
const options = { maxTimeMS: 10000 };
const scalar = (value: unknown) => typeof value === "string" ? value : "";
export function parseAdminQuery(input: AdminSearchParams) {
  const page = (value: unknown) => /^\d{1,5}$/.test(scalar(value)) ? Math.min(MAX_PAGE, Math.max(1, Number(value))) : 1;
  return { q: scalar(input.q).trim().slice(0, 100), page: page(input.page) };
}

export function userSearchFilter(q: string): Filter<UserDoc> {
  if (!q) return {};
  // Treat all search input as literal text, never as a Mongo operator or regex program.
  const text = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const id = toObjectId(q);
  return { $or: [{ email: text }, { full_name: text }, ...(id ? [{ _id: id }] : [])] };
}
const date = (value?: Date | null) => value instanceof Date ? value.toISOString() : null;

export async function getAdminDashboard(input: AdminSearchParams) {
  const admin = await requireAdmin();
  await limitAdmin(admin.id, "read");
  const query = parseAdminQuery(input);
  const db = await getDb();
  const now = new Date();
  const { start, end } = utcMonthWindow(now);
  const monthFilter = { createdAt: { $gte: start, $lt: end } };
  const users = db.collection<UserDoc>(COL.users);
  const filter = userSearchFilter(query.q);
  const [totalUsers, matchedUsers, usage, telemetry] = await Promise.all([
    users.countDocuments({}, options), users.countDocuments(filter, options),
    db.collection(COL.aiEvents).aggregate<{ _id: string; count: number }>([
      { $match: { ...monthFilter, kind: "slot", user_id: { $type: "string" }, task: { $in: ["generation", "image"] } } },
      { $group: { _id: "$task", count: { $sum: 1 } } },
    ], options).toArray(),
    db.collection(COL.aiEvents).aggregate<{ _id: null; requests: number; errors: number; tokens: number; avgDuration: number }>([
      { $match: { ...monthFilter, provider: { $type: "string" }, ok: { $type: "bool" } } },
      { $group: { _id: null, requests: { $sum: 1 }, errors: { $sum: { $cond: ["$ok", 0, 1] } },
        tokens: { $sum: { $add: [{ $ifNull: ["$prompt_tokens", 0] }, { $ifNull: ["$completion_tokens", 0] }] } },
        avgDuration: { $avg: "$duration_ms" } } },
    ], options).toArray(),
  ]);
  const pages = Math.max(1, Math.min(MAX_PAGE, Math.ceil(matchedUsers / PAGE_SIZE)));
  query.page = Math.min(query.page, pages);
  // Inclusion projection AND explicit DTO: password hashes and secrets never leave the server.
  const userRows = await users.find(filter, { ...options, projection: { _id: 1, email: 1, full_name: 1, created_at: 1 } })
    .sort({ created_at: -1, _id: -1 }).skip((query.page - 1) * PAGE_SIZE).limit(PAGE_SIZE).toArray();
  const perUser = userRows.length ? await db.collection(COL.aiEvents).aggregate<{ _id: { user: string; task: string }; count: number }>([
    { $match: { ...monthFilter, kind: "slot", user_id: { $in: userRows.map((u) => u._id.toHexString()) }, task: { $in: ["generation", "image"] } } },
    { $group: { _id: { user: "$user_id", task: "$task" }, count: { $sum: 1 } } },
  ], options).toArray() : [];
  const counts = new Map(perUser.map((row) => [`${row._id.user}:${row._id.task}`, row.count]));
  return {
    query, pages, matchedUsers,
    stats: { totalUsers, month: start.toISOString().slice(0, 7),
      generations: usage.find((r) => r._id === "generation")?.count ?? 0,
      images: usage.find((r) => r._id === "image")?.count ?? 0,
      requests: telemetry[0]?.requests ?? 0, errors: telemetry[0]?.errors ?? 0,
      tokens: telemetry[0]?.tokens ?? 0, avgDuration: Math.round(telemetry[0]?.avgDuration ?? 0),
    },
    users: userRows.map((u) => ({ id: u._id.toHexString(), email: u.email, name: u.full_name,
      createdAt: date(u.created_at),
      generations: counts.get(`${u._id.toHexString()}:generation`) ?? 0,
      images: counts.get(`${u._id.toHexString()}:image`) ?? 0 })),
  };
}
