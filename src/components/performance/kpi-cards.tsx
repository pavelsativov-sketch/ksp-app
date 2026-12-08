/** Ключевые показатели класса; у каждой карточки — строка «как считается». */
import type { ClassSummary } from "@/lib/performance/engine";
import { fmt, fmtPct, fmtSigned } from "./perf-ui";

interface Kpi {
  label: string;
  value: string;
  hint: string;
  tone?: "danger" | "warning";
}

export function KpiCards({ summary, isKk }: { summary: ClassSummary; isKk: boolean }) {
  const a = summary.attendance;
  const trend = summary.trend.points.length >= 2 ? `${fmtSigned(summary.trend.slopePerWeek)} ${isKk ? "п.т./апта" : "п.п./нед"}` : null;
  const kpis: Kpi[] = [
    {
      label: isKk ? "Орташа меңгеру" : "Средний % освоения",
      value: fmtPct(summary.avgPct),
      hint: (isKk ? "оқушылардың орташасы; ТЖБ ×3, БЖБ ×2, тест ×1,5" : "среднее по ученикам; СОЧ ×3, СОР ×2, тест ×1,5") + (trend ? ` · ${isKk ? "үрдіс" : "тренд"} ${trend}` : ""),
    },
    {
      label: isKk ? "Білім сапасы" : "Качество знаний",
      value: fmtPct(summary.qualityShare),
      hint: isKk ? "орташасы ≥ 70% оқушылар үлесі" : "доля учеников со средним ≥ 70%",
    },
    {
      label: isKk ? "Олқылығы барлар" : "С пробелами",
      value: fmtPct(summary.gapShare),
      hint: isKk ? "кемінде бір тақырыбы 50%-дан төмен оқушылар үлесі" : "доля учеников, у кого есть тема ниже 50%",
      tone: (summary.gapShare ?? 0) >= 30 ? "danger" : undefined,
    },
    {
      label: isKk ? "Оқушылар" : "Учеников",
      value: fmt(summary.students),
      hint: isKk ? `${summary.topics} тақырып, ${summary.records} жазба` : `${summary.topics} тем, ${summary.records} записей`,
    },
    {
      label: isKk ? "Қалдырулар" : "Пропуски",
      value: fmt(a.absent),
      hint: isKk
        ? `себепсіз; ауру ${a.sick}, дәлелді ${a.excused}, кешігу ${a.late} (${a.marks} белгі)`
        : `без уважительной; болезнь ${a.sick}, уваж. ${a.excused}, опоздания ${a.late} (${a.marks} отметок)`,
      tone: a.absent > 0 ? "warning" : undefined,
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {kpis.map((k) => (
        <div key={k.label} className="rounded-card border border-border bg-surface p-4 shadow-card">
          <p className="text-xs font-medium text-muted-foreground">{k.label}</p>
          <p className={`mt-1 text-2xl font-bold tabular-nums ${k.tone === "danger" ? "text-danger" : k.tone === "warning" ? "text-warning" : ""}`}>{k.value}</p>
          <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{k.hint}</p>
        </div>
      ))}
    </div>
  );
}
