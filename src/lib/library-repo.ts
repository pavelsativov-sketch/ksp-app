import "server-only";
import type { Db, Document } from "mongodb";
import { COL } from "@/lib/mongo";
import { getServerCache } from "@/lib/perf/ttl-cache";
import type { PlanDoc } from "@/lib/plans-repo";
import type { PlanListItem } from "@/components/ksp/plans-filter";
import { buildLibraryFilter, LIBRARY_PAGE_SIZE, type LibraryQuery } from "@/lib/library-query";

const QUERY_TIMEOUT_MS = 5000;
const LIBRARY_CACHE_TTL_MS = 30_000;

export function invalidateLibraryCache(): void {
  getServerCache().invalidatePrefix("library:");
}

export async function listLibraryPlans(
  db: Db,
  query: LibraryQuery,
  subjects: Array<{ id: string; name_ru: string }>,
) {
  const cacheKey = `library:${JSON.stringify(query)}`;
  return getServerCache().getOrLoad(cacheKey, LIBRARY_CACHE_TTL_MS, async () => {
    const collection = db.collection<PlanDoc & { likes_count?: number }>(COL.plans);
    const filter = buildLibraryFilter(query, subjects);

    // Лайки берутся из материализованного счётчика likes_count в документе плана.
    const withLikes: Document[] = [
      { $set: { likes: { $ifNull: ["$likes_count", 0] } } },
    ];

    const sort =
      query.sort === "title"
        ? { title: 1, _id: 1 }
        : query.sort === "popularity"
          ? { likes: -1, created_at: -1, _id: -1 }
          : { created_at: -1, _id: -1 };

    const makePipeline = (targetPage: number): Document[] => [
      { $match: filter },
      ...withLikes,
      { $sort: sort },
      { $skip: (targetPage - 1) * LIBRARY_PAGE_SIZE },
      { $limit: LIBRARY_PAGE_SIZE },
      {
        $project: {
          title: 1,
          grade: 1,
          subject_id: 1,
          quarter: 1,
          updated_at: 1,
          "content.topic": 1,
          likes: 1,
        },
      },
    ];

    // Запускаем countDocuments и aggregate ПАРАЛЛЕЛЬНО, экономя целый RTT к Atlas.
    const [total, initialRaw] = await Promise.all([
      collection.countDocuments(filter, { maxTimeMS: QUERY_TIMEOUT_MS }),
      collection
        .aggregate<PlanDoc & { likes: number }>(makePipeline(query.page), {
          maxTimeMS: QUERY_TIMEOUT_MS,
          allowDiskUse: true,
        })
        .toArray(),
    ]);

    const pages = Math.max(1, Math.ceil(total / LIBRARY_PAGE_SIZE));
    const page = Math.min(query.page, pages);

    // Если запросили страницу выше реального числа страниц — добираем последнюю.
    const raw =
      total === 0
        ? []
        : page !== query.page
          ? await collection
              .aggregate<PlanDoc & { likes: number }>(makePipeline(page), {
                maxTimeMS: QUERY_TIMEOUT_MS,
                allowDiskUse: true,
              })
              .toArray()
          : initialRaw;

    const subjectMap = new Map(subjects.map((s) => [s.id, s.name_ru]));
    const plans: PlanListItem[] = raw.map((p) => ({
      id: p._id?.toString() ?? "",
      title: p.title,
      grade: p.grade,
      subject_id: p.subject_id,
      subject_name: subjectMap.get(p.subject_id ?? "") ?? null,
      quarter: p.quarter,
      topic: p.content?.topic ?? null,
      likes: p.likes,
      updated_at: p.updated_at instanceof Date ? p.updated_at.toISOString() : String(p.updated_at),
    }));
    return { plans, total, page, pages };
  });
}
