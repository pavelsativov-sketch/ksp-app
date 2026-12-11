/** Общие мелочи панели успеваемости: формат чисел (запятая), цвета уровней, подписи. */
import type { MasteryLevel, PerformanceKind, PerformanceSource, Thresholds } from "@/lib/performance/types";
import { MASTERY } from "@/lib/performance/types";

const NUM = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });

export const fmt = (n: number) => NUM.format(n);
export const fmtPct = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${NUM.format(n)}%`);
/** Со знаком: «−3,1» / «+2». */
export const fmtSigned = (n: number) => (n > 0 ? `+${NUM.format(n)}` : n < 0 ? `−${NUM.format(-n)}` : "0");
/** YYYY-MM-DD → ДД.ММ */
export const fmtDay = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

/** Фон и текст ячейки по уровню; цвет всегда дублируется числом и легендой. */
export const LEVEL_CLASS: Record<MasteryLevel, string> = {
  gap: "bg-danger-soft text-danger",
  attention: "bg-warning-soft text-warning",
  ok: "bg-primary-soft text-foreground",
  strong: "bg-success-soft text-success",
};

export const LEVEL_BAR: Record<MasteryLevel, string> = {
  gap: "bg-danger",
  attention: "bg-warning",
  ok: "bg-primary",
  strong: "bg-success",
};

/** Пороги уровней для подписей и подсветки (настройки учителя, по умолчанию MASTERY). */
export type Levels = Pick<Thresholds, "gap" | "attention" | "strong">;

export function levelLabel(level: MasteryLevel, isKk: boolean, m: Levels = MASTERY): string {
  const ru = { gap: `пробел (< ${m.gap}%)`, attention: `внимание (${m.gap}–${m.attention - 1}%)`, ok: `норма (${m.attention}–${m.strong - 1}%)`, strong: `сильно (≥ ${m.strong}%)` };
  const kk = { gap: `олқылық (< ${m.gap}%)`, attention: `назар (${m.gap}–${m.attention - 1}%)`, ok: `қалыпты (${m.attention}–${m.strong - 1}%)`, strong: `жақсы (≥ ${m.strong}%)` };
  return (isKk ? kk : ru)[level];
}

export function LevelLegend({ isKk, levels }: { isKk: boolean; levels?: Levels }) {
  const order: MasteryLevel[] = ["gap", "attention", "ok", "strong"];
  return (
    <ul className="flex flex-wrap gap-2 text-xs" aria-label={isKk ? "Түстер белгісі" : "Легенда цветов"}>
      {order.map((l) => (
        <li key={l} className={`rounded-md px-2 py-0.5 ${LEVEL_CLASS[l]}`}>{levelLabel(l, isKk, levels)}</li>
      ))}
    </ul>
  );
}

export function kindLabel(kind: PerformanceKind, isKk: boolean): string {
  const ru: Record<PerformanceKind, string> = { current: "текущая", sor: "СОР", soch: "СОЧ", test: "тест", homework: "ДЗ", attendance: "посещаемость" };
  const kk: Record<PerformanceKind, string> = { current: "ағымдағы", sor: "БЖБ", soch: "ТЖБ", test: "тест", homework: "ҮТ", attendance: "қатысу" };
  return (isKk ? kk : ru)[kind];
}

export function sourceLabel(source: PerformanceSource, isKk: boolean): string {
  const ru: Record<PerformanceSource, string> = { excel: "Excel/CSV", bilimclass: "BilimClass", assignment: "ДЗ Mekty", offline: "Офлайн HTML", api: "API", demo: "демо", manual: "вручную", quiz: "Live-квиз" };
  const kk: Record<PerformanceSource, string> = { excel: "Excel/CSV", bilimclass: "BilimClass", assignment: "Mekty ҮТ", offline: "Офлайн HTML", api: "API", demo: "демо", manual: "қолмен", quiz: "Live-квиз" };
  return (isKk ? kk : ru)[source];
}

/** Заголовок секции в едином стиле карточек кабинета. */
export function Section({ title, hint, action, children, id }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="min-w-0 rounded-card border border-border bg-surface p-4 shadow-card md:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
