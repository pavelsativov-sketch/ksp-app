"use client";

import { Image as ImageIcon, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SLIDE_FIELDS, SLIDE_KINDS, slideKindLabel, type DeckSlide, type SlideKind } from "@/lib/materials/deck-types";
import s from "./deck-builder.module.css";

/** Правая панель конструктора: поля выбранного слайда по его макету. */
export function SlideForm({
  slide,
  isKk,
  generatingImage,
  imageProvider,
  onGenerateImage,
  onChange,
}: {
  slide: DeckSlide;
  isKk: boolean;
  generatingImage: boolean;
  imageProvider?: string;
  onGenerateImage: () => void;
  onChange: (patch: Partial<DeckSlide>) => void;
}) {
  const locale = isKk ? "kk" : "ru";
  const fields = SLIDE_FIELDS[slide.kind];
  const has = (name: (typeof fields)[number]) => fields.includes(name);
  return (
    <div className={s.form}>
      <label className={s.field}>{isKk ? "Макет" : "Макет"}
        <select className={s.select} value={slide.kind} onChange={(e) => onChange({ kind: e.target.value as SlideKind })}>
          {SLIDE_KINDS.map((kind) => <option key={kind} value={kind}>{slideKindLabel(kind, locale)}</option>)}
        </select>
      </label>
      <label className={s.field}>
        {slide.kind === "quiz" || slide.kind === "question"
          ? (isKk ? "Сұрақ" : "Вопрос")
          : (isKk ? "Тақырыпша" : "Заголовок")}
        <textarea rows={2} maxLength={200} value={slide.title} onChange={(e) => onChange({ title: e.target.value })} />
      </label>
      {has("lead") && <label className={s.field}>{isKk ? "Қосымша тақырып" : "Подзаголовок"}<input maxLength={400} value={slide.lead} onChange={(e) => onChange({ lead: e.target.value })} /></label>}
      {has("steps") && <label className={s.field}>{isKk ? "Схема блоктары (әр жолға біреуден)" : "Блоки схемы, по одному в строке"}<textarea rows={3} value={slide.steps.join("\n")} onChange={(e) => onChange({ steps: e.target.value.split("\n").slice(0, 4) })} /></label>}
      {has("points") && <label className={s.field}>{slide.kind === "reflection" ? (isKk ? "Бағдаршам жазулары" : "Подписи светофора") : (isKk ? "Тармақтар (әр жолға біреуден)" : "Пункты, по одному в строке")}<textarea rows={5} value={slide.points.join("\n")} onChange={(e) => onChange({ points: e.target.value.split("\n").slice(0, 8) })} /></label>}
      {has("takeaway") && <label className={s.field}>{isKk ? "Төменгі қорытынды жолақ" : "Итог на плашке внизу"}<input maxLength={160} value={slide.takeaway} onChange={(e) => onChange({ takeaway: e.target.value })} placeholder="X = Y" /></label>}
      {has("options") && (
        <fieldset className={s.field}>
          <legend>{isKk ? "Нұсқалар (дұрыс жауапты белгілеңіз)" : "Варианты, отметьте верный. Он подсветится по клику"}</legend>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={s.optionRow}>
              <input type="radio" style={{ width: "auto" }} name={`correct-${slide.id}`} checked={slide.correctIndex === i} onChange={() => onChange({ correctIndex: i })} aria-label={`${isKk ? "Нұсқа" : "Вариант"} ${i + 1}`} />
              <input aria-label={`${isKk ? "Нұсқа" : "Вариант"} ${i + 1}`} maxLength={400} value={slide.options[i] ?? ""} onChange={(e) => { const next = [...slide.options]; next[i] = e.target.value; onChange({ options: next }); }} />
            </div>
          ))}
        </fieldset>
      )}
      {has("imagePrompt") && (
        <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-2.5">
          <label className={s.field}>
            {isKk ? "Иллюстрация сипаттамасы (ЖИ)" : "Картинка ИИ: что нарисовать"}
            <textarea
              rows={2}
              maxLength={600}
              value={slide.imagePrompt}
              onChange={(e) => onChange({ imagePrompt: e.target.value })}
              placeholder={isKk ? "Мысалы: мектеп зертханасындағы тәжірибе, жарқын иллюстрация" : "Например: solar system planets illustration, clean educational style"}
            />
            <span className={s.hint}>
              {isKk ? "Бос болса — слайд суретсіз қалады. Дайын сурет PowerPoint файлына тікелей салынады." : "Сгенерированная картинка сразу видна на слайде и встраивается в PowerPoint без повторной генерации."}
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onGenerateImage}
              disabled={generatingImage}
            >
              {generatingImage ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" /> {isKk ? "Сурет салынуда…" : "Рисуем…"}
                </>
              ) : slide.imageDataUri ? (
                <>
                  <RefreshCw className="size-3.5" /> {isKk ? "Қайта салу" : "Перегенерировать"}
                </>
              ) : (
                <>
                  <ImageIcon className="size-3.5" /> {isKk ? "ЖИ суретін жасау" : "Сгенерировать картинку"}
                </>
              )}
            </Button>
            {slide.imageDataUri && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onChange({ imageDataUri: "" })}
                disabled={generatingImage}
              >
                <Trash2 className="size-3.5" /> {isKk ? "Өшіру" : "Убрать"}
              </Button>
            )}
            {imageProvider && (
              <span className="ml-auto rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                {imageProvider}
              </span>
            )}
          </div>
        </div>
      )}
      <label className={s.field}>
        {isKk ? "Мұғалімге арналған жазбалар" : "Заметки учителя"}
        <textarea rows={3} maxLength={2000} value={slide.notes} onChange={(e) => onChange({ notes: e.target.value })} />
        <span className={s.hint}>{isKk ? "Көрсету режимінде («Жазбалар») және PowerPoint-та көрінеді." : "Видны в режиме показа (клавиша N) и докладчику в PowerPoint."}</span>
      </label>
    </div>
  );
}
