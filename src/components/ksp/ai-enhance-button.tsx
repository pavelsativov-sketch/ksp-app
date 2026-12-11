"use client";

import { useState } from "react";
import { Loader2, ThumbsDown, ThumbsUp, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUiLocale } from "@/components/i18n/use-ui-locale";

export type EnhanceSection =
  // top-level
  | "lessonObjectives"
  | "assessmentCriteria"
  | "languageObjectivesTerms"
  | "languageObjectivesPhrases"
  | "glossary"
  | "values"
  | "priorKnowledge"
  | "crossCurricularLinks"
  | "formativeAssessment"
  | "differentiation"
  | "healthAndSafety"
  | "reflection"
  // per-stage
  | "teacherActions"
  | "studentActions"
  | "resources"
  | "keyQuestions"
  | "descriptors"
  | "reflectionQuestions"
  | "homework"
  | "summary";

export type EnhanceStage = "beginning" | "middle" | "end";

export function AiEnhanceButton<T extends string | string[]>({
  section,
  stage,
  current,
  onApply,
  context,
  label,
  size = "sm",
}: {
  section: EnhanceSection;
  stage?: EnhanceStage;
  current: T;
  onApply: (improved: T, note?: string) => void;
  context: { topic: string; subject: string; grade: number; language: "ru" | "kz" };
  label?: string;
  size?: "sm" | "default";
}) {
  const en = useUiLocale().t.lessonPlan.enhance;
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const [rated, setRated] = useState<"up" | "down" | null>(null);

  async function sendFeedback(rating: "up" | "down") {
    setRated(rating);
    try {
      await fetch("/api/ai/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "enhance", section, rating }),
      });
    } catch {
      // Фидбэк необязателен — молча игнорируем сбои.
    }
  }

  async function run() {
    setErr(null);
    setApplied(false);
    setRated(null);
    setLoading(true);
    try {
      const res = await fetch("/api/ai/enhance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section, stage, current, context }),
      });
      if (!res.ok) {
        const t = await res.text();
        throw new Error(t || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        improved: string | string[];
        isList: boolean;
        note?: string;
      };
      onApply(data.improved as T, data.note);
      setApplied(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : en.error);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        size={size}
        onClick={run}
        disabled={loading}
        title={en.title}
      >
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
        {label ?? en.label}
      </Button>
      {applied && rated === null && (
        <span className="flex items-center gap-0.5" title={en.rateTitle}>
          <Button type="button" variant="ghost" size="sm" onClick={() => void sendFeedback("up")} title={en.good} aria-label={en.good}>
            <ThumbsUp className="size-3.5 text-success" />
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => void sendFeedback("down")} title={en.bad} aria-label={en.bad}>
            <ThumbsDown className="size-3.5 text-muted-foreground" />
          </Button>
        </span>
      )}
      {rated !== null && <span className="text-xs text-muted-foreground">{en.thanks}</span>}
      {err && <span className="text-xs text-red-600">{err}</span>}
    </div>
  );
}
