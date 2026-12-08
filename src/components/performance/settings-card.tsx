"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { DeclineSensitivity, PerformanceSettings } from "@/lib/performance/settings";

const COPY = {
  ru: {
    title: "Настройки анализа",
    note: "Пороги меняют только подсветку и группировку (пробелы, «требует внимания», мини-группы), но не оценки.",
    gap: "Пробел, ниже %", attention: "Внимание, ниже %", decline: "Чувствительность к снижению",
    sens: { low: "низкая (−15 п.п.)", normal: "обычная (−10 п.п.)", high: "высокая (−5 п.п.)" } as Record<DeclineSensitivity, string>,
    save: "Сохранить", saved: "Сохранено", error: "Не удалось сохранить",
    range: "Пробел 30–60%, «внимание» — от пробела + 5 до 85%",
  },
  kk: {
    title: "Талдау баптаулары",
    note: "Шектер тек бөлектеу мен топтастыруды өзгертеді (олқылықтар, «назар», шағын топтар), бағаларды емес.",
    gap: "Олқылық, % төмен", attention: "Назар, % төмен", decline: "Төмендеуге сезімталдық",
    sens: { low: "төмен (−15 п.)", normal: "қалыпты (−10 п.)", high: "жоғары (−5 п.)" } as Record<DeclineSensitivity, string>,
    save: "Сақтау", saved: "Сақталды", error: "Сақтау мүмкін болмады",
    range: "Олқылық 30–60%, «назар» — олқылық + 5-тен 85%-ға дейін",
  },
};

export function SettingsCard({ initial, isKk }: { initial: PerformanceSettings; isKk: boolean }) {
  const c = COPY[isKk ? "kk" : "ru"];
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const valid = s.gap >= 30 && s.gap <= 60 && s.attention >= s.gap + 5 && s.attention <= 85;

  async function save() {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/performance/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(s),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || c.error);
      setStatus(c.saved);
      router.refresh();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : c.error);
    } finally {
      setBusy(false);
    }
  }

  const num = (id: "gap" | "attention", label: string, min: number, max: number) => (
    <label htmlFor={`perf-${id}`} className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <input
        id={`perf-${id}`}
        type="number"
        min={min}
        max={max}
        value={s[id]}
        onChange={(e) => setS({ ...s, [id]: Math.round(Number(e.target.value)) })}
        className="w-24 rounded-lg border border-border bg-surface px-2 py-1.5 text-sm text-foreground"
      />
    </label>
  );

  return (
    <details className="rounded-card border border-border bg-surface p-4 shadow-card">
      <summary className="cursor-pointer text-sm font-semibold">{c.title}</summary>
      <p className="mt-2 text-xs text-muted-foreground">{c.note}</p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        {num("gap", c.gap, 30, 60)}
        {num("attention", c.attention, s.gap + 5, 85)}
        <label htmlFor="perf-decline" className="flex flex-col gap-1 text-xs text-muted-foreground">
          {c.decline}
          <select
            id="perf-decline"
            value={s.decline}
            onChange={(e) => setS({ ...s, decline: e.target.value as DeclineSensitivity })}
            className="rounded-lg border border-border bg-surface px-2 py-1.5 text-sm text-foreground"
          >
            {(Object.keys(c.sens) as DeclineSensitivity[]).map((k) => (
              <option key={k} value={k}>{c.sens[k]}</option>
            ))}
          </select>
        </label>
        <Button type="button" size="sm" onClick={save} disabled={busy || !valid}>{c.save}</Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground" role="status" aria-live="polite">{!valid ? c.range : status}</p>
    </details>
  );
}
