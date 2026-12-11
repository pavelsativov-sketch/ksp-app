"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { NumericTask } from "@/lib/ksp/tasks";

export function NumericEditor({
  task,
  onChange,
}: {
  task: NumericTask;
  onChange: (t: NumericTask) => void;
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      <div>
        <Label>Правильный ответ</Label>
        <Input
          type="number"
          value={Number.isFinite(task.answer) ? task.answer : 0}
          onChange={(e) => onChange({ ...task, answer: Number(e.target.value) })}
        />
      </div>
      <div>
        <Label>Допуск (±)</Label>
        <Input
          type="number"
          min={0}
          step="any"
          value={task.tolerance ?? 0}
          onChange={(e) =>
            onChange({ ...task, tolerance: Math.max(0, Number(e.target.value) || 0) })
          }
        />
      </div>
      <div>
        <Label>Единица (опц.)</Label>
        <Input
          value={task.unit ?? ""}
          onChange={(e) => onChange({ ...task, unit: e.target.value })}
          placeholder="напр. км/ч, кг, °C"
        />
      </div>
    </div>
  );
}
