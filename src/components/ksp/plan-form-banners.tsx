"use client";

import Link from "next/link";
import { AlertTriangle, Lightbulb, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { fill } from "@/lib/i18n/dictionaries";
import type { PlanConflictSnapshot } from "@/app/actions/plans";
import type { RecoveredDraft } from "./hooks/use-plan-draft";
import { formatSavedAt } from "./plan-form-shared";

/** Локальная копия другой версии: учитель выбирает, с какой продолжить. */
export function RecoveredDraftBanner({ draft, planId, onUseLocal, onUseServer }: {
  draft: RecoveredDraft;
  planId?: string;
  onUseLocal: () => void;
  onUseServer: () => void;
}) {
  const { t } = useUiLocale();
  const s = t.planEditor.save;
  return (
    <section role="alert" className="space-y-3 rounded-2xl border border-border bg-primary-soft p-4 text-sm text-ink">
      <h2 className="font-semibold">{s.staleDraftTitle}</h2>
      <p>{fill(s.staleDraftDescription, { localAt: formatSavedAt(draft.savedAt), serverAt: formatSavedAt(draft.currentUpdatedAt) })}</p>
      <p>{s.staleDraftWarning}</p>
      <div className="flex flex-wrap items-center gap-2">
        {planId && <Link className="text-primary underline underline-offset-4" href={`/plans/${planId}/history`}>{s.compareHistory}</Link>}
        <Button type="button" onClick={onUseLocal}>{s.useLocalCopy}</Button>
        <Button type="button" variant="outline" onClick={onUseServer}>{s.useServerCopy}</Button>
      </div>
    </section>
  );
}

/** Серверная версия новее: автоматической перезаписи нет, нужен явный выбор. */
export function ConflictBanner({ loading, loadError, snapshot, localTitle, localTopic, onRetry, onKeepLocal, onLoadServer }: {
  loading: boolean;
  loadError: string | null;
  snapshot: PlanConflictSnapshot | null;
  localTitle: string;
  localTopic: string;
  onRetry: () => void;
  onKeepLocal: () => void;
  onLoadServer: () => void;
}) {
  const { t } = useUiLocale();
  const s = t.planEditor.save;
  return (
    <section role="alert" className="space-y-3 rounded-2xl border border-border bg-primary-soft p-4 text-sm text-ink">
      <h2 className="font-semibold">{s.conflictTitle}</h2>
      <p>{s.conflictDescription}</p>
      {loading && <p role="status" className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" />{s.saving}</p>}
      {loadError && (
        <div className="flex flex-wrap items-center gap-2">
          <p>{loadError}</p>
          <Button type="button" variant="outline" onClick={onRetry}>{s.retryDraft}</Button>
        </div>
      )}
      {snapshot && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-white/70 p-3">
              <p className="font-semibold">{s.localVersionLabel}</p>
              <p>{localTitle || "—"} · {localTopic || "—"}</p>
            </div>
            <div className="rounded-xl border border-border bg-white/70 p-3">
              <p className="font-semibold">{s.serverVersionLabel}</p>
              <p>{snapshot.title || "—"} · {snapshot.content.topic || "—"}</p>
              <p className="mt-1 text-xs">{formatSavedAt(snapshot.updated_at)}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link className="mr-auto text-primary underline underline-offset-4" href={`/plans/${snapshot.id}/history`}>{s.compareHistory}</Link>
            <Button type="button" variant="outline" onClick={onKeepLocal}>{s.keepLocal}</Button>
            <Button type="button" onClick={onLoadServer}>{s.loadServer}</Button>
          </div>
        </>
      )}
    </section>
  );
}

export type SaveErrorHint = "metaProfile" | "goalsTopic" | "metaTitle";

const HINT_KEYS = { metaProfile: "hintMetaProfile", goalsTopic: "hintGoalsTopic", metaTitle: "hintMetaTitle" } as const;

/** Ошибка сохранения с подсказкой, куда перейти. Подсказка выбирается кодом, а не текстом ошибки. */
export function SaveErrorBanner({ error, hint }: { error: string; hint: SaveErrorHint | null }) {
  const { t } = useUiLocale();
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4">
      <AlertTriangle className="mt-0.5 size-5 shrink-0 text-red-600" />
      <div className="text-sm text-red-700">
        <p className="font-medium">{error}</p>
        {hint && (
          <p className="mt-1 flex items-start gap-1 text-xs text-red-600">
            <Lightbulb className="mt-0.5 size-3 shrink-0" />
            <span>{t.planEditor.errors[HINT_KEYS[hint]]}</span>
          </p>
        )}
      </div>
    </div>
  );
}
