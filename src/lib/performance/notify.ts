import { createHash } from "node:crypto";
import { enqueueNotifications } from "@/lib/notifications";
import { topicRanking } from "./engine";
import type { PerformanceRecord } from "./types";

export interface GapNotice {
  className: string;
  subject: string;
  topic: string;
  studentsBelowGap: number;
  avgPct: number;
  href: string;
}

/** Одна сводка на класс × предмет: самая массовая тема с пробелом (ниже 50%). */
export function gapNotices(records: PerformanceRecord[]): GapNotice[] {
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
    const worst = topicRanking(rs)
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

/**
 * После загрузки оценок — уведомление учителю о пробелах, по одному на класс × предмет.
 * Текст: класс, предмет, тема, число учеников и средний % по теме — без имён и личных баллов
 * (правило notifications.ts); кто именно — по ссылке.
 * Никогда не бросает: загрузка уже сохранена, уведомление — best effort.
 */
export async function notifyGapsAfterImport(ownerId: string, records: PerformanceRecord[]): Promise<void> {
  try {
    const notices = gapNotices(records);
    if (!notices.length) return;
    await enqueueNotifications(
      notices.map((n) => ({
        user_id: ownerId,
        kind: "performance_gap" as const,
        href: n.href,
        params: { className: n.className, subject: n.subject, topic: n.topic, students: n.studentsBelowGap, avgPct: Math.round(n.avgPct) },
        dedupe_key: `performance_gap:${createHash("sha256")
          .update([n.className, n.subject, n.topic, n.studentsBelowGap, n.avgPct].join("\u0001"))
          .digest("hex")
          .slice(0, 24)}`,
      })),
    );
  } catch (error) {
    console.error("[performance] gap notification failed:", error instanceof Error ? error.message : error);
  }
}
