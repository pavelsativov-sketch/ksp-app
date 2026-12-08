"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  Sparkles,
  X,
} from "lucide-react";
import { ThreeStage } from "@/components/three/three-stage";
import {
  markSectionSeen,
  readSeenSections,
  resolveSectionGuide,
  type SectionGuide,
} from "@/lib/onboarding/section-guides";

interface Section3DGuideProps {
  pathname: string;
  userKey: string;
  locale: "ru" | "kk";
  /** Увеличение счётчика открывает гид вручную по кнопке «3D-гид» в шапке. */
  replayNonce?: number;
}

export function Section3DGuide({
  pathname,
  userKey,
  locale,
  replayNonce = 0,
}: Section3DGuideProps) {
  const [activeGuide, setActiveGuide] = useState<SectionGuide | null>(null);
  const [stepIndex, setStepIndex] = useState(0);

  const closeGuide = useCallback(
    (guideToMark: SectionGuide | null) => {
      if (guideToMark) {
        markSectionSeen(userKey, guideToMark.id);
      }
      setActiveGuide(null);
      setStepIndex(0);
    },
    [userKey],
  );

  // Автоматический разовый показ при первом входе в раздел (и немедленное закрытие при смене маршрута)
  useEffect(() => {
    setActiveGuide(null);
    setStepIndex(0);
    if (pathname.startsWith("/auth") || pathname === "/school/create") return;
    const guide = resolveSectionGuide(pathname);
    if (!guide) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      // Не перекрываем экран 2FA-шлюза ОС или уже открытый диалог (например, first-run)
      if (document.querySelector('[data-os-2fa-gate], [role="dialog"]')) return;
      const seen = readSeenSections(userKey);
      if (seen.has(guide.id)) return;
      setStepIndex(0);
      setActiveGuide(guide);
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pathname, userKey]);

  // Ручной повторный показ по кнопке в шапке
  useEffect(() => {
    if (replayNonce <= 0) return;
    const guide = resolveSectionGuide(pathname);
    if (!guide) return;
    const timer = window.setTimeout(() => {
      setStepIndex(0);
      setActiveGuide(guide);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [replayNonce, pathname]);

  // Управление с клавиатуры: Esc, стрелки ← / →
  useEffect(() => {
    if (!activeGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeGuide(activeGuide);
      } else if (e.key === "ArrowRight") {
        setStepIndex((prev) => Math.min(2, prev + 1));
      } else if (e.key === "ArrowLeft") {
        setStepIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeGuide, closeGuide]);

  if (!activeGuide || typeof document === "undefined") return null;

  const content = locale === "kk" ? activeGuide.kk : activeGuide.ru;
  const currentStep = content.steps[stepIndex] ?? content.steps[0];
  const isLastStep = stepIndex === content.steps.length - 1;
  const isKk = locale === "kk";

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="section-3d-guide-title"
      data-section-3d-guide={activeGuide.id}
      className="pointer-events-auto fixed inset-0 z-[10000] flex items-center justify-center overflow-y-auto bg-slate-950/75 p-3 backdrop-blur-md sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeGuide(activeGuide);
      }}
    >
      <div className="relative grid max-h-[92dvh] w-full max-w-4xl overflow-hidden overflow-y-auto rounded-3xl border border-border-strong bg-surface text-foreground shadow-2xl md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        {/* Кнопка закрытия */}
        <button
          type="button"
          onClick={() => closeGuide(activeGuide)}
          aria-label={isKk ? "Нұсқаулықты жабу" : "Закрыть 3D-гид"}
          className="absolute right-4 top-4 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-strong bg-surface text-foreground shadow-sm transition hover:bg-muted"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Левая панель: плотная подложка bg-muted + мягкий акцентный градиент без пересветов */}
        <div
          className={`flex flex-col justify-between border-b border-border bg-muted bg-gradient-to-br ${activeGuide.accent} p-5 md:border-b-0 md:border-r sm:p-6`}
        >
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-surface px-3 py-1 text-xs font-semibold text-primary shadow-sm">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{content.badge}</span>
            </div>

            <div className="my-4 flex h-44 w-full items-center justify-center rounded-2xl bg-surface/80 p-2 shadow-inner sm:h-52">
              <ThreeStage scene={activeGuide.scene} className="h-full w-full" />
            </div>

            <h2
              id="section-3d-guide-title"
              className="text-xl font-bold tracking-tight text-foreground"
            >
              {content.title}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-foreground/80">
              {content.subtitle}
            </p>
          </div>

          <ul className="mt-4 space-y-2 border-t border-border-strong/40 pt-4 text-xs font-medium text-foreground">
            {content.highlights.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Правая панель: плотный фон bg-surface и чёткий контраст каждого элемента */}
        <div className="flex flex-col justify-between bg-surface p-5 sm:p-7">
          <div>
            <div className="mb-4 flex items-center justify-between pr-10">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {isKk
                  ? `Қадам ${stepIndex + 1} / ${content.steps.length}`
                  : `Шаг ${stepIndex + 1} из ${content.steps.length}`}
              </span>
              <span className="rounded-md border border-border bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-foreground">
                {isKk ? "Бір реттік 3D-шолу" : "Разовый 3D-обзор"}
              </span>
            </div>

            {/* Переключатели шагов */}
            <div className="mb-5 flex gap-2" role="tablist" aria-label={isKk ? "Қадамдар" : "Шаги обзора"}>
              {content.steps.map((step, idx) => (
                <button
                  key={step.title}
                  type="button"
                  role="tab"
                  aria-selected={idx === stepIndex}
                  onClick={() => setStepIndex(idx)}
                  className={`h-2 flex-1 rounded-full transition-all ${
                    idx === stepIndex
                      ? "bg-primary"
                      : idx < stepIndex
                        ? "bg-primary/55"
                        : "bg-border hover:bg-border-strong"
                  }`}
                  aria-label={step.title}
                />
              ))}
            </div>

            {/* Текст текущего шага */}
            <div className="min-h-[190px] space-y-4">
              <h3 className="text-lg font-bold text-foreground">
                {currentStep.title}
              </h3>
              <p className="text-sm leading-relaxed text-foreground">
                {currentStep.description}
              </p>

              <div className="flex items-start gap-2.5 rounded-2xl border border-primary/30 bg-primary-soft p-3.5 text-xs leading-relaxed text-foreground">
                <Lightbulb
                  className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <div>
                  <span className="font-bold text-primary">
                    {isKk ? "Кеңес: " : "Совет: "}
                  </span>
                  {currentStep.tip}
                </div>
              </div>
            </div>
          </div>

          {/* Навигация по шагам */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => closeGuide(activeGuide)}
              className="rounded-xl border border-border-strong bg-muted px-3.5 py-2 text-xs font-semibold text-foreground transition hover:bg-primary-soft"
            >
              {isKk ? "Өткізіп жіберу" : "Пропустить"}
            </button>

            <div className="flex items-center gap-2">
              {stepIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                  className="inline-flex items-center gap-1 rounded-xl border border-border-strong bg-surface px-3.5 py-2 text-xs font-semibold text-foreground transition hover:bg-muted"
                >
                  <ChevronLeft className="h-4 w-4" />
                  {isKk ? "Артқа" : "Назад"}
                </button>
              )}

              {!isLastStep ? (
                <button
                  type="button"
                  onClick={() => setStepIndex((prev) => Math.min(content.steps.length - 1, prev + 1))}
                  className="inline-flex items-center gap-1 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition hover:opacity-95"
                >
                  {isKk ? "Келесі" : "Далее"}
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => closeGuide(activeGuide)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition hover:opacity-95"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {isKk ? "Түсіндім, бастау" : "Понятно, начать работу"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
