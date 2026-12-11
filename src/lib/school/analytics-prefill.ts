import type { PerformanceRecord } from "@/lib/performance/types";

/**
 * Готовые данные из «Аналитики успеваемости» для школьных генераторов
 * (анализ СОР/СОЧ, ИОМ). Только баллы и темы — без ФИО: эти данные уходят к ИИ.
 */
export interface SorWork {
  id: string;
  kind: "sor" | "soch" | "all";
  date: string;
  topic: string;
  maxScore: number;
  /** Баллы учеников (по одному на ученика) в шкале maxScore. */
  scores: number[];
}

const MAX_WORKS = 20;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Баллы одной работы: «сырые», если у всех один максимум, иначе проценты освоения. */
function workScores(records: PerformanceRecord[]): { maxScore: number; scores: number[] } {
  const byStudent = new Map<string, PerformanceRecord>();
  for (const r of records) byStudent.set(r.studentKey, r);
  const list = [...byStudent.values()];
  const max = list[0]?.maxScore ?? null;
  const raw = max !== null && max > 0 && list.every((r) => r.maxScore === max && typeof r.rawScore === "number");
  return raw
    ? { maxScore: max, scores: list.map((r) => round1(r.rawScore as number)) }
    : { maxScore: 100, scores: list.map((r) => round1(r.scorePct ?? 0)) };
}

/**
 * СОР/СОЧ класса по предмету: работа = вид + дата + тема. Последней строкой —
 * средний процент каждого ученика за период (если суммативных работ не загружали).
 */
export function sorWorksFrom(records: readonly PerformanceRecord[]): SorWork[] {
  const scored = records.filter((r) => r.scorePct !== null && Number.isFinite(r.scorePct));
  const groups = new Map<string, PerformanceRecord[]>();
  for (const r of scored) {
    if (r.kind !== "sor" && r.kind !== "soch") continue;
    const id = `${r.kind}|${r.date}|${r.topic}`;
    groups.set(id, [...(groups.get(id) ?? []), r]);
  }
  const works: SorWork[] = [...groups.entries()]
    .map(([id, rs]) => ({ id, kind: rs[0]!.kind as "sor" | "soch", date: rs[0]!.date, topic: rs[0]!.topic, ...workScores(rs) }))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_WORKS);

  const perStudent = new Map<string, number[]>();
  for (const r of scored) perStudent.set(r.studentKey, [...(perStudent.get(r.studentKey) ?? []), r.scorePct as number]);
  if (perStudent.size > 0) {
    const dates = scored.map((r) => r.date).sort();
    works.push({
      id: "all",
      kind: "all",
      date: dates[dates.length - 1] ?? "",
      topic: "",
      maxScore: 100,
      scores: [...perStudent.values()].map((v) => round1(v.reduce((s, x) => s + x, 0) / v.length)),
    });
  }
  return works;
}
