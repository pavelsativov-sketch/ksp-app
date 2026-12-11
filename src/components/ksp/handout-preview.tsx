"use client";

import { useCallback, useRef, useState } from "react";
import { Download, Image as ImageIcon, Printer, Settings, X } from "lucide-react";
import type { Handout, Worksheet, WorksheetTask } from "@/lib/handouts/types";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { downloadSheetImages } from "@/lib/handouts/sheet-export";
import { toOopSheet } from "@/lib/handouts/oop";
import { DEFAULT_SETTINGS, SettingsPanel, type PreviewSettings } from "./handout-preview-settings";
import { CrosswordView, FlashcardsView, WorksheetView } from "./handout-views";

export { DEFAULT_SETTINGS, type PreviewSettings } from "./handout-preview-settings";

export function HandoutPreview({
  handout,
  extra,
  title,
  fileName,
  docxBase64,
  onClose,
  meta,
  initialVariant = "student",
}: {
  /** С какого вида открыть лист: ученику, с ответами или для ученика с ООП. */
  initialVariant?: "student" | "key" | "oop";
  handout: Handout;
  /** Второй материал комплекта (памятки после листа) — показывается ниже с разделителем. */
  extra?: Handout;
  title?: string;
  fileName?: string;
  docxBase64?: string;
  onClose: () => void;
  /** Контекст для точечной перегенерации заданий. */
  meta?: { topic: string; subject: string; grade: number; language: "ru" | "kz"; footer?: string };
}) {
  const { t } = useUiLocale();
  const h = t.handouts;
  const [doc, setDoc] = useState<Handout>(handout);
  const [extraDoc, setExtraDoc] = useState<Handout | null>(extra ?? null);
  const [regenBusy, setRegenBusy] = useState<{ part: "main" | "extra"; index: number } | null>(null);
  const [regenError, setRegenError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  const [settings, setSettings] = useState<PreviewSettings>(DEFAULT_SETTINGS);
  const [showSettings, setShowSettings] = useState(false);
  // Один лист в трёх видах, как в папке учителя: ученику, с ответами красным, для ученика с ООП.
  const [variant, setVariant] = useState<"student" | "key" | "oop">(initialVariant);
  const withKey = variant === "key";
  const shown = useCallback((sheet: Worksheet) => (variant === "oop" ? toOopSheet(sheet) : sheet), [variant]);
  const [saving, setSaving] = useState(false);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  async function saveImages() {
    if (!sheetRef.current) return;
    setSaving(true);
    setPrintError(null);
    try {
      await downloadSheetImages(sheetRef.current, (fileName ?? "Лист").replace(/\.docx$/i, ""));
    } catch (error) {
      setPrintError(error instanceof Error ? error.message : h.downloadFailed);
    } finally {
      setSaving(false);
    }
  }

  // Новый сгенерированный материал — сбрасываем правки (корректировка
  // состояния при рендере: новый объект handout означает новую генерацию).
  const [prevHandout, setPrevHandout] = useState(handout);
  const [prevExtra, setPrevExtra] = useState(extra);
  if (prevHandout !== handout || prevExtra !== extra) {
    setPrevHandout(handout);
    setPrevExtra(extra);
    setDoc(handout);
    setExtraDoc(extra ?? null);
    setRegenBusy(null);
    setRegenError(null);
  }

  function patchTask(part: "main" | "extra", index: number, patch: Partial<WorksheetTask>) {
    const apply = (h: Handout): Handout => {
      if (h.kind !== "worksheet") return h;
      return { ...h, tasks: h.tasks.map((t, i) => (i === index ? { ...t, ...patch } : t)) };
    };
    if (part === "main") setDoc((d) => apply(d));
    else setExtraDoc((d) => (d ? apply(d) : d));
  }

  /** Точечная замена задания: тот же тип/этап/баллы, остальное не трогаем. */
  async function regenerateTask(part: "main" | "extra", index: number) {
    const source = part === "main" ? doc : extraDoc;
    if (!source || source.kind !== "worksheet") return;
    const current = source.tasks[index];
    if (!current) return;
    setRegenBusy({ part, index });
    setRegenError(null);
    try {
      const res = await fetch("/api/handouts/regenerate-task", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: meta?.topic ?? source.title.replace(/^Рабочий лист:\s*/, ""),
          subject: meta?.subject ?? "",
          grade: meta?.grade ?? 5,
          language: meta?.language ?? "ru",
          type: current.type,
          stage: current.stage ?? "middle",
          points: current.points,
          avoidPrompts: source.tasks.filter((_, i) => i !== index).map((t) => t.prompt),
          kspContext: source.learningObjectives?.length
            ? { learningObjectives: source.learningObjectives, assessmentCriteria: [], stages: [] }
            : undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.task) throw new Error(data?.error || h.regenFailed);
      patchTask(part, index, data.task as WorksheetTask);
    } catch (e) {
      setRegenError(e instanceof Error ? e.message : h.regenFailed);
    } finally {
      setRegenBusy(null);
    }
  }

  /** Скачивание актуального состояния (с учётом правок) через print-роут. */
  const downloadDoc = useCallback(async (includeAnswers: boolean) => {
    setPrinting(true);
    setPrintError(null);
    try {
      const res = await fetch("/api/handouts/print", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          handout: doc.kind === "worksheet" ? shown(doc) : doc,
          extra: extraDoc?.kind === "worksheet" ? shown(extraDoc) : extraDoc ?? undefined,
          includeAnswers,
          fileName:
            (fileName ?? "handout.docx").replace(/\.docx$/i, "") +
            (variant === "oop" ? " — ООП.docx" : includeAnswers ? ".docx" : " — ученикам.docx"),
        }),
      });
      if (!res.ok) throw new Error("Не удалось собрать документ");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        (fileName ?? "handout.docx").replace(/\.docx$/i, "") +
        (variant === "oop" ? " — ООП.docx" : includeAnswers ? ".docx" : " — ученикам.docx");
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      // Fallback: исходный файл генерации (без правок), если он есть.
      if (includeAnswers && docxBase64) {
        const bytes = Uint8Array.from(atob(docxBase64), (c) => c.charCodeAt(0));
        const blob = new Blob([bytes], {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName ?? "handout.docx";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } else {
        setPrintError(h.downloadFailed);
      }
    } finally {
      setPrinting(false);
    }
  }, [doc, extraDoc, fileName, docxBase64, h.downloadFailed, variant, shown]);

  const showStudentButton = doc.kind !== "flashcards" || (extraDoc != null && extraDoc.kind !== "flashcards");

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="max-w-[900px] rounded-2xl border border-border bg-surface text-foreground shadow-2xl print:border-0 print:bg-white print:shadow-none"
        overlayClassName="overflow-y-auto p-4"
        aria-label={h.previewTitle}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-border bg-[#6d3bea] text-white rounded-t-xl print:hidden">
          <DialogTitle className="font-bold text-sm sm:text-base">{title ?? h.previewTitle}</DialogTitle>
          <div className="flex flex-wrap items-center justify-end gap-2 [&>*]:whitespace-nowrap">
            <button
              type="button"
              onClick={() => setShowSettings((open) => !open)}
              aria-expanded={showSettings}
              aria-controls="preview-settings"
              title={(doc.language ?? "ru") === "kz" ? "Параметрлер" : "Настройки"}
              className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2.5 py-1.5 text-sm hover:bg-white/25 print:hidden"
            >
              <Settings className="w-4 h-4" />
              <span className="sr-only">{(doc.language ?? "ru") === "kz" ? "Параметрлер" : "Настройки"}</span>
            </button>
            {doc.kind !== "crossword" && (
              <button
                type="button"
                onClick={saveImages}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-md bg-white text-[#5a2cd0] px-3 py-1.5 text-sm font-bold hover:bg-violet-100 disabled:opacity-50"
              >
                <ImageIcon className="w-4 h-4" />
                {saving ? "Сохраняем…" : "Картинка PNG"}
              </button>
            )}
            {doc.kind === "worksheet" && (
              <div role="radiogroup" aria-label="Вид листа" className="inline-flex rounded-md bg-white/15 p-0.5 text-sm font-medium">
                {([["student", "Ученику"], ["key", "С ответами"], ["oop", "ООП"]] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={variant === value}
                    onClick={() => setVariant(value)}
                    className={`rounded px-2.5 py-1 ${variant === value ? "bg-white text-[#5a2cd0]" : "text-white hover:bg-white/10"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => downloadDoc(true)}
              disabled={printing}
              className="inline-flex items-center gap-1.5 rounded-md bg-white text-ink px-3 py-1.5 text-sm font-medium hover:bg-violet-100 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {printing ? h.building : h.teacherBtn}
            </button>
            {showStudentButton && (
              <button
                type="button"
                onClick={() => downloadDoc(false)}
                disabled={printing}
                title={h.studentBtnHint}
                className="inline-flex items-center gap-1.5 rounded-md bg-white/15 text-white px-3 py-1.5 text-sm font-medium hover:bg-white/25 disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                {printing ? h.building : h.studentBtn}
              </button>
            )}
            {/* Печать с экрана. Раньше кнопки не было: учитель открывал
                предпросмотр в браузере, печатал его и получал страницу
                с рамками диалога и обрезанными карточками. */}
            <button
              type="button"
              onClick={() => window.print()}
              title={h.printBtn}
              className="inline-flex items-center gap-1.5 rounded-md bg-white/15 text-white px-3 py-1.5 text-sm font-medium hover:bg-white/25 print:hidden"
            >
              <Printer className="w-4 h-4" />
              {h.printBtn}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2.5 py-1.5 text-sm hover:bg-white/25"
              aria-label={h.close}
            >
              <X className="w-4 h-4" />
              {h.close}
            </button>
          </div>
        </div>
        {printError && (
          <p role="alert" className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">{printError}</p>
        )}
        {regenError && (
          <p role="alert" className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">{regenError}</p>
        )}
        {showSettings && (
          <div id="preview-settings">
            <SettingsPanel
              settings={settings}
              onChange={setSettings}
              language={doc.language ?? "ru"}
            />
          </div>
        )}
        <div ref={sheetRef} className="p-4 sm:p-6 print:p-0">
          {doc.kind === "worksheet" && (
            <WorksheetView
              sheet={shown(doc)}
              onRegenerate={variant === "oop" ? undefined : (index) => regenerateTask("main", index)}
              regenBusyIndex={regenBusy?.part === "main" ? regenBusy.index : null}
              onLinkChange={variant === "oop" ? undefined : (index, link) => patchTask("main", index, { link })}
              settings={settings}
              meta={meta}
              withKey={withKey}
            />
          )}
          {doc.kind === "flashcards" && <FlashcardsView set={doc} />}
          {doc.kind === "crossword" && <CrosswordView puzzle={doc} />}
          {extraDoc && (
            <div className="mt-8 border-t-2 border-dashed border-border pt-6">
              {extraDoc.kind === "worksheet" && (
                <WorksheetView
                  sheet={shown(extraDoc)}
                  onRegenerate={variant === "oop" ? undefined : (index) => regenerateTask("extra", index)}
                  regenBusyIndex={regenBusy?.part === "extra" ? regenBusy.index : null}
                  onLinkChange={variant === "oop" ? undefined : (index, link) => patchTask("extra", index, { link })}
                  settings={settings}
                  meta={meta}
                  withKey={withKey}
                />
              )}
              {extraDoc.kind === "flashcards" && <FlashcardsView set={extraDoc} />}
              {extraDoc.kind === "crossword" && <CrosswordView puzzle={extraDoc} />}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
