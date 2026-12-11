"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Save, Loader2, Check, AlertTriangle, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  type KspContent,
  type Visibility,
  type Language,
  type SchoolProfile,
  emptyKsp,
  type SubjectRow,
} from "@/lib/types/ksp";
import { TextbookPicker } from "./textbook-picker";
import { mergeAiIntoKsp } from "@/lib/ai/merge";
import { savePlanAction, saveDraftAction, deleteDraftAction, type SavePlanInput } from "@/app/actions/plans";
import { computeProgress, collectWarnings } from "@/lib/ksp/plan-progress";
import { usePlanDraft } from "./hooks/use-plan-draft";
import { usePlanAi } from "./hooks/use-plan-ai";
import { usePlanConflict } from "./hooks/use-plan-conflict";
import { usePlanTranslation } from "./hooks/use-plan-translation";
import { PlanSidebar, type SidebarSection } from "./plan-sidebar";
import { AiLoadingOverlay } from "./ai-loading";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { fill } from "@/lib/i18n/dictionaries";
import { AiContextCard } from "./ai-context-card";
import { ChatPanel } from "./chat-panel";
import { diffContent, formatSavedAt, sameEditableDraft, type ContentDiff, type SetContent } from "./plan-form-shared";
import { PlanFormMetaTab, type PlanFormClass } from "./plan-form-meta";
import { PlanFormGoalsTab } from "./plan-form-goals";
import { PlanFormContextTab } from "./plan-form-context";
import { PlanFormFlowTab } from "./plan-form-flow";
import { PlanFormEvaluationTab } from "./plan-form-evaluation";
import { PlanAiPreviewDialog, PlanAiTools } from "./plan-form-ai";
import { ConflictBanner, RecoveredDraftBanner, SaveErrorBanner, type SaveErrorHint } from "./plan-form-banners";

type PlanTab = "meta" | "goals" | "context" | "flow" | "evaluation";

interface PlanFormProps {
  initialPlan?: Partial<SavePlanInput> & { id?: string; updated_at?: string };
  subjects: SubjectRow[];
  initialTab?: PlanTab;
  /** Классы и группы учителя для привязки плана. */
  classes?: PlanFormClass[];
  /** Isolates example local drafts without assigning a server plan ID. */
  exampleKey?: string;
}

export function PlanForm({ initialPlan, subjects, classes = [], exampleKey, initialTab = "meta" }: PlanFormProps) {
  const router = useRouter();
  const { t, locale } = useUiLocale();
  const pe = t.planEditor;
  const lf = t.lessonPlan.form;
  const aiHistoryKey = initialPlan?.id ?? (exampleKey ? `example:${exampleKey}` : "unsaved");
  const expectedUpdatedAt = useRef(initialPlan?.updated_at);
  const [isPending, startTransition] = useTransition();
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [serverSavedAt, setServerSavedAt] = useState<string | null>(initialPlan?.updated_at ?? null);
  const conflict = usePlanConflict(pe.errors.draftFailed);
  const translation = usePlanTranslation(lf.translateFailed);
  /**
   * Код подсказки под ошибкой сохранения.
   *
   * Раньше подсказка выбиралась поиском русской подстроки в тексте ошибки.
   * При казахском интерфейсе подстрока не совпадала — и подсказка молча пропадала.
   * Теперь условие задаётся кодом, а не текстом.
   */
  const [saveErrorHint, setSaveErrorHint] = useState<SaveErrorHint | null>(null);
  const [draftStatus, setDraftStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [showValidation, setShowValidation] = useState(false);
  const [textbookId, setTextbookId] = useState<string | null>(null);
  const [armanpvId, setArmanpvId] = useState<string | null>(null);
  const [previousTopic, setPreviousTopic] = useState<string>("");
  const [previousHomework, setPreviousHomework] = useState<string>("");
  // Снапшот контента до AI-заполнения — для кнопки «Отменить».
  const aiUndoRef = useRef<KspContent | null>(null);
  const [aiApplied, setAiApplied] = useState(false);
  const [aiFilledCount, setAiFilledCount] = useState(0);
  // AI-результат, ожидающий подтверждения: показываем дифф до применения.
  const [pendingAi, setPendingAi] = useState<{ merged: KspContent; diff: ContentDiff } | null>(null);
  const {
    state,
    setState,
    getLatestState,
    draftSaved,
    localDraftStatus,
    lastLocalSavedAt,
    isOnline,
    recoveredDraft,
    clearDraft,
    saveDraftNow,
    setServerUpdatedAt,
    restoreRecoveredDraft,
    discardRecoveredDraft,
  } = usePlanDraft(initialPlan?.id ?? (exampleKey ? `example:${exampleKey}` : undefined), {
    id: initialPlan?.id,
    title: initialPlan?.title ?? "",
    subjectId: initialPlan?.subject_id ?? subjects[0]?.id ?? "",
    grade: initialPlan?.grade ?? 5,
    quarter: initialPlan?.quarter ?? null,
    classId: initialPlan?.class_id ?? "",
    section: initialPlan?.section ?? "",
    visibility: (initialPlan?.visibility as Visibility) ?? "private",
    language: (initialPlan?.language as Language) ?? "ru",
    content: initialPlan?.content ?? emptyKsp(),
  }, initialPlan?.updated_at);

  const { id: planId, title, subjectId, grade, quarter, classId, section, visibility, language, content } = state;
  const schoolProfile = content.schoolProfile ?? "";
  // Сохранение недоступно, пока не разрешены восстановленная копия или конфликт версий.
  const saveBlocked = Boolean(recoveredDraft) || conflict.blocking;

  // Флаг «есть несохранённые изменения» — для предупреждения при выходе.
  // Снапшот обновляется после каждого успешного полного сохранения.
  const initialSnapshotRef = useRef<string | null>(null);
  if (initialSnapshotRef.current === null) {
    initialSnapshotRef.current = JSON.stringify(state);
  }
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    setDirty(JSON.stringify(getLatestState()) !== initialSnapshotRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  async function handleCancel() {
    // Серверный черновик нового плана удаляем, чтобы он не оставался в архиве
    // как «(без названия)». Ошибку удаления игнорируем — не блокируем выход.
    if (planId) {
      await deleteDraftAction(planId).catch(() => null);
    }
    router.back();
  }

  function keepLocalConflictVersion() {
    const snapshot = conflict.snapshot;
    if (!snapshot) return;
    expectedUpdatedAt.current = snapshot.updated_at;
    setServerUpdatedAt(snapshot.updated_at);
    setServerSavedAt(snapshot.updated_at);
    const next = { ...getLatestState(), id: snapshot.id };
    setState(next);
    saveDraftNow(next);
    conflict.clear();
    setSaveError(null);
    setSaveNotice(pe.save.localKept);
    setDraftStatus("idle");
  }

  function useLatestServerVersion() {
    const latest = conflict.snapshot;
    if (!latest) return;
    expectedUpdatedAt.current = latest.updated_at;
    setServerUpdatedAt(latest.updated_at);
    setServerSavedAt(latest.updated_at);
    setState({
      id: latest.id,
      title: latest.title,
      subjectId: latest.subject_id ?? "",
      grade: latest.grade,
      quarter: latest.quarter,
      classId: latest.class_id ?? "",
      section: latest.section ?? "",
      visibility: latest.visibility,
      language: latest.language,
      content: latest.content,
    });
    clearDraft();
    conflict.clear();
    setSaveError(null);
    setSaveNotice(pe.save.serverLoaded);
    setDraftStatus("idle");
  }

  // ── Серверный черновик: сохраняет недозаполненный план на сервере ──
  async function saveDraft() {
    if (saveBlocked) return;
    setDraftStatus("saving");
    setSaveNotice(null);
    const submitted = state;
    try {
      const res = await saveDraftAction({
        id: planId,
        expected_updated_at: expectedUpdatedAt.current,
        title,
        subject_id: subjectId || null,
        grade,
        quarter,
        class_id: classId || null,
        section: section || null,
        visibility: "private",
        language,
        content,
      });
      if ("error" in res) {
        setDraftStatus("error");
        setSaveError(res.error);
        if (res.code === "conflict") void conflict.load(planId);
      } else {
        // Запоминаем id нового плана, чтобы повторное сохранение обновляло
        // тот же документ, а не плодило дубликаты.
        const latest = getLatestState();
        const changedWhileSaving = !sameEditableDraft(latest, submitted);
        const next = { ...latest, id: res.id };
        setState(next);
        if (res.updated_at) {
          expectedUpdatedAt.current = res.updated_at;
          setServerUpdatedAt(res.updated_at);
          setServerSavedAt(res.updated_at);
        }
        setDraftStatus("saved");
        setSaveError(null);
        if (changedWhileSaving) {
          setSaveNotice(pe.save.newerEditsKept);
          if (res.updated_at) saveDraftNow(next);
        } else {
          clearDraft();
        }
      }
    } catch {
      setDraftStatus("error");
      setSaveError(pe.errors.draftFailed);
    }
  }

  const setContent: SetContent = (newContentOrUpdater) => {
    setState((prev) => ({
      ...prev,
      content: typeof newContentOrUpdater === "function" ? newContentOrUpdater(prev.content) : newContentOrUpdater,
    }));
  };

  const { generateWithAi, replayRun, canReplayExactly, runHistory, aiLoading, aiError, ragNote, lastRunContext, progress: aiProgress, cancelAi } = usePlanAi({ historyKey: aiHistoryKey });

  // Профиль школы берём из localStorage только пока он не выбран пользователем
  // (и не восстановлен из серверного черновика). Единый источник истины —
  // state.content.schoolProfile, поэтому восстановление не затирает выбор.
  useEffect(() => {
    if (schoolProfile) return;
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem("ksp-school-profile");
        if (saved === "emn" || saved === "ogn") {
          setState((prev) =>
            prev.content.schoolProfile ? prev : {
              ...prev,
              content: { ...prev.content, schoolProfile: saved },
            },
          );
        }
      } catch {
        // Storage is optional; the user can choose a profile in the form.
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [schoolProfile, setState]);

  function chooseSchoolProfile(profile: SchoolProfile) {
    setContent((prev) => ({ ...prev, schoolProfile: profile }));
    try {
      window.localStorage.setItem("ksp-school-profile", profile);
    } catch {
      // The plan itself still retains the selected profile.
    }
  }

  // Этап генерации приходит с сервера (aiProgress), а не из таймера на клиенте.
  const currentStageLabel = aiProgress?.label ?? pe.aiSteps[0];

  const subjectName = subjects.find((s) => s.id === subjectId)?.name_ru ?? pe.subjectFallback;
  const aiContext = { topic: content.topic, subject: subjectName, grade, language };

  const progress = useMemo(() => computeProgress(content, title), [content, title]);
  const warnings = useMemo(
    () => collectWarnings({ title, topic: content.topic, content }, pe.warningItems),
    [title, content, pe.warningItems],
  );

  // ── Sidebar sections: completion status per tab ──
  const sidebarSections: SidebarSection[] = useMemo(() => {
    const isNonEmptyStr = (v: unknown) => typeof v === "string" && v.trim().length > 0;
    const isNonEmptyArr = (v: unknown) => Array.isArray(v) && v.length > 0;
    const completed: Record<PlanTab, boolean> = {
      meta: isNonEmptyStr(title) && !!schoolProfile,
      goals: isNonEmptyStr(content.topic) && isNonEmptyArr(content.learningObjectives),
      context: isNonEmptyStr(content.values) || isNonEmptyStr(content.priorKnowledge),
      flow: isNonEmptyStr(content.stages?.beginning?.teacherActions) ||
        isNonEmptyStr(content.stages?.middle?.teacherActions) ||
        isNonEmptyStr(content.stages?.end?.teacherActions),
      evaluation: isNonEmptyStr(content.evaluation?.formativeAssessment) || isNonEmptyStr(content.evaluation?.reflection),
    };
    return (Object.keys(completed) as PlanTab[]).map((id) => ({
      id,
      label: pe.tabs[id],
      completed: completed[id],
      active: activeTab === id,
    }));
  }, [title, schoolProfile, content, activeTab, pe.tabs]);

  // ── Keyboard shortcuts: Ctrl+S = save, Ctrl+Z = undo AI ──
  const saveRef = useRef<() => void>(() => {});
  const undoAiRef = useRef<() => void>(() => {});
  const saveBusyRef = useRef(false);
  // Свежие ссылки на обработчики пишутся в эффекте: доступ к ref во время
  // рендера запрещён правилом react-hooks/refs.
  useEffect(() => {
    saveRef.current = save;
    undoAiRef.current = undoAiGenerate;
    saveBusyRef.current = isPending || draftStatus === "saving";
  });

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // Don't trigger shortcuts when typing in inputs (except Ctrl+S)
      const target = e.target as HTMLElement;
      const isInput = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        // Пока сохранение в полёте — игнорируем: повторный Ctrl+S дублировал
        // бы план (id ещё не присвоен) или ловил PLAN_CONFLICT.
        if (!saveBusyRef.current) saveRef.current();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "z" && !isInput) {
        e.preventDefault();
        undoAiRef.current();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  function previewAiContent(aiContent: NonNullable<Awaited<ReturnType<typeof generateWithAi>>>) {
    const currentContent = getLatestState().content;
    const merged = mergeAiIntoKsp(currentContent, aiContent);
    const diff = diffContent(currentContent, merged, t);
    if (diff.length === 0) {
      setSaveError(pe.errors.aiNoChanges);
      return;
    }
    // Candidate remains a preview; a teacher must explicitly apply it.
    setPendingAi({ merged, diff });
  }

  async function handleAiGenerate() {
    // Предупреждение о профиле школы для 10-11 классов (критично для ТУП).
    if (!schoolProfile && (grade === 10 || grade === 11)) {
      setSaveError(pe.errors.schoolProfileRequired);
      setActiveTab("meta");
      return;
    }
    setSaveError(null);
    const aiContent = await generateWithAi({
      grade,
      subjectName,
      topic: content.topic,
      // Коды целей важны для привязки: AI размечает ими задания и дескрипторы.
      learningObjectives: content.learningObjectives.map((o) => (o.code ? `${o.code} — ${o.text}` : o.text)),
      language,
      schoolProfile: schoolProfile || undefined,
      section: section || undefined,
      previousTopic: previousTopic || undefined,
      previousHomework: previousHomework || undefined,
      textbookId,
      armanpvId,
      planRevision: expectedUpdatedAt.current ?? null,
    });

    if (aiContent) previewAiContent(aiContent);
  }

  async function replayAiRun(runId: string) {
    setSaveError(null);
    const aiContent = await replayRun(runId);
    if (aiContent) previewAiContent(aiContent);
  }

  function applyPendingAi() {
    if (!pendingAi) return;
    aiUndoRef.current = content;
    setContent(pendingAi.merged);
    setAiFilledCount(pendingAi.diff.length);
    setAiApplied(true);
    setPendingAi(null);
  }

  function undoAiGenerate() {
    if (!aiUndoRef.current) return;
    setContent(aiUndoRef.current);
    aiUndoRef.current = null;
    setAiApplied(false);
  }

  async function handleTranslateMirrorKsp() {
    const targetLanguage = language === "ru" ? "kz" : "ru";
    setSaveError(null);
    setSaveNotice(null);
    const { data, error } = await translation.translate({ targetLanguage, grade, subject: subjectName, title, section, content });
    if (!data) {
      setSaveError(error ?? lf.translateFailed);
      return;
    }
    aiUndoRef.current = content;
    setState((prev) => ({
      ...prev,
      language: targetLanguage,
      title: data.title || prev.title,
      section: data.section ?? prev.section,
      content: { ...data.content, schoolProfile: prev.content.schoolProfile },
    }));
    setAiApplied(true);
    setSaveNotice(targetLanguage === "kz" ? lf.translatedKz : lf.translatedRu);
  }

  function save() {
    if (saveBlocked) return;
    setSaveError(null);
    setSaveErrorHint(null);
    setSaveNotice(null);
    setShowValidation(true);
    if (!title.trim()) {
      setActiveTab("meta");
      setSaveError(pe.errors.titleRequired);
      setSaveErrorHint("metaTitle");
      return;
    }
    if (!content.topic.trim()) {
      setActiveTab("goals");
      setSaveError(pe.errors.topicRequired);
      setSaveErrorHint("goalsTopic");
      return;
    }
    if (!schoolProfile) {
      setActiveTab("meta");
      setSaveError(pe.errors.schoolProfileSave);
      setSaveErrorHint("metaProfile");
      return;
    }
    const payload: SavePlanInput = {
      id: planId,
      expected_updated_at: expectedUpdatedAt.current,
      title: title.trim(),
      subject_id: subjectId || null,
      grade: Number(grade),
      quarter,
      class_id: classId || null,
      section: section || null,
      visibility,
      language,
      content: { ...content, schoolProfile: schoolProfile as SchoolProfile },
    };
    const submitted = state;
    startTransition(async () => {
      const res = await savePlanAction(payload);
      if ("error" in res && res.error) {
        setSaveError(res.error);
        if (res.code === "conflict") void conflict.load(planId);
      } else if ("id" in res && res.id) {
        const latest = getLatestState();
        const changedWhileSaving = !sameEditableDraft(latest, submitted);
        const next = { ...latest, id: res.id };
        if (res.updated_at) {
          expectedUpdatedAt.current = res.updated_at;
          setServerUpdatedAt(res.updated_at);
          setServerSavedAt(res.updated_at);
        }
        setState(next);
        if (changedWhileSaving) {
          setSaveNotice(pe.save.newerEditsKept);
          if (res.updated_at) saveDraftNow(next);
        } else {
          clearDraft();
          // Остаёмся в редакторе: у учителя есть возможность продолжить правки,
          // а не быть выброшенным на страницу просмотра после каждого сохранения.
          initialSnapshotRef.current = JSON.stringify(next);
          setDirty(false);
        }
      }
    });
  }

  const saveDisabled = isPending || draftStatus === "saving" || saveBlocked;
  const ragWarning = lastRunContext?.rag.status === "unavailable" || lastRunContext?.rag.status === "degraded";

  return (
    <div className="flex flex-col gap-6 md:flex-row">
      <PlanSidebar
        sections={sidebarSections}
        onSectionClick={setActiveTab}
        progress={progress}
      />

      <div className="min-w-0 flex-1 space-y-6">
        {showValidation && warnings.length > 0 && (
          <div className="flex items-start gap-3 rounded-2xl border border-border bg-primary-soft p-4">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" />
            <div className="text-sm text-ink">
              <p className="font-medium mb-1">{fill(pe.warningsTitle, { n: warnings.length })}</p>
              <ul className="list-disc pl-5 space-y-0.5">
                {warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <div className="sticky top-3 z-10 rounded-2xl border border-border bg-surface/95 p-4 backdrop-blur">
          <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
            <span>{fill(pe.progress, { percent: progress.percent, done: progress.done, total: progress.total })}</span>
            <span className="flex items-center gap-1 text-success">
              {draftSaved && (
                <>
                  <Check className="w-3 h-3" /> {pe.draftSavedBadge}
                </>
              )}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-all duration-500"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="flex-wrap md:flex-nowrap">
            {(Object.keys(pe.tabs) as PlanTab[]).map((tab) => (
              <TabsTrigger key={tab} value={tab}>{pe.tabs[tab]}</TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="meta" className="space-y-6">
            <PlanFormMetaTab
              state={state}
              setState={setState}
              subjects={subjects}
              classes={classes}
              showValidation={showValidation}
              onChooseSchoolProfile={chooseSchoolProfile}
            />
          </TabsContent>

          <TabsContent value="goals" className="space-y-6">
            <PlanFormGoalsTab
              content={content}
              setContent={setContent}
              aiContext={aiContext}
              showValidation={showValidation}
              subjectId={subjectId}
              schoolProfile={schoolProfile}
              planId={planId}
              aiError={aiError}
              previousTopic={previousTopic}
              onPreviousTopicChange={setPreviousTopic}
              onPickPrevious={(rp) => {
                setPreviousTopic(rp.topic);
                setPreviousHomework(rp.homework || "");
                if (rp.section && !section) setState((prev) => ({ ...prev, section: rp.section ?? "" }));
              }}
              topicTools={
                <PlanAiTools
                  language={language}
                  hasTopic={Boolean(content.topic.trim())}
                  aiLoading={aiLoading}
                  translating={translation.translating}
                  aiApplied={aiApplied}
                  aiFilledCount={aiFilledCount}
                  statusLabel={`${currentStageLabel}${aiProgress ? ` — ${aiProgress.percent}%` : ` ${pe.aiTiming}`}`}
                  ragNote={ragNote}
                  ragWarning={ragWarning}
                  onGenerate={() => void handleAiGenerate()}
                  onTranslate={() => void handleTranslateMirrorKsp()}
                  onUndo={undoAiGenerate}
                  textbookPicker={
                    <TextbookPicker
                      value={textbookId}
                      onChange={setTextbookId}
                      armanpvId={armanpvId}
                      onArmanPvChange={setArmanpvId}
                      grade={grade}
                      subjectId={subjectId}
                      subjectName={subjectName}
                      language={language}
                    />
                  }
                />
              }
              aiContextCard={lastRunContext && !aiLoading ? (
                <AiContextCard context={lastRunContext} locale={locale} history={runHistory} canReplayExactly={canReplayExactly} onReplay={(runId) => { void replayAiRun(runId); }} />
              ) : null}
            />
          </TabsContent>

          <TabsContent value="context" className="space-y-6">
            <PlanFormContextTab content={content} setContent={setContent} aiContext={aiContext} />
          </TabsContent>

          <TabsContent value="flow" className="space-y-6">
            <PlanFormFlowTab content={content} setContent={setContent} aiContext={aiContext} />
          </TabsContent>

          <TabsContent value="evaluation" className="space-y-6">
            <PlanFormEvaluationTab content={content} setContent={setContent} aiContext={aiContext} />
          </TabsContent>
        </Tabs>

        {recoveredDraft && (
          <RecoveredDraftBanner
            draft={recoveredDraft}
            planId={planId}
            onUseLocal={() => { restoreRecoveredDraft(); setSaveNotice(pe.save.localKept); }}
            onUseServer={() => { discardRecoveredDraft(); setSaveNotice(pe.save.serverLoaded); }}
          />
        )}

        {conflict.blocking && (
          <ConflictBanner
            loading={conflict.loading}
            loadError={conflict.loadError}
            snapshot={conflict.snapshot}
            localTitle={title}
            localTopic={content.topic}
            onRetry={() => void conflict.load(planId ?? initialPlan?.id)}
            onKeepLocal={keepLocalConflictVersion}
            onLoadServer={useLatestServerVersion}
          />
        )}

        {saveNotice && <p role="status" className="rounded-xl border border-success bg-success-soft p-3 text-sm text-success">{saveNotice}</p>}

        {saveError && <SaveErrorBanner error={saveError} hint={saveErrorHint} />}

        <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 text-xs text-muted-foreground" aria-live="polite">
          {!isOnline && <span className="text-warning">{pe.save.offline}</span>}
          {localDraftStatus === "saving" && <span className="flex items-center gap-1"><Loader2 className="size-3 animate-spin" />{pe.save.localSaving}</span>}
          {localDraftStatus === "saved" && <span className="flex items-center gap-1 text-success"><Check className="size-3" />{pe.save.localSaved}</span>}
          {localDraftStatus === "error" && <span className="text-red-600">{pe.save.localFailed}</span>}
          {localDraftStatus === "error" && !recoveredDraft && (
            <button type="button" className="text-primary underline underline-offset-2" onClick={() => saveDraftNow()}>
              {pe.save.retryLocal}
            </button>
          )}
          {lastLocalSavedAt && localDraftStatus !== "error" && <span>{fill(pe.save.localSavedAt, { at: formatSavedAt(lastLocalSavedAt) })}</span>}
          {serverSavedAt && <span>{fill(pe.save.serverSavedAt, { at: formatSavedAt(serverSavedAt) })}</span>}
          {draftStatus === "saving" && (
            <span className="flex items-center gap-1">
              <Loader2 className="size-3 animate-spin" />
              {pe.save.saving}
            </span>
          )}
          {draftStatus === "saved" && (
            <span className="flex items-center gap-1 text-success">
              <Check className="size-3" />
              {pe.save.allSaved}
            </span>
          )}
        </div>

        <div className="sticky bottom-3 flex flex-wrap items-center justify-end gap-2 rounded-2xl border border-border bg-surface p-3 shadow-card">
          {draftStatus === "saved" && <span className="mr-auto text-xs text-success">{pe.save.draftServer}</span>}
          {draftStatus === "saved" && planId && (
            <Link href={`/plans/${planId}`} className="ml-3 text-xs text-ink underline-offset-2 hover:underline">
              {pe.save.viewPlan}
            </Link>
          )}
          {draftStatus === "saving" && <span className="mr-auto text-xs text-muted-foreground">{pe.save.savingDraft}</span>}
          {draftStatus === "error" && <span className="mr-auto text-xs text-red-600">{pe.save.draftFailedShort}</span>}
          {aiApplied && (
            <Button variant="outline" onClick={undoAiGenerate} type="button" title={pe.save.undoAiTitle}>
              <Undo2 />
              {pe.save.undoAi}
            </Button>
          )}
          <Button variant="outline" onClick={() => void handleCancel()} type="button">
            {pe.save.cancel}
          </Button>
          <Button variant="outline" onClick={() => void saveDraft()} disabled={saveDisabled} type="button">
            {draftStatus === "error" ? pe.save.retryDraft : pe.save.saveDraft}
          </Button>
          <Button onClick={save} disabled={saveDisabled} type="button" title={pe.save.saveTitle}>
            {isPending ? <Loader2 className="animate-spin" /> : <Save />}
            {pe.save.save}
          </Button>
        </div>

        {pendingAi && (
          <PlanAiPreviewDialog diff={pendingAi.diff} onReject={() => setPendingAi(null)} onApply={applyPendingAi} />
        )}
        <ChatPanel
          planContext={{
            topic: content.topic,
            subject: subjectName,
            grade,
            language,
            content,
          }}
        />
      </div>

      {/* Окно ожидания с настоящим прогрессом от сервера. */}
      {aiLoading && <AiLoadingOverlay progress={aiProgress} onCancel={cancelAi} />}
    </div>
  );
}
