"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { MatchingTask } from "@/lib/ksp/tasks";

export function MatchingEditor({
  task,
  onChange,
}: {
  task: MatchingTask;
  onChange: (t: MatchingTask) => void;
}) {
  const n = Math.max(task.left.length, task.right.length);

  function setLeft(i: number, v: string) {
    const left = [...task.left];
    left[i] = v;
    onChange({ ...task, left });
  }
  function setRight(i: number, v: string) {
    const right = [...task.right];
    right[i] = v;
    onChange({ ...task, right });
  }

  function addRow() {
    const leftIndex = task.left.length;
    const rightIndex = task.right.length;
    onChange({
      ...task,
      left: [...task.left, ""],
      right: [...task.right, ""],
      pairs: [...task.pairs, { leftIndex, rightIndex }],
    });
  }

  function removeRow(i: number) {
    onChange({
      ...task,
      left: task.left.filter((_, idx) => idx !== i),
      right: task.right.filter((_, idx) => idx !== i),
      pairs: task.pairs
        .filter((p) => p.leftIndex !== i && p.rightIndex !== i)
        .map((p) => ({
          leftIndex: p.leftIndex > i ? p.leftIndex - 1 : p.leftIndex,
          rightIndex: p.rightIndex > i ? p.rightIndex - 1 : p.rightIndex,
        })),
    });
  }

  return (
    <div className="space-y-2">
      <Label>Пары (левое ↔ правое)</Label>
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            value={task.left[i] ?? ""}
            onChange={(e) => setLeft(i, e.target.value)}
            placeholder="Левое"
          />
          <span className="text-muted-foreground">↔</span>
          <Input
            value={task.right[i] ?? ""}
            onChange={(e) => setRight(i, e.target.value)}
            placeholder="Правое"
          />
          {n > 2 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => removeRow(i)}
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          )}
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={addRow}>
        <Plus className="w-4 h-4" /> Пара
      </Button>
      <p className="text-xs text-muted-foreground">
        Перемешивание для ученика происходит при отображении; конструктор задаёт
        «правильные» пары по строкам.
      </p>
    </div>
  );
}
