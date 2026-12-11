"use client";
/** Тепловая карта «ученики × темы»: число в ячейке + цвет уровня; клик по ячейке — исходные оценки. */
import { useState } from "react";
import Link from "next/link";
import type { StudentMastery } from "@/lib/performance/engine";
import { EvidenceList } from "./evidence-list";
import { LEVEL_CLASS, LevelLegend, fmt, fmtPct, levelLabel, type Levels } from "./perf-ui";

export function Heatmap({
  students,
  topics,
  refs,
  studentQuery,
  isKk,
  levels,
}: {
  students: StudentMastery[];
  /** Темы в порядке изучения (по первой дате). */
  topics: string[];
  /** studentKey → непрозрачный id для URL (student-ref.ts). */
  refs: Record<string, string>;
  /** Query-строка для ссылки на страницу ученика, например «?class=7А&subject=Математика». */
  studentQuery: string;
  isKk: boolean;
  levels?: Levels;
}) {
  const [open, setOpen] = useState<{ studentKey: string; topic: string } | null>(null);
  const openStudent = open && students.find((s) => s.studentKey === open.studentKey);
  const openTopic = openStudent && openStudent.topics.find((t) => t.topic === open.topic);

  return (
    <div className="min-w-0 space-y-3">
      <LevelLegend isKk={isKk} levels={levels} />
      <div className="max-h-[560px] overflow-auto rounded-lg border border-line">
        <table className="border-separate border-spacing-0 text-xs">
          <caption className="sr-only">{isKk ? "Оқушылар мен тақырыптар бойынша меңгеру, %" : "Освоение по ученикам и темам, %"}</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 top-0 z-20 min-w-40 bg-surface px-2 py-2 text-left font-medium">
                {isKk ? "Оқушы" : "Ученик"}
              </th>
              <th scope="col" className="sticky top-0 z-10 bg-surface px-2 py-2 font-medium">{isKk ? "Барлығы" : "Итого"}</th>
              {topics.map((t) => (
                <th key={t} scope="col" className="sticky top-0 z-10 max-w-28 bg-surface px-1 py-2 align-bottom font-medium" title={t}>
                  <span className="line-clamp-3 block w-24 text-left leading-tight">{t}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {students.map((s) => {
              const byTopic = new Map(s.topics.map((t) => [t.topic, t]));
              return (
                <tr key={s.studentKey}>
                  <th scope="row" className="sticky left-0 z-10 border-t border-line bg-surface px-2 py-1 text-left font-medium">
                    <Link href={`/analytics/student/${refs[s.studentKey]}${studentQuery}`} className="hover:text-primary hover:underline">
                      {s.studentName}
                    </Link>
                  </th>
                  <td className="border-t border-line px-2 py-1 text-center font-semibold tabular-nums">{fmtPct(s.overall)}</td>
                  {topics.map((topic) => {
                    const t = byTopic.get(topic);
                    if (!t) return <td key={topic} className="border-t border-line px-1 py-1 text-center text-muted-foreground">—</td>;
                    const selected = open?.studentKey === s.studentKey && open.topic === topic;
                    return (
                      <td key={topic} className="border-t border-line p-0.5">
                        <button
                          type="button"
                          onClick={() => setOpen(selected ? null : { studentKey: s.studentKey, topic })}
                          aria-expanded={selected}
                          aria-label={`${s.studentName}, ${topic}: ${fmt(t.pct)}%, ${levelLabel(t.level, isKk, levels)}`}
                          className={`w-full rounded px-1 py-1 text-center tabular-nums ${LEVEL_CLASS[t.level]} ${selected ? "ring-2 ring-primary" : "hover:ring-1 hover:ring-border-strong"}`}
                        >
                          {Math.round(t.pct)}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {openStudent && openTopic ? (
        <div className="rounded-lg border border-border bg-muted/40 p-3" role="region" aria-live="polite">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold">
              {isKk ? "Неге бұл сан: " : "Почему эта цифра: "}
              {openStudent.studentName} · {openTopic.topic} · {fmtPct(openTopic.pct)}
            </p>
            <button type="button" onClick={() => setOpen(null)} className="text-xs text-muted-foreground hover:text-foreground">
              {isKk ? "Жабу" : "Закрыть"}
            </button>
          </div>
          <EvidenceList evidence={openTopic.evidence} isKk={isKk} levels={levels} />
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {isKk ? "Ұяшықты басыңыз — сан қандай бағалардан құралғанын көресіз." : "Нажмите на ячейку — увидите, из каких оценок сложилась цифра."}
        </p>
      )}
    </div>
  );
}
