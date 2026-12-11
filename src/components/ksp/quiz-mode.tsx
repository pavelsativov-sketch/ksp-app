"use client";

import { useState, useMemo } from "react";
import { Trophy, Sparkles, X, ArrowRight, RotateCcw } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import confetti from "canvas-confetti";
import { Button } from "@/components/ui/button";
import { TaskPlayer } from "./task-player";
import { MathText } from "@/lib/math/render-math";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import type { InteractiveTask, TaskResult } from "@/lib/ksp/tasks";

interface StageBundle {
  stageKey: "beginning" | "middle" | "end";
  stageTitle: string;
  tasks: InteractiveTask[];
}

export interface QuizModeProps {
  stages: StageBundle[];
  onClose: () => void;
}

type Tr = (ru: string, kk: string) => string;

export function QuizMode({ stages, onClose }: QuizModeProps) {
  const { locale } = useUiLocale();
  const tr: Tr = (ru, kk) => (locale === "kk" ? kk : ru);
  const flat = useMemo(
    () =>
      stages.flatMap((s) =>
        s.tasks.map((t) => ({ stageTitle: s.stageTitle, task: t })),
      ),
    [stages],
  );

  const [idx, setIdx] = useState(0);
  const [results, setResults] = useState<Array<TaskResult & { stageTitle: string; question: string }>>(
    [],
  );
  const [locked, setLocked] = useState(false);

  const totalMax = flat.reduce((a, x) => a + Math.max(1, x.task.points), 0);
  const totalScored = results.reduce((a, r) => a + r.score, 0);
  const progress = flat.length === 0 ? 100 : Math.round((idx / flat.length) * 100);
  const finished = idx >= flat.length;

  function handleComplete(result: TaskResult) {
    if (locked) return;
    setLocked(true);
    const item = flat[idx];
    setResults((prev) => [
      ...prev,
      { ...result, stageTitle: item.stageTitle, question: item.task.question },
    ]);
  }

  function next() {
    setLocked(false);
    setIdx((i) => i + 1);
  }

  function restart() {
    setIdx(0);
    setResults([]);
    setLocked(false);
  }

  if (flat.length === 0) {
    return (
      <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
        <div className="bg-surface rounded-xl p-6 max-w-md w-full space-y-4">
          <h3 className="text-lg font-semibold">{tr("Нет заданий", "Тапсырмалар жоқ")}</h3>
          <p className="text-sm text-muted-foreground">
            {tr(
              "В этом КСП пока нет интерактивных заданий. Добавьте их в редакторе, чтобы пройти урок как квиз.",
              "Бұл ҚМЖ-да әзірге интерактивті тапсырмалар жоқ. Сабақты квиз ретінде өту үшін оларды редакторда қосыңыз.",
            )}
          </p>
          <Button onClick={onClose}>{tr("Закрыть", "Жабу")}</Button>
        </div>
      </div>
    );
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="flex w-full max-h-full max-w-none flex-col rounded-none border-0 bg-surface p-0 md:max-w-2xl md:rounded-2xl md:border md:border-border md:shadow-[0_2px_16px_rgba(28,26,23,0.16)]"
        overlayClassName="bg-black/65 backdrop-blur-xs p-0 md:p-4"
        aria-labelledby="quiz-mode-title"
      >
        {/* Header */}
        <div className="flex items-center gap-3 border-b border-border px-5 py-4">
            <Sparkles className="size-5 text-primary" />
          <div className="flex-1">
            <DialogTitle id="quiz-mode-title" className="editorial-kicker text-success">{tr("Режим квиза", "Квиз режимі")}</DialogTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              {finished
                ? tr(`Готово — ${results.length} из ${flat.length}`, `Дайын — ${results.length} / ${flat.length}`)
                : tr(`Задание ${idx + 1} из ${flat.length}`, `Тапсырма ${idx + 1} / ${flat.length}`) + ` · ${flat[idx].stageTitle}`}
            </p>
          </div>
          <div className="text-sm tabular-nums text-foreground">
            {totalScored} / {totalMax}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground p-1"
            aria-label={tr("Закрыть", "Жабу")}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Progress bar */}
        <div className="h-1 bg-muted">
          <div
            className="h-full bg-primary transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 md:p-6">
          {finished ? (
            <FinalScreen
              total={totalScored}
              max={totalMax}
              results={results}
              onRestart={restart}
              onClose={onClose}
              tr={tr}
            />
          ) : (
            <div className="space-y-4">
              <TaskPlayer
                key={flat[idx].task.id}
                task={flat[idx].task}
                onComplete={handleComplete}
                hideReset
              />
              {locked && (
                <div className="flex justify-end">
                  <Button onClick={next}>
                    {idx === flat.length - 1 ? tr("К итогам", "Қорытындыға") : tr("Далее", "Әрі қарай")}{" "}
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function FinalScreen({
  total,
  max,
  results,
  onRestart,
  onClose,
  tr,
}: {
  total: number;
  max: number;
  results: Array<TaskResult & { stageTitle: string; question: string }>;
  onRestart: () => void;
  onClose: () => void;
  tr: Tr;
}) {
  const pct = max === 0 ? 0 : Math.round((total / max) * 100);
  const correctCount = results.filter((r) => r.isCorrect).length;

  // Celebration on high score
  if (pct >= 80 && typeof window !== "undefined") {
    requestAnimationFrame(() => {
      void confetti({
        particleCount: 150,
        spread: 120,
        origin: { y: 0.3 },
        zIndex: 9999,
      });
    });
  }

  const emoji = pct >= 90 ? "🏆" : pct >= 70 ? "🎉" : pct >= 50 ? "👍" : "💪";
  const tier =
    pct >= 90
      ? tr("Превосходно!", "Тамаша!")
      : pct >= 70
        ? tr("Отличный результат", "Керемет нәтиже")
        : pct >= 50
          ? tr("Хорошо, есть над чем поработать", "Жақсы, әлі де жұмыс істеуге болады")
          : tr("Попробуйте ещё раз", "Қайта байқап көріңіз");

  return (
    <div className="space-y-4">
      <div className="text-center py-6">
        <div className="text-5xl mb-2">{emoji}</div>
        <Trophy className="w-10 h-10 text-warning mx-auto mb-2" />
        <h3 className="text-2xl font-bold">{total} / {max}</h3>
        <p className="text-muted-foreground">{tier} · {pct}%</p>
        <p className="text-xs text-muted-foreground mt-1">
          {tr("Правильно", "Дұрыс")}: {correctCount} / {results.length}
        </p>
      </div>

      <div className="border-t border-border pt-3 space-y-2 text-sm">
        {results.map((r, i) => (
          <div
            key={i}
            className={
              "flex items-start gap-2.5 rounded-xl border p-3 " +
              (r.isCorrect
                ? "border-success/40 bg-success-soft text-foreground"
                : "border-warning/40 bg-warning-soft text-foreground")
            }
          >
            <span className="w-6 shrink-0 text-xs font-semibold text-muted-foreground">{i + 1}.</span>
            <div className="min-w-0 flex-1">
              <p className="font-medium leading-snug">{r.question ? <MathText text={r.question} /> : "—"}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{r.stageTitle}</p>
            </div>
            <span className="tabular-nums text-sm shrink-0">
              {r.score}/{r.maxScore}
            </span>
          </div>
        ))}
      </div>

      <div className="flex gap-2 justify-end pt-2">
        <Button variant="outline" onClick={onRestart}>
          <RotateCcw className="w-4 h-4" /> {tr("Пройти снова", "Қайта өту")}
        </Button>
        <Button onClick={onClose}>{tr("Закрыть", "Жабу")}</Button>
      </div>
    </div>
  );
}
