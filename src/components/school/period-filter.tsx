import type { SchoolPeriod } from "@/lib/school/period";

/** GET-форма выбора периода (четверть или диапазон дат), а при необходимости класса и предмета. */
export function SchoolPeriodFilter({
  period,
  isKk,
  allowRange = true,
  classes,
  subjects,
  className = "",
  subject = "",
}: {
  period: SchoolPeriod;
  isKk: boolean;
  allowRange?: boolean;
  /** Если передан список — показываем выбор класса / предмета. */
  classes?: readonly string[];
  subjects?: readonly string[];
  className?: string;
  subject?: string;
}) {
  const field = "min-h-10 rounded-lg border border-border bg-background px-3 text-sm";
  return (
    <form method="get" className="flex flex-wrap items-end gap-2" aria-label={isKk ? "Кезең сүзгісі" : "Фильтр периода"}>
      <label className="grid gap-1 text-xs text-muted-foreground">
        {isKk ? "Тоқсан" : "Четверть"}
        <select name="quarter" defaultValue={period.quarter ? String(period.quarter) : ""} className={field}>
          {allowRange && <option value="">{isKk ? "Күндер бойынша" : "По датам"}</option>}
          {[1, 2, 3, 4].map((q) => (
            <option key={q} value={q}>{isKk ? `${q}-тоқсан` : `${q} четверть`}</option>
          ))}
        </select>
      </label>
      {allowRange && (
        <>
          <label className="grid gap-1 text-xs text-muted-foreground">
            {isKk ? "Басы" : "С"}
            <input type="date" name="from" defaultValue={period.quarter ? "" : period.from} className={field} />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            {isKk ? "Соңы" : "По"}
            <input type="date" name="to" defaultValue={period.quarter ? "" : period.to} className={field} />
          </label>
        </>
      )}
      {classes && classes.length > 0 && (
        <label className="grid gap-1 text-xs text-muted-foreground">
          {isKk ? "Сынып" : "Класс"}
          <select name="class" defaultValue={className} className={field}>
            <option value="">{isKk ? "Барлық сынып" : "Все классы"}</option>
            {classes.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      )}
      {subjects && subjects.length > 0 && (
        <label className="grid max-w-full gap-1 text-xs text-muted-foreground">
          {isKk ? "Пән" : "Предмет"}
          <select name="subject" defaultValue={subject} className={`${field} max-w-[14rem]`}>
            <option value="">{isKk ? "Барлық пән" : "Все предметы"}</option>
            {subjects.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      )}
      <button type="submit" className="min-h-10 rounded-lg border border-border px-4 text-sm font-semibold hover:bg-muted">
        {isKk ? "Көрсету" : "Показать"}
      </button>
    </form>
  );
}
