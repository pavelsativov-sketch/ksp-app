"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OrderingTask } from "@/lib/ksp/tasks";

export function OrderingEditor({
  task,
  onChange,
}: {
  task: OrderingTask;
  onChange: (t: OrderingTask) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>Расположите в правильном порядке (сверху вниз)</Label>
      <div className="space-y-1">
        {task.items.map((item, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground w-6">{i + 1}.</span>
            <Input
              value={item}
              onChange={(e) =>
                onChange({
                  ...task,
                  items: task.items.map((x, idx) => (idx === i ? e.target.value : x)),
                })
              }
            />
            <div className="flex flex-col">
              <button
                type="button"
                onClick={() => {
                  if (i === 0) return;
                  const items = [...task.items];
                  [items[i - 1], items[i]] = [items[i], items[i - 1]];
                  onChange({
                    ...task,
                    items,
                    correctOrder: items.map((_, idx) => idx),
                  });
                }}
                className="text-xs text-muted-foreground hover:text-foreground"
                aria-label="Вверх"
              >
                ▲
              </button>
              <button
                type="button"
                onClick={() => {
                  if (i === task.items.length - 1) return;
                  const items = [...task.items];
                  [items[i + 1], items[i]] = [items[i], items[i + 1]];
                  onChange({
                    ...task,
                    items,
                    correctOrder: items.map((_, idx) => idx),
                  });
                }}
                className="text-xs text-muted-foreground hover:text-foreground"
                aria-label="Вниз"
              >
                ▼
              </button>
            </div>
            {task.items.length > 2 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  const items = task.items.filter((_, idx) => idx !== i);
                  onChange({
                    ...task,
                    items,
                    correctOrder: items.map((_, idx) => idx),
                  });
                }}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
          </div>
        ))}
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          const items = [...task.items, ""];
          onChange({
            ...task,
            items,
            correctOrder: items.map((_, idx) => idx),
          });
        }}
      >
        <Plus className="w-4 h-4" /> Шаг
      </Button>
    </div>
  );
}
