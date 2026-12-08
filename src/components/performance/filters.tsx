/** Переключатели класса, предмета и периода: обычная GET-форма, работает без JS. */
import type { PerformanceFacets } from "@/lib/performance/repo";

const FIELD = "h-9 rounded-control border border-border bg-surface px-2 text-sm text-foreground";

export function AnalyticsFilters({
  facets,
  className,
  subject,
  from,
  to,
  isKk,
}: {
  facets: PerformanceFacets;
  className: string;
  subject: string;
  from?: string;
  to?: string;
  isKk: boolean;
}) {
  const subjects = facets.classes.find((c) => c.className === className)?.subjects ?? [];
  return (
    <form method="get" action="/analytics" className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        {isKk ? "Сынып" : "Класс"}
        <select name="class" defaultValue={className} className={FIELD}>
          {facets.classes.map((c) => (
            <option key={c.className} value={c.className}>{c.className} ({c.students})</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        {isKk ? "Пән" : "Предмет"}
        <select name="subject" defaultValue={subject} className={FIELD}>
          {subjects.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        {isKk ? "Бастап" : "С"}
        <input type="date" name="from" defaultValue={from} className={FIELD} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        {isKk ? "Дейін" : "По"}
        <input type="date" name="to" defaultValue={to} className={FIELD} />
      </label>
      <button type="submit" className="h-9 rounded-control bg-primary px-3 text-sm font-semibold text-white hover:bg-primary-hover">
        {isKk ? "Көрсету" : "Показать"}
      </button>
    </form>
  );
}
