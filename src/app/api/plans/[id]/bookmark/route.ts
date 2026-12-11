import { NextResponse } from "next/server";
import { getDb, COL, isMongoConfigured, toObjectId } from "@/lib/mongo";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimitAsync } from "@/lib/rate-limit";

export const runtime = "nodejs";

/**
 * Закладка «Избранное». В отличие от лайка она личная: никто её не видит,
 * счётчиков нет, и свой план тоже можно добавить в избранное.
 */
interface PlanBookmarkDoc {
  _id: string;
  user_id: string;
  plan_id: string;
  created_at: Date;
}

const bookmarkKey = (userId: string, planId: string) => `${userId}:${planId}`;
const NO_STORE = { "Cache-Control": "no-store" };

/** GET — есть ли план в избранном текущего пользователя. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isMongoConfigured()) return NextResponse.json({ bookmarked: false }, { headers: NO_STORE });
  const { id } = await params;
  if (!toObjectId(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Требуется вход" }, { status: 401 });
  try {
    const db = await getDb();
    const doc = await db.collection<PlanBookmarkDoc>(COL.planBookmarks).findOne({ _id: bookmarkKey(user.id, id) }, { projection: { _id: 1 } });
    return NextResponse.json({ bookmarked: Boolean(doc) }, { headers: NO_STORE });
  } catch (err) {
    console.error("[plans/bookmark] GET не удался", err);
    return NextResponse.json({ error: "Не удалось загрузить избранное" }, { status: 500 });
  }
}

/** POST — добавить в избранное или убрать оттуда. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isMongoConfigured()) return NextResponse.json({ error: "Not configured" }, { status: 500 });
  const { id } = await params;
  const oid = toObjectId(id);
  if (!oid) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Требуется вход" }, { status: 401 });

  const rl = await checkRateLimitAsync(`bookmark:${user.id}`, 60, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "Слишком часто" }, { status: 429 });

  try {
    const db = await getDb();
    const plan = await db.collection(COL.plans).findOne({ _id: oid }, { projection: { owner_id: 1, visibility: 1, moderation_hidden: 1 } });
    if (!plan) return NextResponse.json({ error: "План не найден" }, { status: 404 });
    const own = plan.owner_id === user.id;
    // Чужой закрытый или скрытый модерацией план недоступен — и в избранное тоже.
    if (!own && (plan.visibility === "private" || plan.moderation_hidden === true)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const bookmarks = db.collection<PlanBookmarkDoc>(COL.planBookmarks);
    const key = bookmarkKey(user.id, id);
    const removed = await bookmarks.deleteOne({ _id: key });
    if (removed.deletedCount > 0) return NextResponse.json({ bookmarked: false });
    await bookmarks.updateOne(
      { _id: key },
      { $setOnInsert: { user_id: user.id, plan_id: id, created_at: new Date() } },
      { upsert: true },
    );
    return NextResponse.json({ bookmarked: true });
  } catch (err) {
    console.error("[plans/bookmark] POST не удался", err);
    return NextResponse.json({ error: "Не удалось обновить избранное. Попробуйте позже." }, { status: 500 });
  }
}
