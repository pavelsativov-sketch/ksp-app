/**
 * Учебный период для школьной аналитики: четверть (по умолчанию текущая) или
 * произвольный диапазон дат из search params. Чистые функции — без БД.
 *
 * Границы четвертей покрывают год без разрывов (I: сен–окт, II: ноя–дек,
 * III: янв–мар, IV: апр–авг), чтобы ни одна отметка не выпала из фильтра.
 */
export type SchoolQuarter = 1 | 2 | 3 | 4;

export interface SchoolPeriod {
  /** Номер четверти или null, если задан произвольный диапазон. */
  quarter: SchoolQuarter | null;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(value: string | undefined): value is string {
  if (!value || !DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function currentSchoolQuarter(now: Date = new Date()): SchoolQuarter {
  const month = now.getUTCMonth() + 1;
  if (month >= 9 && month <= 10) return 1;
  if (month >= 11) return 2;
  if (month <= 3) return 3;
  return 4;
}

export function schoolQuarterRange(quarter: SchoolQuarter, now: Date = new Date()): { from: string; to: string } {
  const month = now.getUTCMonth() + 1;
  const startYear = month >= 9 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  switch (quarter) {
    case 1: return { from: `${startYear}-09-01`, to: `${startYear}-10-31` };
    case 2: return { from: `${startYear}-11-01`, to: `${startYear}-12-31` };
    case 3: return { from: `${startYear + 1}-01-01`, to: `${startYear + 1}-03-31` };
    case 4: return { from: `${startYear + 1}-04-01`, to: `${startYear + 1}-08-31` };
  }
}

export function resolveSchoolPeriod(
  params: { quarter?: string; from?: string; to?: string },
  now: Date = new Date(),
): SchoolPeriod {
  const requested = ([1, 2, 3, 4] as const).find((q) => String(q) === params.quarter);
  if (!requested && isValidDate(params.from) && isValidDate(params.to)) {
    const [from, to] = params.from <= params.to ? [params.from, params.to] : [params.to, params.from];
    return { quarter: null, from, to };
  }
  const quarter = requested ?? currentSchoolQuarter(now);
  return { quarter, ...schoolQuarterRange(quarter, now) };
}
