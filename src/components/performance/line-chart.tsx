/** Линейный график процента освоения по неделям, ручной SVG с порогами пробела/внимания (по умолчанию 50/70). */
import type { TrendPoint } from "@/lib/performance/engine";
import { MASTERY } from "@/lib/performance/types";
import { fmt, fmtDay } from "./perf-ui";

export interface ChartSeries {
  label: string;
  points: TrendPoint[];
  /** Основная линия — сплошная цветная, остальные — пунктир для сравнения. */
  primary?: boolean;
}

const W = 640;
const H = 220;
const PAD = { left: 40, right: 12, top: 10, bottom: 34 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;
const y = (pct: number) => PAD.top + PLOT_H * (1 - Math.max(0, Math.min(100, pct)) / 100);

export function LineChart({ series, ariaLabel, isKk, levels = MASTERY }: { series: ChartSeries[]; ariaLabel: string; isKk: boolean; levels?: { gap: number; attention: number } }) {
  const weeks = [...new Set(series.flatMap((s) => s.points.map((p) => p.week)))].sort();
  if (weeks.length < 2) {
    return <p className="py-6 text-center text-sm text-muted-foreground">{isKk ? "Динамика үшін кемінде екі апта керек." : "Для динамики нужно хотя бы две недели данных."}</p>;
  }
  const x = (week: string) => PAD.left + (PLOT_W * weeks.indexOf(week)) / (weeks.length - 1);
  const labelEvery = Math.ceil(weeks.length / 8);

  return (
    <figure className="min-w-0">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} className="h-auto w-full">
        <rect x={PAD.left} y={y(levels.gap)} width={PLOT_W} height={y(0) - y(levels.gap)} fill="var(--danger-soft)" />
        <rect x={PAD.left} y={y(levels.attention)} width={PLOT_W} height={y(levels.gap) - y(levels.attention)} fill="var(--warning-soft)" />
        {[0, levels.gap, levels.attention, 100].map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={1} />
            <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end" fontSize={11} fill="var(--muted-foreground)">{v}%</text>
          </g>
        ))}
        {weeks.map((w, i) =>
          i % labelEvery === 0 || i === weeks.length - 1 ? (
            <text key={w} x={x(w)} y={H - PAD.bottom + 16} textAnchor="middle" fontSize={11} fill="var(--muted-foreground)">{fmtDay(w)}</text>
          ) : null,
        )}
        <text x={PAD.left + PLOT_W / 2} y={H - 2} textAnchor="middle" fontSize={11} fill="var(--muted-foreground)">
          {isKk ? "апта (дүйсенбі)" : "неделя (понедельник)"}
        </text>
        {series.map((s) => {
          const pts = s.points.filter((p) => weeks.includes(p.week));
          const color = s.primary ? "var(--ink)" : "var(--border-strong)";
          return (
            <g key={s.label}>
              <polyline
                points={pts.map((p) => `${x(p.week)},${y(p.pct)}`).join(" ")}
                fill="none"
                stroke={color}
                strokeWidth={s.primary ? 2.5 : 2}
                strokeDasharray={s.primary ? undefined : "5 4"}
                strokeLinejoin="round"
              />
              {pts.map((p) => (
                <circle key={p.week} cx={x(p.week)} cy={y(p.pct)} r={s.primary ? 3.5 : 2.5} fill={color}>
                  <title>{`${s.label}, ${fmtDay(p.week)}: ${fmt(p.pct)}%`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {series.map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1.5">
            <svg width="18" height="6" aria-hidden="true">
              <line x1="0" x2="18" y1="3" y2="3" stroke={s.primary ? "var(--ink)" : "var(--border-strong)"} strokeWidth="2.5" strokeDasharray={s.primary ? undefined : "4 3"} />
            </svg>
            {s.label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-danger-soft" /> {isKk ? `< ${levels.gap}% олқылық` : `< ${levels.gap}% пробел`}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-warning-soft" /> {isKk ? `${levels.gap}–${levels.attention}% назар` : `${levels.gap}–${levels.attention}% внимание`}</span>
      </figcaption>
    </figure>
  );
}

/** Короткое текстовое описание тренда для aria-label и подписи. */
export function trendSummary(points: TrendPoint[], slopePerWeek: number, isKk: boolean): string {
  if (points.length < 2) return isKk ? "Деректер аз" : "Мало данных";
  const first = points[0]!.pct;
  const last = points[points.length - 1]!.pct;
  const sign = slopePerWeek > 0 ? "+" : slopePerWeek < 0 ? "−" : "";
  const slope = `${sign}${fmt(Math.abs(slopePerWeek))}`;
  return isKk
    ? `${points.length} апта: ${fmt(first)}% → ${fmt(last)}%, үрдіс ${slope} п.т./апта`
    : `${points.length} нед.: ${fmt(first)}% → ${fmt(last)}%, тренд ${slope} п.п./нед`;
}
