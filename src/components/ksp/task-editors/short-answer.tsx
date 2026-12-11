"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ShortAnswerTask } from "@/lib/ksp/tasks";

export function ShortAnswerEditor({
  task,
  onChange,
}: {
  task: ShortAnswerTask;
  onChange: (t: ShortAnswerTask) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>Принимаемые ответы (первый — эталон)</Label>
      {task.acceptedAnswers.map((a, i) => (
        <div key={i} className="flex gap-2">
          <Input
            value={a}
            onChange={(e) =>
              onChange({
                ...task,
                acceptedAnswers: task.acceptedAnswers.map((x, idx) =>
                  idx === i ? e.target.value : x,
                ),
              })
            }
          />
          {task.acceptedAnswers.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                onChange({
                  ...task,
                  acceptedAnswers: task.acceptedAnswers.filter((_, idx) => idx !== i),
                })
              }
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
        onClick={() =>
          onChange({ ...task, acceptedAnswers: [...task.acceptedAnswers, ""] })
        }
      >
        <Plus className="w-4 h-4" /> Синоним
      </Button>
    </div>
  );
}
