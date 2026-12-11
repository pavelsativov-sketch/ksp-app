"use client";

import { Check, Languages, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { fill } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/types/ksp";
import type { ContentDiff } from "./plan-form-shared";

/** Колонка AI-действий над темой: заполнить, перевести, отменить, учебник и статус генерации. */
export function PlanAiTools({
  language,
  hasTopic,
  aiLoading,
  translating,
  aiApplied,
  aiFilledCount,
  statusLabel,
  ragNote,
  ragWarning,
  textbookPicker,
  onGenerate,
  onTranslate,
  onUndo,
}: {
  language: Language;
  hasTopic: boolean;
  aiLoading: boolean;
  translating: boolean;
  aiApplied: boolean;
  aiFilledCount: number;
  statusLabel: string;
  ragNote: string | null;
  ragWarning: boolean;
  textbookPicker: React.ReactNode;
  onGenerate: () => void;
  onTranslate: () => void;
  onUndo: () => void;
}) {
  const { t } = useUiLocale();
  const g = t.planEditor.goals;
  const f = t.lessonPlan.form;
  return (
    <div className="flex flex-col items-end gap-2 shrink-0">
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" onClick={onGenerate} disabled={aiLoading}>
          {aiLoading ? <Loader2 className="animate-spin" /> : <Sparkles />}
          {g.aiFill}
        </Button>
        {hasTopic && (
          <Button type="button" variant="outline" onClick={onTranslate} disabled={aiLoading || translating} title={f.translateTitle}>
            {translating ? <Loader2 className="animate-spin" /> : <Languages className="w-4 h-4" />}
            {language === "ru" ? f.translateToKz : f.translateToRu}
          </Button>
        )}
        {aiApplied && !aiLoading && (
          <Button type="button" variant="outline" onClick={onUndo}>
            {g.aiUndo}
          </Button>
        )}
      </div>
      {textbookPicker}
      {aiApplied && !aiLoading && aiFilledCount > 0 && (
        <div className="text-xs text-emerald-700">{fill(g.aiFilled, { n: aiFilledCount })}</div>
      )}
      {aiLoading && (
        // Подпись и процент берутся с сервера: экранный диктор читает реальный этап, а не текст из таймера.
        <div className="text-xs text-muted-foreground" role="status" aria-live="polite">{statusLabel}</div>
      )}
      {ragNote && <div className={`text-xs ${ragWarning ? "text-warning" : "text-emerald-700"}`} role="status">{ragNote}</div>}
    </div>
  );
}

/** AI-результат не применяется молча: учитель видит список полей и подтверждает. */
export function PlanAiPreviewDialog({ diff, onReject, onApply }: { diff: ContentDiff; onReject: () => void; onApply: () => void }) {
  const { t } = useUiLocale();
  const d = t.planEditor.aiDialog;
  return (
    // Escape и клик по фону равносильны «Отклонить» — изменения не применяются молча.
    <Dialog open onOpenChange={(open) => { if (!open) onReject(); }}>
      <DialogContent className="max-w-2xl rounded-xl bg-surface p-5 shadow-2xl" overlayClassName="overflow-y-auto p-4" aria-label={d.aria}>
        <DialogTitle className="text-lg font-bold">{fill(d.title, { n: diff.length })}</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">{d.desc}</DialogDescription>
        <ul className="mt-4 max-h-[50vh] space-y-2 overflow-y-auto">
          {diff.slice(0, 20).map((item) => (
            <li key={item.label} className="rounded-md border border-border px-3 py-2 text-sm">
              <p className="font-medium">
                {item.label}{" "}
                <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] ${item.filled ? "bg-emerald-100 text-emerald-800" : "bg-warning-soft text-warning"}`}>
                  {item.filled ? d.tagNew : d.tagOverwrite}
                </span>
              </p>
              <p className="mt-1 text-muted-foreground">{item.preview}</p>
            </li>
          ))}
        </ul>
        {diff.length > 20 && <p className="mt-2 text-xs text-muted-foreground">{fill(d.more, { n: diff.length - 20 })}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={onReject} type="button">{d.reject}</Button>
          <Button onClick={onApply} type="button"><Check /> {fill(d.apply, { n: diff.length })}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
