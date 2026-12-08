"use client";

import { useState } from "react";
import { CheckCircle2, ChevronDown, Loader2, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import type { Fact } from "@/lib/performance/explain";
import type { RecommendationsResult } from "@/lib/performance/recommend";
import type { InteractiveTask } from "@/lib/ksp/tasks";

export interface StudentRecommendationsProps { className: string; subject: string; studentKey: string }

const COPY = {
  ru: {
    generate: "Сформировать рекомендации",
    loading: "Анализируем данные…",
    error: "Не удалось получить рекомендации.",
    why: "Почему?",
    exercises: "Упражнения",
    tip: "Совет учителю",
    plan: "Индивидуальный план (ИОМ)",
    week: "Неделя",
    assign: "Подготовить доп. задания",
    assigning: "Генерируем черновик…",
    previewTitle: "Проверьте задания перед выдачей ученикам",
    previewDesc: "ИИ подготовил черновик заданий. Вы можете отредактировать формулировки или удалить лишние — выдача создастся только после вашего подтверждения.",
    titleLabel: "Название выдачи",
    taskLabel: (n: number) => `Задание ${n}`,
    removeTask: "Удалить задание",
    confirmCheck: "Я проверил(а) задания и подтверждаю выдачу ученикам",
    publishBtn: "Подтвердить и выдать ученикам",
    publishing: "Создаём выдачу…",
    cancel: "Отмена",
    code: "Код для ученика",
    open: "Результаты",
    synced: "После сдачи результат попадёт в аналитику.",
    verified: "Все цифры взяты из данных",
    removed: (n: number) => `убрано предложений с непроверенными цифрами: ${n}`,
    fallback: "ИИ недоступен — рекомендации построены по правилам на тех же фактах",
    disclaimer: "ИИ не ставит оценок и не делает выводов об ученике — это подсказка для учителя.",
  },
  kk: {
    generate: "Ұсыныстар құру",
    loading: "Деректер талдануда…",
    error: "Ұсыныстарды алу мүмкін болмады.",
    why: "Неге?",
    exercises: "Жаттығулар",
    tip: "Мұғалімге кеңес",
    plan: "Жеке білім беру маршруты (ЖБМ)",
    week: "Апта",
    assign: "Қосымша тапсырма дайындау",
    assigning: "Жоба құрылуда…",
    previewTitle: "Оқушыларға берер алдында тапсырмаларды тексеріңіз",
    previewDesc: "ЖИ тапсырмалар жобасын дайындады. Мәтінді түзете немесе артығын өшіре аласыз — тапсырма тек сіздің растауыңыздан кейін жарияланады.",
    titleLabel: "Тапсырма атауы",
    taskLabel: (n: number) => `${n}-тапсырма`,
    removeTask: "Тапсырманы өшіру",
    confirmCheck: "Тапсырмаларды тексердім және оқушыларға беруді растаймын",
    publishBtn: "Растау және оқушыларға беру",
    publishing: "Жариялануда…",
    cancel: "Бас тарту",
    code: "Оқушыға арналған код",
    open: "Нәтижелер",
    synced: "Тапсырғаннан кейін нәтиже талдауға түседі.",
    verified: "Барлық сандар деректерден алынған",
    removed: (n: number) => `тексерілмеген сандары бар сөйлемдер алынды: ${n}`,
    fallback: "ИИ қолжетімсіз — ұсыныстар сол фактілер бойынша ережемен құрылды",
    disclaimer: "ИИ баға қоймайды және оқушы туралы шешім қабылдамайды — бұл мұғалімге көмек.",
  },
};

/** Список фактов «На основе данных» — общий для рекомендаций, ассистента и мини-групп. */
export function FactList({ facts }: { facts: Fact[] }) {
  return (
    <ul className="mt-2 space-y-1 rounded-lg border border-border bg-muted/40 p-3 text-sm">
      {facts.map((f) => (
        <li key={f.id} className="flex gap-2">
          <span className="shrink-0 rounded bg-primary-soft px-1.5 text-xs font-semibold leading-5 text-primary">{f.id}</span>
          <span>{f.text}</span>
        </li>
      ))}
    </ul>
  );
}

function taskSummaryLine(task: InteractiveTask): string | null {
  if (task.type === "MCQ") {
    return task.options.map((opt, idx) => (idx === task.correctIndex ? `✓ ${opt}` : opt)).join(" · ");
  }
  if (task.type === "TRUE_FALSE") return task.correct ? "Верно / Дұрыс" : "Неверно / Бұрыс";
  if (task.type === "SHORT_ANSWER") return task.acceptedAnswers.join(", ");
  if (task.type === "FILL_BLANK") return `${task.template} [${task.answers.join(", ")}]`;
  if (task.type === "NUMERIC") return `${task.answer}${task.unit ? ` ${task.unit}` : ""}`;
  return null;
}

function AssignPractice({ className, subject, topic }: { className: string; subject: string; topic: string }) {
  const { locale } = useUiLocale();
  const c = COPY[locale];
  const [state, setState] = useState<"idle" | "previewing" | "publishing" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftTasks, setDraftTasks] = useState<InteractiveTask[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [created, setCreated] = useState<{ code: string; resultsUrl: string } | null>(null);

  async function requestPreview() {
    setState("previewing");
    setErrorMsg(null);
    setConfirmed(false);
    try {
      const res = await fetch("/api/performance/assign-practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "preview", className, subject, topic, locale }),
      });
      const data = (await res.json().catch(() => null)) as {
        title?: string;
        tasks?: InteractiveTask[];
        error?: string;
      } | null;
      if (!res.ok || !Array.isArray(data?.tasks) || !data.tasks.length) {
        throw new Error(data?.error || c.error);
      }
      setDraftTitle(data.title ?? topic);
      setDraftTasks(data.tasks);
      setDialogOpen(true);
      setState("idle");
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : c.error);
      setState("error");
    }
  }

  async function publishConfirmed() {
    if (!confirmed || !draftTasks.length) return;
    setState("publishing");
    setErrorMsg(null);
    try {
      const res = await fetch("/api/performance/assign-practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "publish",
          confirmed: true,
          className,
          subject,
          topic,
          title: draftTitle,
          locale,
          tasks: draftTasks,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        code?: string;
        resultsUrl?: string;
        error?: string;
      } | null;
      if (!res.ok || !data?.code || !data.resultsUrl) {
        throw new Error(data?.error || c.error);
      }
      setCreated({ code: data.code, resultsUrl: data.resultsUrl });
      setDialogOpen(false);
      setState("idle");
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : c.error);
      setState("error");
    }
  }

  function updateTaskQuestion(idx: number, nextQuestion: string) {
    setDraftTasks((prev) => prev.map((t, i) => (i === idx ? { ...t, question: nextQuestion } : t)));
  }

  function removeTask(idx: number) {
    setDraftTasks((prev) => prev.filter((_, i) => i !== idx));
  }

  if (created) {
    return (
      <p className="text-sm">
        {c.code}: <span className="font-mono text-base font-semibold">{created.code}</span>{" "}
        <a className="text-primary underline" href={created.resultsUrl}>{c.open}</a>{" "}
        <span className="text-muted-foreground">{c.synced}</span>
      </p>
    );
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={requestPreview} disabled={state === "previewing"}>
          {state === "previewing" ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
          {state === "previewing" ? c.assigning : c.assign}
        </Button>
        {state === "error" && errorMsg ? <span className="text-sm text-danger">{errorMsg}</span> : null}
      </div>

      <Dialog open={dialogOpen} onOpenChange={(open) => { if (state !== "publishing") setDialogOpen(open); }}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogTitle>{c.previewTitle}</DialogTitle>
          <DialogDescription>{c.previewDesc}</DialogDescription>

          <div className="space-y-4">
            <label className="block space-y-1 text-xs font-medium">
              <span className="text-muted-foreground">{c.titleLabel}</span>
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
            </label>

            <ol className="space-y-3">
              {draftTasks.map((task, idx) => {
                const summary = taskSummaryLine(task);
                return (
                  <li key={task.id || idx} className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-muted-foreground">
                        {c.taskLabel(idx + 1)} · {task.type}
                      </span>
                      {draftTasks.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeTask(idx)}
                          className="inline-flex items-center gap-1 text-xs text-danger hover:underline"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" /> {c.removeTask}
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      value={task.question}
                      onChange={(e) => updateTaskQuestion(idx, e.target.value)}
                      className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm"
                    />
                    {summary && <p className="text-xs text-muted-foreground">{summary}</p>}
                  </li>
                );
              })}
            </ol>

            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-surface p-3 text-sm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-1 size-4"
              />
              <span>{c.confirmCheck}</span>
            </label>

            {errorMsg && <p role="alert" className="text-sm text-danger">{errorMsg}</p>}

            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={state === "publishing"}>
                {c.cancel}
              </Button>
              <Button
                type="button"
                onClick={publishConfirmed}
                disabled={!confirmed || !draftTasks.length || state === "publishing"}
              >
                {state === "publishing" ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 size-4" />}
                {state === "publishing" ? c.publishing : c.publishBtn}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function StudentRecommendations({ className, subject, studentKey }: StudentRecommendationsProps) {
  const { locale } = useUiLocale();
  const c = COPY[locale];
  const [data, setData] = useState<RecommendationsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openWhy, setOpenWhy] = useState<Set<number>>(new Set());

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/performance/recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ className, subject, studentKey, locale }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) throw new Error(json?.error || c.error);
      setData(json as RecommendationsResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : c.error);
    } finally {
      setLoading(false);
    }
  }

  const toggleWhy = (i: number) =>
    setOpenWhy((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  if (!data) {
    return (
      <div className="space-y-2">
        <Button onClick={load} disabled={loading}>
          {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
          {loading ? c.loading : c.generate}
        </Button>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
      </div>
    );
  }

  const factById = new Map(data.facts.map((f) => [f.id, f]));
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="h-4 w-4 text-primary" />
        <span>{data.source === "ai" ? c.verified : c.fallback}</span>
        {data.guard.removedSentences > 0 ? <span>· {c.removed(data.guard.removedSentences)}</span> : null}
      </div>
      {data.summary ? <p className="text-sm">{data.summary}</p> : null}

      <ol className="space-y-3">
        {data.items.map((item, i) => (
          <li key={`${item.topic}-${i}`} className="rounded-xl border border-border p-4">
            <div className="flex items-start justify-between gap-2">
              <h4 className="font-semibold">{item.priority}. {item.topic}</h4>
              <button type="button" className="flex items-center gap-1 text-sm text-primary" onClick={() => toggleWhy(i)} aria-expanded={openWhy.has(i)}>
                {c.why} <ChevronDown className={`h-4 w-4 transition-transform ${openWhy.has(i) ? "rotate-180" : ""}`} />
              </button>
            </div>
            <p className="mt-1 text-sm">{item.action}</p>
            {openWhy.has(i) ? <FactList facts={item.basedOn.map((id) => factById.get(id)).filter((f): f is Fact => Boolean(f))} /> : null}
            {item.exercises.length ? (
              <div className="mt-2 text-sm">
                <p className="font-medium">{c.exercises}</p>
                <ul className="ml-5 list-disc">{item.exercises.map((e, j) => <li key={j}>{e}</li>)}</ul>
              </div>
            ) : null}
            {item.teacherTip ? <p className="mt-2 text-sm text-muted-foreground">{c.tip}: {item.teacherTip}</p> : null}
            <div className="mt-3"><AssignPractice className={className} subject={subject} topic={item.topic} /></div>
          </li>
        ))}
      </ol>

      {data.plan.length ? (
        <div>
          <h4 className="font-semibold">{c.plan}</h4>
          <ol className="mt-2 grid gap-2 sm:grid-cols-3">
            {data.plan.map((w) => (
              <li key={w.week} className="rounded-lg border border-border p-3 text-sm">
                <p className="text-xs text-muted-foreground">{c.week} {w.week}</p>
                <p className="font-medium">{w.focus}</p>
                <ul className="ml-4 list-disc text-muted-foreground">{w.activities.map((a, j) => <li key={j}>{a}</li>)}</ul>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">{c.disclaimer}</p>
    </section>
  );
}
