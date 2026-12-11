"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { FillBlankTask } from "@/lib/ksp/tasks";

export function FillBlankEditor({
  task,
  onChange,
}: {
  task: FillBlankTask;
  onChange: (t: FillBlankTask) => void;
}) {
  const blanks = (task.template.match(/___/g) ?? []).length;
  const answers = [...task.answers];
  while (answers.length < blanks) answers.push("");
  if (answers.length > blanks) answers.length = blanks;

  return (
    <div className="space-y-2">
      <div>
        <Label>Шаблон (используйте `___` для пропусков)</Label>
        <Textarea
          rows={2}
          value={task.template}
          onChange={(e) => {
            const template = e.target.value;
            const count = (template.match(/___/g) ?? []).length;
            onChange({ ...task, template, answers: task.answers.slice(0, count).concat(Array(Math.max(0, count - task.answers.length)).fill("")) });
          }}
        />
      </div>
      <div>
        <Label>Ожидаемые ответы ({blanks} шт.)</Label>
        <div className="space-y-1">
          {answers.map((a, i) => (
            <Input
              key={i}
              value={a}
              onChange={(e) =>
                onChange({
                  ...task,
                  answers: answers.map((x, idx) => (idx === i ? e.target.value : x)),
                })
              }
              placeholder={`Пропуск ${i + 1}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
