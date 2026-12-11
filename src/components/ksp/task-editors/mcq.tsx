"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { McqTask } from "@/lib/ksp/tasks";

export function McqEditor({
  task,
  onChange,
}: {
  task: McqTask;
  onChange: (t: McqTask) => void;
}) {
  function setOption(i: number, v: string) {
    onChange({ ...task, options: task.options.map((o, idx) => (idx === i ? v : o)) });
  }
  return (
    <div className="space-y-2">
      <Label>Варианты ответов (отметьте правильный)</Label>
      {task.options.map((opt, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            type="radio"
            name={`mcq-${task.id}`}
            checked={task.correctIndex === i}
            onChange={() => onChange({ ...task, correctIndex: i })}
            className="accent-slate-900"
          />
          <Input
            value={opt}
            onChange={(e) => setOption(i, e.target.value)}
            placeholder={`Вариант ${i + 1}`}
          />
          {task.options.length > 2 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                const options = task.options.filter((_, idx) => idx !== i);
                const correctIndex = task.correctIndex === i ? 0 : task.correctIndex > i ? task.correctIndex - 1 : task.correctIndex;
                onChange({ ...task, options, correctIndex });
              }}
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          )}
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onChange({ ...task, options: [...task.options, ""] })}
      >
        <Plus className="w-4 h-4" /> Вариант
      </Button>
    </div>
  );
}
