import { createHash } from "node:crypto";
import { enqueueNotifications } from "@/lib/notifications";
import { topicRanking } from "./engine";
import { listRecords } from "./repo";
import { getThresholds } from "./settings";
import { DEFAULT_THRESHOLDS, type PerformanceRecord, type Thresholds } from "./types";

export interface GapNotice {
  className: string;
  subject: string;
  topic: string;
  studentsBelowGap: number;
  avgPct: number;
  href: string;
}

/** Одна сводка на класс × предмет: самая массовая тема с пробелом (ниже порога «пробел»). */
export function gapNotices(records: PerformanceRecord[], th: Thresholds = DEFAULT_THRESHOLDS): GapNotice[] {
  const pairs = new Map<string, PerformanceRecord[]>();
  for (const r of records) {
    const key = `${r.className}\u0001${r.subject}`;
    const bucket = pairs.get(key);
    if (bucket) bucket.push(r);
    else pairs.set(key, [r]);
  }
  const out: GapNotice[] = [];
  for (const [key, rs] of pairs) {
    const [className, subject] = key.split("\u0001") as [string, string];
    const worst = topicRanking(rs, th)
      .filter((t) => t.studentsBelowGap > 0)
      .sort((a, b) => b.studentsBelowGap - a.studentsBelowGap || a.avgPct - b.avgPct)[0];
    if (!worst) continue;
    const params = new URLSearchParams({ class: className, subject });
    out.push({
      className,
      subject,
      topic: worst.topic,
      studentsBelowGap: worst.studentsBelowGap,
      avgPct: worst.avgPct,
      href: `/analytics?${params.toString()}`,
    });
  }
  return out;
}

/** Пары «класс × предмет», затронутые загрузкой: пробелы считаем по всем записям пары, не только по пачке. */
async function classRecordsFor(ownerId: string, batch: PerformanceRecord[]): Promise<PerformanceRecord[]> {
  const pairs = new Map(batch.map((r) => [`${r.className}\u0001${r.subject}`, { className: r.className, subject: r.subject }]));
  const all = await Promise.all([...pairs.values()].map((f) => listRecords(ownerId, f)));
  return all.flat();
}

/** Ключ уведомления: класс × предмет × тема × день — то же самое за день не повторяется, даже если сдвинулся средний %. */
export function gapDedupeKey(n: Pick<GapNotice, "className" | "subject" | "topic">, day: string): string {
  return `performance_gap:${createHash("sha256").update([n.className, n.subject, n.topic, day].join("\u0001")).digest("hex").slice(0, 24)}`;
}

/**
 * После загрузки оценок — уведомление учителю о пробелах, по одному на класс × предмет.
 * Текст: класс, предмет, тема, число учеников и средний % по теме — без имён и личных баллов
 * (правило notifications.ts); кто именно — по ссылке. Пороги — из настроек учителя.
 * Никогда не бросает: загрузка уже сохранена, уведомление — best effort.
 */
export async function notifyGapsAfterImport(ownerId: string, records: PerformanceRecord[]): Promise<void> {
  try {
    if (!records.length) return;
    const [all, th] = await Promise.all([classRecordsFor(ownerId, records), getThresholds(ownerId)]);
    const notices = gapNotices(all.length ? all : records, th);
    if (!notices.length) return;
    const day = new Date().toISOString().slice(0, 10);
    await enqueueNotifications(
      notices.map((n) => ({
        user_id: ownerId,
        kind: "performance_gap" as const,
        href: n.href,
        params: { className: n.className, subject: n.subject, topic: n.topic, students: n.studentsBelowGap, avgPct: Math.round(n.avgPct) },
        dedupe_key: gapDedupeKey(n, day),
      })),
    );
  } catch (error) {
    console.error("[performance] gap notification failed:", error instanceof Error ? error.message : error);
  }
}
