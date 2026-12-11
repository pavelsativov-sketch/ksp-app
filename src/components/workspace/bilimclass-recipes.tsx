"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, CalendarSearch, CircleCheck, Loader2, Sigma } from "lucide-react";
import { setActiveAgentTask } from "@/components/agents/agent-dock";

/**
 * Готовые действия BilimClass на стартовом экране. Поручение отправляется
 * обычной задачей агента, а его текст совпадает с рецептом (src/lib/agents/recipes.ts),
 * поэтому выполняется без модели: секунды, а не минуты.
 */
const RECIPES = [
  { id: "journal", icon: BookOpen, label: "Открыть журнал", labelKk: "Журналды ашу", prompt: "Открой журнал BilimClass", promptKk: "BilimClass журналын аш" },
  { id: "unconducted", icon: CalendarSearch, label: "Непроведённые уроки на этой неделе", labelKk: "Осы аптадағы өткізілмеген сабақтар", prompt: "BilimClass: найди непроведённые уроки на этой неделе", promptKk: "BilimClass: осы аптадағы өткізілмеген сабақтарды тап" },
  { id: "conduct", icon: CircleCheck, label: "Отметить урок проведённым", labelKk: "Сабақты өткізілді деп белгілеу", prompt: "BilimClass: отметь урок проведённым", promptKk: "BilimClass: сабақты өткізілді деп белгіле" },
  { id: "grades", icon: Sigma, label: "Забрать оценки и темы в аналитику", labelKk: "Бағалар мен тақырыптарды аналитикаға алу", prompt: "BilimClass: забери оценки и темы в аналитику", promptKk: "BilimClass: бағалар мен тақырыптарды аналитикаға жина" },
] as const;

export function BilimclassRecipes({ isKk, onStarted }: { isKk: boolean; onStarted?: () => void }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function start(recipe: (typeof RECIPES)[number]) {
    if (pending) return;
    const prompt = isKk ? recipe.promptKk : recipe.prompt;
    setPending(recipe.id);
    setError(null);
    try {
      const res = await fetch("/api/agents/task", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      if (res.status === 401) {
        router.push("/login?next=/school");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { taskId?: string; error?: string };
      if (!res.ok || !data.taskId) throw new Error(data.error ?? (isKk ? "Тапсырма іске қосылмады" : "Не удалось запустить задачу"));
      setActiveAgentTask(data.taskId, prompt.slice(0, 80), prompt);
      onStarted?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : (isKk ? "Желі қолжетімсіз" : "Сеть недоступна"));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="w-full max-w-md text-left">
      <p className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {isKk ? "BilimClass: дайын әрекеттер" : "BilimClass: готовые действия"}
      </p>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {RECIPES.map((recipe) => {
          const Icon = recipe.icon;
          return (
            <button
              key={recipe.id}
              type="button"
              onClick={() => void start(recipe)}
              disabled={Boolean(pending)}
              className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-left text-sm font-semibold transition-colors hover:border-primary hover:bg-primary-soft/50 disabled:opacity-50"
            >
              {pending === recipe.id ? <Loader2 className="size-4 shrink-0 animate-spin text-primary" /> : <Icon className="size-4 shrink-0 text-primary" />}
              <span className="min-w-0 leading-snug">{isKk ? recipe.labelKk : recipe.label}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 px-1 text-[11px] leading-snug text-muted-foreground">
        {isKk
          ? "Журналға өзгеріс енгізер алдында агент бір рет растауыңызды сұрайды."
          : "Перед любым изменением в журнале агент один раз спросит ваше подтверждение."}
      </p>
      {error && <p role="alert" className="mt-1 px-1 text-xs text-danger">{error}</p>}
    </div>
  );
}
