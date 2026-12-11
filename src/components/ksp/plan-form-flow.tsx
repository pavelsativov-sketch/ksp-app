"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import type { KspContent } from "@/lib/types/ksp";
import { StageEditor } from "./stage-editor";
import type { AiFieldContext, SetContent } from "./plan-form-shared";

type StageKey = keyof KspContent["stages"];
type TargetKey = "durationMinutes" | "taskPoints";

/** Вкладка «Ход урока»: ориентиры проверки качества и три этапа урока. */
export function PlanFormFlowTab({ content, setContent, aiContext }: { content: KspContent; setContent: SetContent; aiContext: AiFieldContext }) {
  const { t } = useUiLocale();
  const f = t.planEditor.flow;
  const q = t.lessonPlan.form;
  const stages: Array<{ key: StageKey; title: string }> = [
    { key: "beginning", title: f.beginning },
    { key: "middle", title: f.middle },
    { key: "end", title: f.end },
  ];
  const targets: Array<{ key: TargetKey; id: string; label: string; hint: string; min: number; max: number; step: number; placeholder: string }> = [
    { key: "durationMinutes", id: "quality-duration-target", label: q.qualityDuration, hint: q.qualityDurationHint, min: 10, max: 180, step: 5, placeholder: "45" },
    { key: "taskPoints", id: "quality-points-target", label: q.qualityPoints, hint: q.qualityPointsHint, min: 1, max: 100, step: 1, placeholder: "10" },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{f.title}</CardTitle>
        <CardDescription>{f.desc}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <section aria-labelledby="quality-targets-title" className="rounded-xl border border-border bg-muted p-4">
          <h3 id="quality-targets-title" className="font-semibold">{q.qualityTitle}</h3>
          <p className="mb-3 mt-1 text-xs text-muted-foreground">{q.qualityText}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {targets.map((target) => (
              <div key={target.key} className="space-y-1.5">
                <Label htmlFor={target.id}>{target.label}</Label>
                <Input
                  id={target.id}
                  type="number"
                  min={target.min}
                  max={target.max}
                  step={target.step}
                  placeholder={target.placeholder}
                  value={content.qualityTargets?.[target.key] ?? ""}
                  aria-describedby={`${target.id}-hint`}
                  onChange={(event) => {
                    const raw = event.currentTarget.value;
                    const value = raw === "" ? undefined : Number(raw);
                    if (value === undefined || (Number.isInteger(value) && value >= target.min && value <= target.max)) {
                      setContent((prev) => ({ ...prev, qualityTargets: { ...prev.qualityTargets, [target.key]: value } }));
                    }
                  }}
                />
                <p id={`${target.id}-hint`} className="text-[11px] text-muted-foreground">{target.hint}</p>
              </div>
            ))}
          </div>
        </section>
        {stages.map(({ key, title }) => (
          <StageEditor
            key={key}
            title={title}
            stageKey={key}
            stage={content.stages[key]}
            onChange={(stage) => setContent((prev) => ({ ...prev, stages: { ...prev.stages, [key]: stage } }))}
            context={aiContext}
            availableObjectives={content.learningObjectives}
            availableCriteria={content.assessmentCriteria}
          />
        ))}
      </CardContent>
    </Card>
  );
}
