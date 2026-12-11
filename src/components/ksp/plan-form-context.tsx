"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import type { KspContent } from "@/lib/types/ksp";
import { AiEnhanceButton } from "./ai-enhance-button";
import type { AiFieldContext, SetContent } from "./plan-form-shared";

type ContextField = "values" | "crossCurricularLinks" | "priorKnowledge";

/** Вкладка «Контекст»: ценности, межпредметные связи, предшествующие знания. */
export function PlanFormContextTab({ content, setContent, aiContext }: { content: KspContent; setContent: SetContent; aiContext: AiFieldContext }) {
  const { t } = useUiLocale();
  const c = t.planEditor.context;
  const fields: Array<{ key: ContextField; label: string; rows: number; wide?: boolean }> = [
    { key: "values", label: c.values, rows: 3 },
    { key: "crossCurricularLinks", label: c.links, rows: 3 },
    { key: "priorKnowledge", label: c.prior, rows: 2, wide: true },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{c.title}</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {fields.map(({ key, label, rows, wide }) => (
          <div key={key} className={wide ? "md:col-span-2" : undefined}>
            <div className="flex items-center justify-between">
              <Label htmlFor={key}>{label}</Label>
              <AiEnhanceButton
                section={key}
                current={content[key]}
                onApply={(improved) => setContent((prev) => ({ ...prev, [key]: improved }))}
                context={aiContext}
                label="AI"
              />
            </div>
            <Textarea
              id={key}
              rows={rows}
              value={content[key]}
              onChange={(e) => setContent((prev) => ({ ...prev, [key]: e.target.value }))}
            />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
