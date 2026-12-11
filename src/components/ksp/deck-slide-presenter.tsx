"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Clock, Eye, EyeOff, Maximize2, Minimize2, StickyNote, X } from "lucide-react";
import type { DeckSlide, DeckTheme } from "@/lib/materials/deck-types";
import { SlideView } from "./deck-slide-view";
import s from "./deck-builder.module.css";

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

/** Полноэкранный показ на доске: стрелки, пробел, N — заметки, B — затемнение, F — полный экран. */
export function SlidePresenter({
  slides,
  theme,
  initialIndex,
  isKk,
  onClose,
}: {
  slides: DeckSlide[];
  theme: DeckTheme;
  initialIndex: number;
  isKk: boolean;
  onClose: (lastIndex: number) => void;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(Math.min(Math.max(0, initialIndex), Math.max(0, slides.length - 1)));
  const [quizRevealed, setQuizRevealed] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [blackout, setBlackout] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [timerRunning, setTimerRunning] = useState(true);

  const slide = slides[index];

  const goTo = useCallback(
    (next: number) => {
      const clamped = Math.min(Math.max(0, next), slides.length - 1);
      setIndex(clamped);
      setQuizRevealed(false);
      setBlackout(false);
    },
    [slides.length],
  );

  const handleAdvance = useCallback(() => {
    if (blackout) {
      setBlackout(false);
      return;
    }
    if (slide?.kind === "quiz" && !quizRevealed) {
      setQuizRevealed(true);
      return;
    }
    if (index < slides.length - 1) goTo(index + 1);
  }, [blackout, slide?.kind, quizRevealed, index, slides.length, goTo]);

  const toggleNativeFullscreen = useCallback(() => {
    if (typeof document === "undefined") return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void overlayRef.current?.requestFullscreen?.().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => setElapsedSec((v) => v + 1), 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    const onFsChange = () => setIsNativeFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
        onClose(index);
      } else if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
        e.preventDefault();
        handleAdvance();
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        if (index > 0) goTo(index - 1);
      } else if (e.key.toLowerCase() === "n") {
        setShowNotes((v) => !v);
      } else if (e.key.toLowerCase() === "b") {
        setBlackout((v) => !v);
      } else if (e.key.toLowerCase() === "f") {
        toggleNativeFullscreen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleAdvance, goTo, index, onClose, toggleNativeFullscreen]);

  if (!slide) return null;

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={isKk ? "Презентацияны көрсету режимі" : "Полноэкранный показ презентации"}
      data-os-fullscreen="true"
      className={s.presenterOverlay}
    >
      <div className={s.presenterStage} onClick={handleAdvance}>
        {blackout ? (
          <div className="text-center text-sm text-white/50">
            {isKk ? "Экран уақытша өшірілді (жалғастыру үшін B немесе экранды басыңыз)" : "Экран затемнён для внимания класса (нажмите B или кликните для возврата)"}
          </div>
        ) : (
          <div
            className={s.presenterFrame}
            onClick={(e) => {
              if (slide.kind === "quiz") e.stopPropagation();
            }}
          >
            <div key={`${slide.id}:${theme}`}>
              <SlideView
                slide={slide}
                theme={theme}
                play
                isKk={isKk}
                interactiveQuiz
                quizRevealed={quizRevealed}
                onRevealQuiz={() => setQuizRevealed(true)}
              />
            </div>
          </div>
        )}
      </div>

      {showNotes && (
        <div className={s.presenterNotes}>
          <strong className="mr-2 text-violet-300">{isKk ? "Мұғалім жазбасы:" : "Заметки учителя:"}</strong>
          {slide.notes.trim() || (isKk ? "Бұл слайдқа жазба жоқ." : "Для этого слайда заметок нет.")}
        </div>
      )}

      <div className={s.presenterHud}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={s.presenterBtn}
            disabled={index === 0}
            onClick={() => goTo(index - 1)}
            aria-label={isKk ? "Алдыңғы слайд" : "Предыдущий слайд"}
          >
            <ArrowLeft className="size-4" />
          </button>
          <span className="tabular-nums font-bold">
            {index + 1} / {slides.length}
          </span>
          <button
            type="button"
            className={s.presenterBtn}
            disabled={index >= slides.length - 1 && (slide.kind !== "quiz" || quizRevealed)}
            onClick={handleAdvance}
            aria-label={isKk ? "Келесі слайд" : "Следующий слайд"}
          >
            <ArrowRight className="size-4" />
          </button>
        </div>

        <div className="hidden max-w-md flex-1 items-center justify-center gap-1.5 overflow-x-auto md:flex">
          {slides.map((sl, i) => (
            <button
              key={sl.id}
              type="button"
              onClick={() => goTo(i)}
              title={`${i + 1}. ${sl.title}`}
              aria-label={`${isKk ? "Слайд" : "Слайд"} ${i + 1}`}
              className={`h-2.5 rounded-full transition-all ${
                i === index ? "w-7 bg-violet-400" : "w-2.5 bg-white/25 hover:bg-white/50"
              }`}
            />
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={s.presenterBtn}
            onClick={() => setTimerRunning((v) => !v)}
            title={isKk ? "Таймерді кідірту / жалғастыру" : "Пауза / продолжить таймер"}
          >
            <Clock className="size-3.5" />
            <span className="tabular-nums">{formatTimer(elapsedSec)}</span>
          </button>
          <button
            type="button"
            className={`${s.presenterBtn} ${showNotes ? s.presenterBtnActive : ""}`}
            onClick={() => setShowNotes((v) => !v)}
            title="N"
          >
            <StickyNote className="size-3.5" /> {isKk ? "Жазбалар" : "Заметки"}
          </button>
          <button
            type="button"
            className={`${s.presenterBtn} ${blackout ? s.presenterBtnActive : ""}`}
            onClick={() => setBlackout((v) => !v)}
            title="B"
          >
            {blackout ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
            {isKk ? "Қара экран" : "Затемнить"}
          </button>
          <button
            type="button"
            className={s.presenterBtn}
            onClick={toggleNativeFullscreen}
            title="F"
            aria-label={isNativeFullscreen ? (isKk ? "Толық экраннан шығу" : "Выйти из полного экрана") : (isKk ? "Толық экран" : "На весь экран")}
          >
            {isNativeFullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </button>
          <button
            type="button"
            className={s.presenterBtn}
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
              onClose(index);
            }}
            aria-label={isKk ? "Көрсетуді аяқтау" : "Закрыть показ"}
          >
            <X className="size-4" /> {isKk ? "Шығу" : "Выход"}
          </button>
        </div>
      </div>
    </div>
  );
}
