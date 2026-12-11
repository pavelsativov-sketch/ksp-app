"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import type { KspContent } from "@/lib/types/ksp";
import { AiEnhanceButton } from "./ai-enhance-button";
import type { AiFieldContext, SetContent } from "./plan-form-shared";

type EvaluationField = keyof KspContent["evaluation"];

/** Вкладка «Оценивание»: ФО, дифференциация, здоровье и ТБ, рефлексия учителя. */
export function PlanFormEvaluationTab({ content, setContent, aiContext }: { content: KspContent; setContent: SetContent; aiContext: AiFieldContext }) {
  const { t } = useUiLocale();
  const ev = t.planEditor.evaluation;
  const fields: Array<{ key: EvaluationField; label: string; rows: number }> = [
    { key: "formativeAssessment", label: ev.formative, rows: 3 },
    { key: "differentiation", label: ev.differentiation, rows: 3 },
    { key: "healthAndSafety", label: ev.health, rows: 2 },
    { key: "reflection", label: ev.reflection, rows: 3 },
  ];
  const update = (key: EvaluationField, value: string) =>
    setContent((prev) => ({ ...prev, evaluation: { ...prev.evaluation, [key]: value } }));
  return (
    <Card>
      <CardHeader>
        <CardTitle>{ev.title}</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {fields.map(({ key, label, rows }) => (
          <div key={key}>
            <div className="flex items-center justify-between">
              <Label htmlFor={`evaluation-${key}`}>{label}</Label>
              <AiEnhanceButton
                section={key}
                current={content.evaluation[key]}
                onApply={(improved) => update(key, improved)}
                context={aiContext}
                label="AI"
              />
            </div>
            <Textarea
              id={`evaluation-${key}`}
              rows={rows}
              value={content.evaluation[key]}
              onChange={(e) => update(key, e.target.value)}
            />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
