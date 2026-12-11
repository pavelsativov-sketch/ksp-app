"use client";

import { useState, type ReactNode } from "react";
import { History, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { fill } from "@/lib/i18n/dictionaries";
import type { KspContent, SchoolProfile } from "@/lib/types/ksp";
import { ObjectivesPicker } from "./objectives-picker";
import { AiEnhanceButton } from "./ai-enhance-button";
import { GlossaryButton } from "./glossary-button";
import { ListEditor } from "./list-editor";
import { PlanBlockPicker, blockProvenance, type PlanReuseBlock } from "./plan-block-picker";
import { VoiceInput } from "./voice-input";
import type { AiFieldContext, SetContent } from "./plan-form-shared";

interface RecentPlan { id: string; title: string; topic: string; section: string | null; homework: string }

/** Тема предыдущего урока: AI связывает с ней актуализацию знаний и проверку ДЗ. */
function PlanContinuity({
  grade,
  subjectId,
  planId,
  previousTopic,
  onPreviousTopicChange,
  onPick,
}: {
  grade: number;
  subjectId: string;
  planId?: string;
  previousTopic: string;
  onPreviousTopicChange: (topic: string) => void;
  onPick: (plan: RecentPlan) => void;
}) {
  const { t } = useUiLocale();
  const f = t.lessonPlan.form;
  const [recentPlans, setRecentPlans] = useState<RecentPlan[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  async function toggle() {
    setOpen((prev) => !prev);
    if (recentPlans.length > 0) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("grade", String(grade));
      if (subjectId) params.set("subjectId", subjectId);
      if (planId) params.set("excludeId", planId);
      const res = await fetch(`/api/plans/recent?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as { plans?: RecentPlan[] };
        setRecentPlans(data.plans ?? []);
      }
    } catch {
      // Список прошлых уроков — подсказка: тему можно ввести вручную.
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-xl border border-border/80 bg-muted/70 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="text-xs font-medium text-foreground">{f.continuityLabel}</Label>
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs text-violet-700" onClick={() => void toggle()}>
          <History className="w-3.5 h-3.5 mr-1" />
          {open ? f.continuityHide : f.continuityPick}
        </Button>
      </div>
      <Input
        value={previousTopic}
        onChange={(e) => onPreviousTopicChange(e.target.value)}
        placeholder={f.continuityPh}
        className="h-8 text-xs bg-white"
      />
      {open && (
        <div className="rounded-lg border border-border bg-white p-2 text-xs space-y-1">
          {loading ? (
            <p className="text-muted-foreground flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin" /> {f.continuityLoading}
            </p>
          ) : recentPlans.length === 0 ? (
            <p className="text-muted-foreground">{fill(f.continuityEmpty, { grade })}</p>
          ) : (
            recentPlans.map((rp) => (
              <button
                key={rp.id}
                type="button"
                onClick={() => {
                  onPick(rp);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left hover:bg-muted"
              >
                <span className="font-medium text-foreground truncate">{rp.topic}</span>
                {rp.section && <span className="ml-2 shrink-0 text-[11px] text-muted-foreground">{rp.section}</span>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/** Вкладка «Цели»: тема, цели из ТУП, SMART-цели, критерии и языковые цели. */
export function PlanFormGoalsTab({
  content,
  setContent,
  aiContext,
  showValidation,
  subjectId,
  schoolProfile,
  planId,
  topicTools,
  aiContextCard,
  aiError,
  previousTopic,
  onPreviousTopicChange,
  onPickPrevious,
}: {
  content: KspContent;
  setContent: SetContent;
  aiContext: AiFieldContext;
  showValidation: boolean;
  subjectId: string;
  schoolProfile?: SchoolProfile | "";
  planId?: string;
  /** Кнопки AI-заполнения и перевода из формы: им нужен весь план, а не только вкладка. */
  topicTools: ReactNode;
  aiContextCard: ReactNode;
  aiError: string | null;
  previousTopic: string;
  onPreviousTopicChange: (topic: string) => void;
  onPickPrevious: (plan: RecentPlan) => void;
}) {
  const { t } = useUiLocale();
  const pe = t.planEditor;
  const g = pe.goals;
  const { grade, language, subject: subjectName } = aiContext;

  function setAssessmentCriteria(items: string[]) {
    setContent((prev) => ({
      ...prev,
      assessmentCriteria: items,
      assessmentCriterionSources: (prev.assessmentCriterionSources ?? []).filter((source) => items.includes(source.criterion)),
    }));
  }

  function reuseCriterion(block: PlanReuseBlock) {
    if (block.kind !== "criterion") return;
    const criterion = block.payload.trim();
    if (!criterion) return;
    const provenance = blockProvenance(block);
    setContent((prev) => {
      if (prev.assessmentCriteria.includes(criterion)) return prev;
      return {
        ...prev,
        assessmentCriteria: [...prev.assessmentCriteria, criterion],
        assessmentCriterionSources: [...(prev.assessmentCriterionSources ?? []), { criterion, provenance }],
      };
    });
  }

  const setLanguageObjectives = (key: "terms" | "phrases", items: string[]) =>
    setContent((prev) => ({ ...prev, languageObjectives: { ...prev.languageObjectives, [key]: items } }));

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col items-start justify-between gap-4 sm:flex-row">
          <div>
            <CardTitle>{g.topicTitle}</CardTitle>
            <CardDescription>{g.topicDesc}</CardDescription>
          </div>
          {topicTools}
        </CardHeader>
        <CardContent className="space-y-3">
          <VoiceInput
            value={content.topic}
            onChange={(v) => setContent((prev) => ({ ...prev, topic: v }))}
            language={language}
            placeholder={g.topicPh}
            ariaLabel={g.topicTitle}
          />
          {showValidation && !content.topic.trim() && (
            <p className="text-xs text-red-600">{pe.errors.topicRequired}</p>
          )}
          <PlanContinuity
            grade={grade}
            subjectId={subjectId}
            planId={planId}
            previousTopic={previousTopic}
            onPreviousTopicChange={onPreviousTopicChange}
            onPick={onPickPrevious}
          />
          {aiError && (
            <p className="text-sm text-red-600 bg-red-50 p-2 rounded border border-red-200">{aiError}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{g.objectivesTitle}</CardTitle>
          <CardDescription>{g.objectivesDesc}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {aiContextCard}
          <ObjectivesPicker
            subjectId={subjectId}
            subjectName={subjectName}
            grade={grade}
            language={language}
            schoolProfile={schoolProfile || undefined}
            selectedCodes={content.learningObjectives.map((o) => o.code).filter(Boolean)}
            onAdd={(rows) =>
              setContent((prev) => ({
                ...prev,
                learningObjectives: [
                  ...prev.learningObjectives,
                  ...rows.filter((r) => !prev.learningObjectives.some((o) => o.code === r.code)),
                ],
              }))
            }
          />
          <ListEditor
            items={content.learningObjectives.map((o) => `${o.code}${o.code ? " — " : ""}${o.text}`)}
            onChange={(items) =>
              setContent((prev) => ({
                ...prev,
                learningObjectives: items.map((raw) => {
                  const m = raw.match(/^([\d.]+)\s*[-—]\s*(.+)$/);
                  return m ? { code: m[1], text: m[2] } : { code: "", text: raw };
                }),
              }))
            }
            placeholder={g.objectivesPh}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <CardTitle>{g.smartTitle}</CardTitle>
          <AiEnhanceButton
            section="lessonObjectives"
            current={content.lessonObjectives}
            onApply={(improved) => setContent((prev) => ({ ...prev, lessonObjectives: improved }))}
            context={aiContext}
          />
        </CardHeader>
        <CardContent>
          <ListEditor
            items={content.lessonObjectives}
            onChange={(items) => setContent((prev) => ({ ...prev, lessonObjectives: items }))}
            placeholder={g.smartPh}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <CardTitle>{g.criteriaTitle}</CardTitle>
          <AiEnhanceButton
            section="assessmentCriteria"
            current={content.assessmentCriteria}
            onApply={setAssessmentCriteria}
            context={aiContext}
          />
        </CardHeader>
        <CardContent>
          <PlanBlockPicker
            kind="criterion"
            target={{ grade, language, objectiveCodes: content.learningObjectives.map((objective) => objective.code) }}
            onUse={reuseCriterion}
          />
          {(content.assessmentCriterionSources ?? []).map((source) => (
            <p key={`${source.criterion}:${source.provenance.sourcePlanId}`} className="mt-2 text-xs text-muted-foreground">
              {g.criteriaTitle}: «{source.criterion}» — {t.lessonPlan.form.criterionSource} «{source.provenance.sourcePlanTitle}»
            </p>
          ))}
          <ListEditor items={content.assessmentCriteria} onChange={setAssessmentCriteria} placeholder={g.criteriaPh} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <div>
            <CardTitle>{g.langTitle}</CardTitle>
            <CardDescription>{g.langDesc}</CardDescription>
          </div>
          <div className="flex flex-col gap-1 items-end">
            <AiEnhanceButton
              section="languageObjectivesTerms"
              current={content.languageObjectives.terms}
              onApply={(terms) => setLanguageObjectives("terms", terms)}
              context={aiContext}
              label={g.aiTerms}
            />
            <AiEnhanceButton
              section="languageObjectivesPhrases"
              current={content.languageObjectives.phrases}
              onApply={(phrases) => setLanguageObjectives("phrases", phrases)}
              context={aiContext}
              label={g.aiPhrases}
            />
            <GlossaryButton
              terms={content.languageObjectives.terms}
              context={aiContext}
              onAddTerms={(ruTerms) =>
                setContent((prev) => ({
                  ...prev,
                  languageObjectives: { ...prev.languageObjectives, terms: [...prev.languageObjectives.terms, ...ruTerms] },
                }))
              }
            />
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Label>{g.terms}</Label>
            <ListEditor
              items={content.languageObjectives.terms}
              onChange={(terms) => setLanguageObjectives("terms", terms)}
              placeholder={g.termsPh}
            />
          </div>
          <div>
            <Label>{g.phrases}</Label>
            <ListEditor
              items={content.languageObjectives.phrases}
              onChange={(phrases) => setLanguageObjectives("phrases", phrases)}
              placeholder={g.phrasesPh}
            />
          </div>
        </CardContent>
      </Card>
    </>
  );
}
