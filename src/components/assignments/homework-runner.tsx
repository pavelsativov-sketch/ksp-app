"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, Send, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PublicAssignment } from "@/lib/assignments";
import type { PublicTask } from "@/lib/ksp/live-quiz";
import type { TaskAnswer } from "@/lib/ksp/tasks";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { assignmentPreviewCopy } from "@/components/assignments/assignment-preview-copy";
import { MathText, formatMathPlain } from "@/lib/math/render-math";

type SubmitResult = {
  score: number;
  maxScore: number;
  isBest: boolean;
  attempts: number;
  details: Array<{ correct: boolean; summary: string | null }>;
};

function emptyAnswer(task: PublicTask): TaskAnswer {
  switch (task.type) {
    case "MCQ": return { type: "MCQ", selectedIndex: null };
    case "TRUE_FALSE": return { type: "TRUE_FALSE", selected: null };
    case "SHORT_ANSWER": return { type: "SHORT_ANSWER", text: "" };
    case "FILL_BLANK": return { type: "FILL_BLANK", fillers: Array(task.blanks).fill("") };
    case "MATCHING": return { type: "MATCHING", pairs: [] };
    case "ORDERING": return { type: "ORDERING", order: task.items.map((_, i) => i) };
    case "NUMERIC": return { type: "NUMERIC", value: null };
  }
}

function AnswerInput({
  task,
  answer,
  onChange,
}: {
  task: PublicTask;
  answer: TaskAnswer;
  onChange: (a: TaskAnswer) => void;
}) {
  const { t } = useUiLocale();
  const r = t.runner;
  const h = t.handouts;
  if (task.type === "MCQ" && answer.type === "MCQ") {
    return (
      <div className="space-y-2.5">
        {task.options.map((opt, i) => (
          <label
            key={i}
            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
              answer.selectedIndex === i
                ? "border-primary bg-primary-soft font-medium text-foreground ring-1 ring-primary/30"
                : "border-border bg-surface text-foreground hover:border-border-strong hover:bg-muted/50"
            }`}
          >
            <input
              type="radio"
              name={`q-${task.id}`}
              checked={answer.selectedIndex === i}
              onChange={() => onChange({ type: "MCQ", selectedIndex: i })}
              className="mt-0.5 accent-primary"
            />
            <span className="leading-relaxed">
              <strong className="mr-1.5 text-primary">{String.fromCharCode(0x0410 + i)}.</strong>
              <MathText text={opt} />
            </span>
          </label>
        ))}
      </div>
    );
  }
  if (task.type === "TRUE_FALSE" && answer.type === "TRUE_FALSE") {
    return (
      <div className="grid grid-cols-2 gap-3">
        {([true, false] as const).map((v) => (
          <button
            key={String(v)}
            type="button"
            onClick={() => onChange({ type: "TRUE_FALSE", selected: v })}
            className={`rounded-xl border p-3.5 text-base font-semibold transition-colors ${
              answer.selected === v
                ? "border-primary bg-primary-soft text-primary ring-1 ring-primary/30"
                : "border-border bg-surface text-foreground hover:border-border-strong hover:bg-muted/50"
            }`}
          >
            {v ? h.trueLabel : h.falseLabel}
          </button>
        ))}
      </div>
    );
  }
  if (task.type === "SHORT_ANSWER" && answer.type === "SHORT_ANSWER") {
    return <Input value={answer.text} onChange={(e) => onChange({ type: "SHORT_ANSWER", text: e.target.value })} placeholder={r.answerPh} />;
  }
  if (task.type === "FILL_BLANK" && answer.type === "FILL_BLANK") {
    const parts = task.template.split("___");
    return (
      <div className="space-y-2">
        {parts.map((part, i) => (
          <div key={i} className="flex items-center gap-2">
            {part && <span className="text-sm text-muted-foreground"><MathText text={part} /></span>}
            {i < answer.fillers.length && (
              <Input
                value={answer.fillers[i]}
                onChange={(e) => {
                  const fillers = [...answer.fillers];
                  fillers[i] = e.target.value;
                  onChange({ type: "FILL_BLANK", fillers });
                }}
                placeholder={`${r.blankPh} ${i + 1}`}
                className="max-w-56"
              />
            )}
          </div>
        ))}
      </div>
    );
  }
  if (task.type === "MATCHING" && answer.type === "MATCHING") {
    const chosen = new Map(answer.pairs.map((p) => [p.leftIndex, p.rightIndex]));
    return (
      <div className="space-y-2">
        {task.left.map((left, li) => (
          <div key={li} className="flex items-center gap-2">
            <span className="flex-1 rounded-lg bg-muted px-3 py-2 text-sm"><MathText text={left} /></span>
            <span className="text-muted-foreground">→</span>
            <select
              value={chosen.get(li) ?? ""}
              onChange={(e) => {
                const rightIndex = Number(e.target.value);
                const pairs = answer.pairs.filter((p) => p.leftIndex !== li && p.rightIndex !== rightIndex);
                if (e.target.value !== "") pairs.push({ leftIndex: li, rightIndex });
                onChange({ type: "MATCHING", pairs });
              }}
              className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm"
              aria-label={`${r.matchFor} «${formatMathPlain(left)}»`}
            >
              <option value="">{r.selectPh}</option>
              {task.right.map((right, ri) => (
                <option key={ri} value={ri}>{formatMathPlain(right)}</option>
              ))}
            </select>
          </div>
        ))}
      </div>
    );
  }
  if (task.type === "ORDERING" && answer.type === "ORDERING") {
    const move = (from: number, dir: -1 | 1) => {
      const order = [...answer.order];
      const to = from + dir;
      if (to < 0 || to >= order.length) return;
      [order[from], order[to]] = [order[to], order[from]];
      onChange({ type: "ORDERING", order });
    };
    return (
      <ol className="space-y-2">
        {answer.order.map((itemIndex, pos) => (
          <li key={itemIndex} className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm">
            <span className="font-bold text-muted-foreground">{pos + 1}.</span>
            <span className="flex-1"><MathText text={task.items[itemIndex] ?? ""} /></span>
            <button type="button" onClick={() => move(pos, -1)} disabled={pos === 0} aria-label={r.up} className="rounded px-2 py-1 hover:bg-muted disabled:opacity-30">↑</button>
            <button type="button" onClick={() => move(pos, 1)} disabled={pos === answer.order.length - 1} aria-label={r.down} className="rounded px-2 py-1 hover:bg-muted disabled:opacity-30">↓</button>
          </li>
        ))}
      </ol>
    );
  }
  if (task.type === "NUMERIC" && answer.type === "NUMERIC") {
    return (
      <div className="flex items-center gap-2">
        <Input
          type="number"
          inputMode="decimal"
          value={answer.value ?? ""}
          onChange={(e) => onChange({ type: "NUMERIC", value: e.target.value === "" ? null : Number(e.target.value) })}
          placeholder={r.numPh}
          className="max-w-48"
        />
        {task.unit && <span className="text-sm text-muted-foreground">{task.unit}</span>}
      </div>
    );
  }
  return null;
}

export function HomeworkRunner({ assignment }: { assignment: PublicAssignment }) {
  const { locale, t } = useUiLocale();
  const r = t.runner;
  const copy = assignmentPreviewCopy[locale];
  const [name, setName] = useState("");
  const [started, setStarted] = useState(false);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<TaskAnswer[]>(() => assignment.tasks.map(emptyAnswer));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);

  if (!started) {
    return (
      <div className="mx-auto max-w-md px-4 py-14">
        <div className="space-y-5 rounded-2xl border border-border bg-surface p-7 text-center shadow-card">
          <div className="space-y-2">
            <p className="editorial-kicker">{r.kicker}</p>
            <h1 className="editorial-display text-2xl sm:text-3xl">{assignment.title}</h1>
            <p className="text-sm text-muted-foreground">
              {[assignment.subject, assignment.grade ? `${assignment.grade} ${locale === "kk" ? "сынып" : "класс"}` : null, `${r.tasksW}: ${assignment.total}`]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <div className="space-y-2 text-left">
            <label htmlFor="student-fullname" className="text-xs font-semibold text-muted-foreground">
              {locale === "kk" ? "Оқушының аты-жөні (ТАӘ)" : "Имя и фамилия ученика"}
            </label>
            <Input
              id="student-fullname"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) setStarted(true); }}
              placeholder={r.namePh}
              maxLength={100}
              autoFocus
            />
          </div>
          <Button onClick={() => name.trim() && setStarted(true)} disabled={!name.trim()} className="w-full" size="lg">
            {r.start} <ArrowRight className="size-4" />
          </Button>
          <p className="text-xs text-muted-foreground">{r.noLogin}</p>
        </div>
      </div>
    );
  }

  if (result) {
    const pct = result.maxScore ? Math.round((result.score / result.maxScore) * 100) : 0;
    return (
      <div className="mx-auto max-w-2xl space-y-6 px-4 py-12">
        <div className="rounded-2xl border border-border bg-surface p-6 text-center">
          <p className="editorial-kicker">{r.resultKicker} · {name}</p>
          <p className="editorial-display mt-2 text-5xl">{result.score} <span className="text-2xl text-muted-foreground">/ {result.maxScore}</span></p>
          <p className="mt-2 text-sm text-muted-foreground">
            {pct >= 85 ? r.excellent : pct >= 60 ? r.good : r.retry}
            {!result.isBest && ` ${r.keptBest}`}
          </p>
        </div>
        {result.details.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground">{copy.feedbackDisabled}</p>
        ) : (
        <div className="space-y-3">
          {assignment.tasks.map((task, i) => {
            const detail = result.details[i];
            return (
              <div key={task.id} className="rounded-xl border border-border bg-surface p-4">
                <p className="flex items-start gap-2 text-sm font-medium">
                  {detail?.correct
                    ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                    : <XCircle className="mt-0.5 size-4 shrink-0 text-red-500" />}
                  <span>{i + 1}. <MathText text={task.question} /></span>
                </p>
                {detail && (
                  detail.correct && detail.summary ? (
                    <p className="mt-2 text-sm text-muted-foreground"><MathText text={detail.summary} /></p>
                  ) : detail.correct ? null : (
                    <p className="mt-2 text-sm text-muted-foreground">{copy.safeIncorrect}</p>
                  )
                )}
              </div>
            );
          })}
        </div>
        )}
      </div>
    );
  }

  const task = assignment.tasks[step];
  const isLast = step === assignment.tasks.length - 1;

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/assignments/code/${assignment.code}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), answers }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || typeof data?.score !== "number") throw new Error(data?.error || r.sendErr);
      setResult(data as SubmitResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : r.sendErr);
    } finally {
      setSubmitting(false);
    }
  }

  const isAnswered = (a: TaskAnswer | undefined) => {
    if (!a) return false;
    switch (a.type) {
      case "MCQ": return a.selectedIndex !== null;
      case "TRUE_FALSE": return a.selected !== null;
      case "SHORT_ANSWER": return a.text.trim().length > 0;
      case "FILL_BLANK": return a.fillers.some((f) => f.trim().length > 0);
      case "MATCHING": return a.pairs.length > 0;
      case "ORDERING": return a.order.length > 0;
      case "NUMERIC": return a.value !== null;
    }
  };
  const answeredCount = answers.filter(isAnswered).length;

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-10">
      <div className="space-y-3 rounded-2xl border border-border bg-surface p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{assignment.title} · {name}</span>
          <span className="tabular-nums">
            {r.taskOf.replace("{a}", String(step + 1)).replace("{b}", String(assignment.total))} ·{" "}
            {locale === "kk" ? `Жауап берілді: ${answeredCount}/${assignment.total}` : `Отвечено: ${answeredCount}/${assignment.total}`}
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${((step + 1) / assignment.total) * 100}%` }} />
        </div>
        <div className="flex flex-wrap gap-1.5" role="navigation" aria-label={locale === "kk" ? "Тапсырмалар тізімі" : "Навигация по заданиям"}>
          {assignment.tasks.map((tItem, idx) => {
            const done = isAnswered(answers[idx]);
            const active = idx === step;
            return (
              <button
                key={tItem.id}
                type="button"
                onClick={() => setStep(idx)}
                className={`h-8 min-w-8 rounded-lg px-2 text-xs font-bold tabular-nums transition-colors ${
                  active
                    ? "bg-primary text-white shadow-xs"
                    : done
                      ? "bg-success-soft text-success border border-success/30"
                      : "bg-muted text-muted-foreground hover:bg-primary-soft hover:text-foreground"
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      </div>
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-card">
        <p className="text-xs font-bold uppercase tracking-wide text-primary">{r.points.replace("{n}", String(task.points))}</p>
        <h2 className="mt-2 whitespace-pre-wrap text-lg font-semibold leading-relaxed text-foreground"><MathText text={task.question} /></h2>
        {task.hint && <p className="mt-2 rounded-xl border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">{r.hintL} <MathText text={task.hint} /></p>}
        <div className="mt-5">
          <AnswerInput
            task={task}
            answer={answers[step]}
            onChange={(a) => setAnswers((prev) => prev.map((x, i) => (i === step ? a : x)))}
          />
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-between gap-2">
        <Button variant="outline" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || submitting}>
          <ArrowLeft className="size-4" /> {r.back}
        </Button>
        {!isLast ? (
          <Button onClick={() => setStep((s) => s + 1)}>{r.next} <ArrowRight className="size-4" /></Button>
        ) : (
          <Button onClick={() => void submit()} disabled={submitting}>
            {submitting ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} {r.send}
          </Button>
        )}
      </div>
    </div>
  );
}
