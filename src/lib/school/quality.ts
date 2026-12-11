/**
 * «Качество знаний» = доля учащихся (или работ), чей результат попадает в
 * диапазон «4» и «5». На 10-балльной шкале журнала это балл ≥ 7
 * (тот же порог, что в src/lib/journal.ts), т. е. ≥ 70 % от максимума.
 * Общий хелпер для дашборда школы и анализа СОР/СОЧ.
 */
export const QUALITY_MIN_RATIO = 0.7;

/** Доля (0..1) результатов `score / max ≥ 0.7`; null, если считать не по чему. */
export function qualityShare(ratios: readonly number[]): number | null {
  const valid = ratios.filter((ratio) => Number.isFinite(ratio));
  if (valid.length === 0) return null;
  return valid.filter((ratio) => ratio >= QUALITY_MIN_RATIO - 1e-9).length / valid.length;
}
