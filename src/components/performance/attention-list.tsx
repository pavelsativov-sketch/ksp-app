/** «Требует внимания»: только факты (снижение, пробелы, пропуски), без ярлыков о ребёнке. */
import Link from "next/link";
import type { AttentionItem, AttentionReason } from "@/lib/performance/engine";
import { fmt, fmtSigned } from "./perf-ui";

const MAX_GAP_TOPICS = 3;

export function reasonText(r: AttentionReason, isKk: boolean): string {
  if (r.kind === "decline") {
    return isKk
      ? `төмендеу ${fmtSigned(r.slopePerWeek)} п.т./апта, ${r.weeks} аптада (${fmtSigned(r.deltaPct)} п.т.)`
      : `снижение ${fmtSigned(r.slopePerWeek)} п.п./нед за ${r.weeks} нед. (${fmtSigned(r.deltaPct)} п.п.)`;
  }
  if (r.kind === "gaps") {
    const shown = r.topics.slice(0, MAX_GAP_TOPICS).map((t) => `${t.topic} ${fmt(t.pct)}%`).join(", ");
    const more = r.topics.length - MAX_GAP_TOPICS;
    return `${isKk ? "олқылықтар" : "пробелы"}: ${shown}${more > 0 ? (isKk ? ` және тағы ${more}` : ` и ещё ${more}`) : ""}`;
  }
  return isKk ? `себепсіз қалдырулар: ${r.count}` : `пропуски без уважительной причины: ${r.count}`;
}

const REASON_CLASS: Record<AttentionReason["kind"], string> = {
  decline: "bg-warning-soft text-warning",
  gaps: "bg-danger-soft text-danger",
  absences: "bg-muted text-muted-foreground",
};

export function AttentionList({ items, refs, studentQuery, isKk }: { items: AttentionItem[]; refs: Record<string, string>; studentQuery: string; isKk: boolean }) {
  if (!items.length) {
    return <p className="text-sm text-muted-foreground">{isKk ? "Төмендеу, олқылық не қалдыру белгілері жоқ." : "Признаков снижения, пробелов или пропусков не найдено."}</p>;
  }
  return (
    <ul className="divide-y divide-line">
      {items.map((it) => (
        <li key={it.studentKey} className="py-2 first:pt-0 last:pb-0">
          <Link href={`/analytics/student/${refs[it.studentKey]}${studentQuery}`} className="text-sm font-semibold hover:text-primary hover:underline">
            {it.studentName}
          </Link>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {it.reasons.map((r) => (
              <span key={r.kind} className={`rounded-md px-2 py-0.5 text-xs ${REASON_CLASS[r.kind]}`}>{reasonText(r, isKk)}</span>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}
