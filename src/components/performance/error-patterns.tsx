import Link from "next/link";
import type { ErrorPatterns, RepeatedMistake } from "@/lib/performance/error-patterns";
import { Section } from "@/components/performance/perf-ui";

/** Секция «Повторяющиеся ошибки в онлайн-ДЗ» на панели класса; без данных не рендерится. */
export function ErrorPatternsSection({
  patterns,
  refs,
  studentQuery,
  isKk,
}: {
  patterns: ErrorPatterns;
  refs: Record<string, string>;
  studentQuery: string;
  isKk: boolean;
}) {
  if (!patterns.common.length && !patterns.repeated.length) return null;
  return (
    <Section
      title={isKk ? "Онлайн-ҮТ-дағы қайталанатын қателер" : "Повторяющиеся ошибки в онлайн-ДЗ"}
      hint={isKk ? "сыныптың жартысынан көбі қателескен сұрақтар (n ≥ 3) және бірнеше тапсырмада қайталанған қателер" : "вопросы, где ошиблась половина класса и больше (n ≥ 3), и ошибки, повторившиеся в нескольких выдачах"}
    >
      {patterns.common.length > 0 && (
        <ul className="space-y-1.5">
          {patterns.common.map((c) => (
            <li key={`${c.assignmentId}:${c.taskIndex}`} className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-lg border border-line px-3 py-2 text-sm">
              <span className="min-w-0">
                <Link href={`/assignments/${c.assignmentId}`} className="hover:underline">{c.question || (isKk ? `${c.taskIndex + 1}-тапсырма` : `Задание ${c.taskIndex + 1}`)}</Link>
                {c.label && <span className="ml-2 rounded bg-muted px-1.5 text-xs text-muted-foreground">{c.label}</span>}
              </span>
              <span className="text-xs tabular-nums text-muted-foreground">
                <strong className="text-danger">{c.wrongPct}%</strong> {isKk ? "қате" : "неверно"} · n={c.n}
              </span>
            </li>
          ))}
        </ul>
      )}
      {patterns.repeated.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold text-muted-foreground">{isKk ? "Қайта қателеседі:" : "Ошибаются повторно:"}</p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {patterns.repeated.map((r) => (
              <li key={r.studentKey}>
                <Link href={`/analytics/student/${refs[r.studentKey]}${studentQuery}`} className="inline-block rounded-md bg-muted px-2 py-0.5 text-xs hover:bg-primary-soft">
                  {r.studentName} · {repeatedText(r, isKk)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}

export function repeatedText(r: RepeatedMistake, isKk: boolean): string {
  return r.topics.map((t) => `${t.label} (${t.assignments} ${isKk ? "ҮТ" : "ДЗ"})`).join(", ");
}
