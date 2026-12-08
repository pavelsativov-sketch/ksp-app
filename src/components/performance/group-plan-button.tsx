"use client";

import { useState } from "react";
import { Loader2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { FactList } from "@/components/performance/student-recommendations";
import type { GroupPlanResult } from "@/lib/performance/recommend";

export interface GroupPlanButtonProps { className: string; subject: string; topic: string; studentKeys: string[] }

const COPY = {
  ru: {
    button: "План занятия для группы",
    title: (t: string) => `Доп. занятие (40 мин): «${t}»`,
    loading: "Составляем план…",
    error: "Не удалось составить план.",
    goal: "Цель", warmup: "Разминка", explanation: "Объяснение", practice: "Практика по уровням", check: "Проверка", why: "Почему так",
    students: "Ученики", based: "На основе данных",
    fallback: "ИИ недоступен — показан типовой план по тем же фактам",
  },
  kk: {
    button: "Топқа сабақ жоспары",
    title: (t: string) => `Қосымша сабақ (40 мин): «${t}»`,
    loading: "Жоспар құрылуда…",
    error: "Жоспар құру мүмкін болмады.",
    goal: "Мақсат", warmup: "Сергіту", explanation: "Түсіндіру", practice: "Деңгейлік жаттығу", check: "Тексеру", why: "Неге осылай",
    students: "Оқушылар", based: "Деректерге негізделген",
    fallback: "ИИ қолжетімсіз — сол фактілер бойынша үлгі жоспар",
  },
};

export function GroupPlanButton({ className, subject, topic, studentKeys }: GroupPlanButtonProps) {
  const { locale } = useUiLocale();
  const c = COPY[locale];
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<GroupPlanResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function openPlan() {
    setOpen(true);
    if (data) return;
    setError(null);
    try {
      const res = await fetch("/api/performance/group-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ className, subject, topic, studentKeys, locale }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.plan) throw new Error(json?.error || c.error);
      setData(json as GroupPlanResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : c.error);
    }
  }

  const section = (label: string, text: string) =>
    text ? (
      <div>
        <p className="text-xs font-semibold uppercase text-muted-foreground">{label}</p>
        <p className="text-sm">{text}</p>
      </div>
    ) : null;

  return (
    <>
      <Button size="sm" variant="secondary" onClick={openPlan}>
        <Users className="mr-1 h-4 w-4" /> {c.button}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogTitle>{c.title(topic)}</DialogTitle>
          <DialogDescription>{className} · {subject}</DialogDescription>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          {!data && !error ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> {c.loading}</p>
          ) : null}
          {data ? (
            <div className="space-y-3">
              {data.source === "fallback" ? <p className="text-xs text-muted-foreground">{c.fallback}</p> : null}
              {section(c.students, data.students.join(", "))}
              {section(c.goal, data.plan.goal)}
              {section(c.warmup, data.plan.warmup)}
              {section(c.explanation, data.plan.explanation)}
              {data.plan.practice.length ? (
                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground">{c.practice}</p>
                  <ul className="ml-5 list-disc text-sm">{data.plan.practice.map((p, i) => <li key={i}><b>{p.level}:</b> {p.task}</li>)}</ul>
                </div>
              ) : null}
              {section(c.check, data.plan.check)}
              {section(c.why, data.plan.why)}
              <div>
                <p className="text-xs font-semibold uppercase text-muted-foreground">{c.based}</p>
                <FactList facts={data.facts.filter((f) => data.plan.basedOn.includes(f.id) || data.source === "fallback")} />
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
