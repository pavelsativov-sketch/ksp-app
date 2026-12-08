/** «Почему эта цифра»: исходные оценки, из которых посчитан процент. */
import type { Evidence } from "@/lib/performance/engine";
import { masteryLevel } from "@/lib/performance/types";
import { LEVEL_CLASS, fmtPct, kindLabel, sourceLabel, type Levels } from "./perf-ui";

export function EvidenceList({ evidence, isKk, levels }: { evidence: Evidence[]; isKk: boolean; levels?: Levels }) {
  if (!evidence.length) return <p className="text-xs text-muted-foreground">{isKk ? "Бағалар жоқ" : "Оценок нет"}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <caption className="sr-only">{isKk ? "Бастапқы бағалар" : "Исходные оценки"}</caption>
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="py-1 pr-3 font-medium">{isKk ? "Күні" : "Дата"}</th>
            <th className="py-1 pr-3 font-medium">{isKk ? "Жұмыс түрі" : "Вид работы"}</th>
            <th className="py-1 pr-3 font-medium">%</th>
            <th className="py-1 font-medium">{isKk ? "Дереккөз" : "Источник"}</th>
          </tr>
        </thead>
        <tbody>
          {evidence.map((e, i) => (
            <tr key={`${e.date}-${i}`} className="border-t border-line">
              <td className="py-1 pr-3 tabular-nums">{e.date.split("-").reverse().join(".")}</td>
              <td className="py-1 pr-3">{kindLabel(e.kind, isKk)}</td>
              <td className="py-1 pr-3">
                <span className={`rounded px-1.5 tabular-nums ${LEVEL_CLASS[masteryLevel(e.scorePct, levels)]}`}>{fmtPct(e.scorePct)}</span>
              </td>
              <td className="py-1 text-muted-foreground">
                {sourceLabel(e.source, isKk)}
                {e.sourceRef ? ` · ${e.sourceRef}` : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-[11px] text-muted-foreground">
        {isKk ? "Салмақты орташа: ТЖБ ×3, БЖБ ×2, тест ×1,5, қалғаны ×1." : "Взвешенное среднее: СОЧ ×3, СОР ×2, тест ×1,5, остальное ×1."}
      </p>
    </div>
  );
}
