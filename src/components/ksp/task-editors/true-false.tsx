"use client";

import { Label } from "@/components/ui/label";
import type { TrueFalseTask } from "@/lib/ksp/tasks";

export function TrueFalseEditor({
  task,
  onChange,
}: {
  task: TrueFalseTask;
  onChange: (t: TrueFalseTask) => void;
}) {
  return (
    <div className="flex items-center gap-4">
      <Label>Правильный ответ:</Label>
      <label className="inline-flex items-center gap-1 text-sm">
        <input
          type="radio"
          checked={task.correct === true}
          onChange={() => onChange({ ...task, correct: true })}
        />
        Верно
      </label>
      <label className="inline-flex items-center gap-1 text-sm">
        <input
          type="radio"
          checked={task.correct === false}
          onChange={() => onChange({ ...task, correct: false })}
        />
        Неверно
      </label>
    </div>
  );
}
