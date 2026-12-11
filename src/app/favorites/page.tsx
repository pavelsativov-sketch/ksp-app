import Link from "next/link";
import { redirect } from "next/navigation";
import { Bookmark, Heart } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getDb, COL, isMongoConfigured, toObjectId } from "@/lib/mongo";
import type { PlanDoc } from "@/lib/plans-repo";
import { getDict } from "@/lib/i18n/server";
import { appCopy } from "@/components/app/copy";
import { FavoriteButton } from "@/components/ksp/favorite-button";

export const dynamic = "force-dynamic";

const LIMIT = 200;
const COPY = {
  ru: { lead: "Планы, которые вы добавили в избранное, и те, что отметили лайком в библиотеке.", liked: "Понравилось (лайк)", loadError: "Не удалось загрузить избранное. Обновите страницу через минуту.", empty: "Добавляйте планы кнопкой «В избранное» на странице плана или в библиотеке — они появятся здесь." },
  kk: { lead: "Таңдаулыға қосқан және кітапханада ұнатқан жоспарларыңыз.", liked: "Ұнады (ұнату)", loadError: "Таңдаулыларды жүктеу мүмкін болмады. Бір минуттан соң бетті жаңартыңыз.", empty: "Жоспар бетінде немесе кітапханада «Таңдаулыға» батырмасымен қосыңыз — олар осында шығады." },
};

type Row = { id: string; title: string; grade: number; bookmarked: boolean };

/** Закладки и лайки пользователя. Лайки остаются для совместимости: раньше «Избранное» строилось только на них. */
async function loadFavorites(userId: string): Promise<Row[]> {
  const db = await getDb();
  const [marks, likes] = await Promise.all([
    db.collection(COL.planBookmarks).find({ user_id: userId }, { projection: { plan_id: 1 } }).sort({ created_at: -1 }).limit(LIMIT).toArray(),
    db.collection(COL.planLikes).find({ user_id: userId }, { projection: { plan_id: 1 } }).sort({ createdAt: -1 }).limit(LIMIT).toArray(),
  ]);
  const markIds = marks.map((m) => String(m.plan_id));
  const order = [...new Set([...markIds, ...likes.map((l) => String(l.plan_id))])];
  const oids = order.map(toObjectId).filter((id) => id !== null);
  if (oids.length === 0) return [];
  const plans = await db.collection<PlanDoc>(COL.plans).find(
    // Чужой план, ставший закрытым или скрытым модерацией, из избранного пропадает; свой виден всегда.
    { _id: { $in: oids }, $or: [{ owner_id: userId }, { visibility: { $ne: "private" }, moderation_hidden: { $ne: true } }] },
    { projection: { title: 1, grade: 1, "content.topic": 1 } },
  ).toArray();
  const byId = new Map(plans.map((p) => [String(p._id), p]));
  const marked = new Set(markIds);
  return order.flatMap((id) => {
    const plan = byId.get(id);
    return plan ? [{ id, title: plan.content?.topic || plan.title, grade: plan.grade, bookmarked: marked.has(id) }] : [];
  });
}

export default async function FavoritesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/favorites");
  const { locale } = await getDict();
  const c = appCopy(locale);
  const f = COPY[locale];

  const rows = isMongoConfigured()
    ? await loadFavorites(user.id).catch((error: unknown) => {
        console.error("Favorites load failed", error);
        return null;
      })
    : [];

  return (
    <div className="mx-auto max-w-[1000px] space-y-6 px-4 py-6 md:px-6">
      <header>
        <h1 className="text-4xl font-extrabold tracking-tight">{c.favoritesPage}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{f.lead}</p>
      </header>
      {rows === null ? (
        <p role="alert" className="rounded-xl border border-danger/40 bg-danger-soft px-4 py-3 text-sm text-danger">{f.loadError}</p>
      ) : rows.length === 0 ? (
        <div className="rounded-card border border-dashed border-border-strong bg-surface p-8 text-center">
          <Bookmark aria-hidden="true" className="mx-auto size-8 text-primary" />
          <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">{f.empty}</p>
          <Link href="/library" className="mt-3 inline-block text-sm font-bold text-primary">{c.nav.library}</Link>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {rows.map((plan) => (
            <li key={plan.id} className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4 shadow-card">
              <Link href={`/plans/${plan.id}`} className="block hover:text-primary">
                <span className="block font-bold">{plan.title}</span>
                <span className="text-sm text-muted-foreground">{plan.grade} {c.grade}</span>
              </Link>
              <div className="mt-auto flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {plan.bookmarked
                  ? <FavoriteButton planId={plan.id} initiallyBookmarked />
                  : <><span className="inline-flex items-center gap-1"><Heart aria-hidden="true" className="size-3.5" /> {f.liked}</span><FavoriteButton planId={plan.id} initiallyBookmarked={false} /></>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
