"use client";

import { useState } from "react";
import { Loader2, Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { fill } from "@/lib/i18n/dictionaries";
import type { DeckSlide } from "@/lib/materials/deck-types";
import { PRESENTON_TEMPLATES, PRESENTON_TEMPLATE_LABELS, type PresentonTemplateId } from "@/lib/materials/presenton";

/**
 * Необязательная «Дизайнерская тема» через Presenton. Основной путь к PowerPoint —
 * конструктор; этот блок показывается, только если сервер настроил ключ Presenton.
 */
export function DeckPresentonOption({
  planId,
  topic,
  slides,
  disabled,
  onBusyChange,
  onResult,
}: {
  planId: string;
  topic: string;
  /** Слайды конструктора; пусто — Presenton соберёт презентацию по КСП сам. */
  slides: DeckSlide[];
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onResult: (result: { message?: string; error?: string }) => void;
}) {
  const { locale, t } = useUiLocale();
  const d = t.lessonPlan.deck;
  const [template, setTemplate] = useState<PresentonTemplateId>("modern");
  const [slideCount, setSlideCount] = useState(8);
  const [busy, setBusy] = useState(false);

  async function build() {
    setBusy(true);
    onBusyChange(true);
    onResult({});
    try {
      const res = await fetch("/api/materials/presenton", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId,
          template,
          slideCount: slides.length > 0 ? Math.min(12, Math.max(4, slides.length)) : slideCount,
          ...(slides.length > 0 ? { slides } : {}),
        }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error ?? d.designFailed);
      }
      const engine = res.headers.get("X-Deck-Engine");
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `${fill(d.fileName, { topic })} (AI).pptx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      onResult({ message: engine === "presenton-v3" ? d.designDone : d.designFallbackDone });
    } catch (e) {
      onResult({ error: e instanceof Error ? e.message : d.genericError });
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <details className="rounded-2xl border border-border bg-surface p-4 text-left text-sm">
      <summary className="inline-flex cursor-pointer items-center gap-2 font-semibold">
        <Palette className="size-4 text-primary" aria-hidden="true" /> {d.designTheme}
      </summary>
      <p className="mt-2 text-xs text-muted-foreground">{d.designThemeText}</p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs font-medium">
          {d.designTemplate}
          <select
            value={template}
            onChange={(e) => setTemplate(e.target.value as PresentonTemplateId)}
            disabled={busy}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
          >
            {PRESENTON_TEMPLATES.map((tpl) => (
              <option key={tpl} value={tpl}>{PRESENTON_TEMPLATE_LABELS[tpl][locale === "kk" ? "kk" : "ru"]}</option>
            ))}
          </select>
        </label>
        {slides.length === 0 && (
          <label className="grid gap-1 text-xs font-medium">
            {d.designSlides}
            <select
              value={slideCount}
              onChange={(e) => setSlideCount(Number(e.target.value))}
              disabled={busy}
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
            >
              {[6, 8, 10, 12].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
        <Button type="button" variant="outline" onClick={() => void build()} disabled={busy || disabled}>
          {busy ? <><Loader2 className="animate-spin" /> {d.designBusy}</> : <><Palette /> {d.designBuild}</>}
        </Button>
      </div>
    </details>
  );
}
