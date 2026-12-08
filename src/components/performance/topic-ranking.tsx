/** Рейтинг тем: от самой трудной к самой лёгкой, с долей учеников ниже 50%. */
import type { TopicStat } from "@/lib/performance/engine";
import { MASTERY } from "@/lib/performance/types";
import { LEVEL_BAR, fmt, fmtPct, type Levels } from "./perf-ui";

/** Тема «проседает у большинства», если ниже порога пробела у половины класса и больше. */
const MAJORITY_SHARE = 50;

export function TopicRanking({ topics, isKk, levels = MASTERY }: { topics: TopicStat[]; isKk: boolean; levels?: Levels }) {
  if (!topics.length) return <p className="text-sm text-muted-foreground">{isKk ? "Тақырыптар жоқ" : "Тем нет"}</p>;
  return (
    <ol className="space-y-2">
      {topics.map((t) => {
        const majority = t.shareBelowGap >= MAJORITY_SHARE;
        return (
          <li key={t.topic} className={`rounded-lg border px-3 py-2 ${majority ? "border-danger/40 bg-danger-soft/40" : "border-line"}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <span className="min-w-0 text-sm font-medium">{t.topic}</span>
              <span className="text-sm font-semibold tabular-nums">{fmtPct(t.avgPct)}</span>
            </div>
            <div className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div className={`h-full rounded-full ${LEVEL_BAR[t.level]}`} style={{ width: `${Math.max(2, t.avgPct)}%` }} />
              <div className="absolute inset-y-0 w-px bg-foreground/40" style={{ left: `${levels.gap}%` }} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {isKk
                ? `${t.studentsTotal} оқушының ${t.studentsBelowGap}-інде ${levels.gap}%-дан төмен (${fmt(t.shareBelowGap)}%)`
                : `у ${t.studentsBelowGap} из ${t.studentsTotal} учеников ниже ${levels.gap}% (${fmt(t.shareBelowGap)}%)`}
              {majority && (
                <strong className="ml-2 font-semibold text-danger">
                  {isKk ? "· көпшілігі меңгермеген — сыныппен қайталауға тұрарлық" : "· не освоили большинство — стоит повторить всем классом"}
                </strong>
              )}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
