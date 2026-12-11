"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, XCircle, RotateCcw, Lightbulb, Timer, GripVertical } from "lucide-react";
import confetti from "canvas-confetti";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MathText } from "@/lib/math/render-math";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { fill, type Dict } from "@/lib/i18n/dictionaries";
import {
  evaluateTask,
  taskTypeLabel,
  type InteractiveTask,
  type TaskAnswer,
  type TaskResult,
} from "@/lib/ksp/tasks";

export interface TaskPlayerProps {
  task: InteractiveTask;
  /** When set, called after submit with the evaluation result (for quiz mode). */
  onComplete?: (result: TaskResult, hintsUsed: number) => void;
  /** Hide the "Пройти снова" button (quiz mode flows forward). */
  hideReset?: boolean;
}

export function TaskPlayer({ task, onComplete, hideReset }: TaskPlayerProps) {
  const { locale, t } = useUiLocale();
  const tp = t.lessonPlan.player;
  const [answer, setAnswer] = useState<TaskAnswer>(() => initialAnswer(task));
  const [result, setResult] = useState<TaskResult | null>(null);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);
  const [timeLeft, setTimeLeft] = useState<number | null>(
    task.timeLimitSec && task.timeLimitSec > 0 ? task.timeLimitSec : null,
  );
  const rootRef = useRef<HTMLDivElement>(null);

  // Shuffle right column in matching once per task instance (for student view).
  const shuffledRightOrder = useMemo(
    () => (task.type === "MATCHING" ? shuffleIndices(task.right.length, `${task.id}:right`) : []),
    [task],
  );

  // Shuffle MCQ options when task.shuffle is true.
  const mcqOrder = useMemo(() => {
    if (task.type !== "MCQ") return [] as number[];
    if (!task.shuffle) return task.options.map((_, i) => i);
    return shuffleIndices(task.options.length, `${task.id}:mcq`);
  }, [task]);

  // Timer countdown: auto-submit on zero.
  useEffect(() => {
    if (timeLeft === null || result) return;
    if (timeLeft <= 0) {
      submit();
      return;
    }
    const h = setTimeout(() => setTimeLeft((t) => (t === null ? null : t - 1)), 1000);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, result]);

  function submit() {
    const base = evaluateTask(task, answer, locale);
    const penalty = hintPenalty(task.points, hintsUsed);
    const finalScore = Math.max(0, base.score - penalty);
    const final: TaskResult = {
      ...base,
      score: finalScore,
      feedback:
        penalty > 0
          ? `${base.feedback}${fill(tp.hintPenalty, { n: penalty })}`
          : base.feedback,
    };
    setResult(final);
    setTimeLeft(null);
    if (final.isCorrect) {
      fireConfetti(rootRef.current);
    } else {
      setShakeKey((k) => k + 1);
    }
    onComplete?.(final, hintsUsed);
  }

  function reset() {
    setAnswer(initialAnswer(task));
    setResult(null);
    setHintsUsed(0);
    setTimeLeft(task.timeLimitSec && task.timeLimitSec > 0 ? task.timeLimitSec : null);
  }

  return (
    <div ref={rootRef} className="relative space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1">
          <p className="flex items-center gap-2 tabular-nums text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            <span>
              {taskTypeLabel(task.type, locale)} · {task.points}{" "}
              {pluralPoints(task.points, tp)}
            </span>
            {timeLeft !== null && !result && (
              <span
                className={
                  "inline-flex items-center gap-1 tabular-nums " +
                  (timeLeft <= 5 ? "text-red-600 animate-pulse" : "text-muted-foreground")
                }
              >
                <Timer className="w-3 h-3" /> {formatTime(timeLeft)}
              </span>
            )}
          </p>
          <p className="font-medium">{task.question ? <MathText text={task.question} /> : "—"}</p>
        </div>
      </div>

      <div
        key={shakeKey}
        className={shakeKey > 0 && !result?.isCorrect ? "animate-[shake_0.4s_ease-in-out]" : ""}
      >
        {task.type === "MCQ" && (
          <McqInput
            task={task}
            order={mcqOrder}
            answer={answer as Extract<TaskAnswer, { type: "MCQ" }>}
            onChange={setAnswer}
            disabled={!!result}
          />
        )}
        {task.type === "TRUE_FALSE" && (
          <TrueFalseInput
            answer={answer as Extract<TaskAnswer, { type: "TRUE_FALSE" }>}
            onChange={setAnswer}
            disabled={!!result}
          />
        )}
        {task.type === "SHORT_ANSWER" && (
          <ShortAnswerInput
            answer={answer as Extract<TaskAnswer, { type: "SHORT_ANSWER" }>}
            onChange={setAnswer}
            disabled={!!result}
          />
        )}
        {task.type === "FILL_BLANK" && (
          <FillBlankInput
            task={task}
            answer={answer as Extract<TaskAnswer, { type: "FILL_BLANK" }>}
            onChange={setAnswer}
            disabled={!!result}
          />
        )}
        {task.type === "MATCHING" && (
          <MatchingInput
            task={task}
            answer={answer as Extract<TaskAnswer, { type: "MATCHING" }>}
            rightOrder={shuffledRightOrder}
            onChange={setAnswer}
            disabled={!!result}
          />
        )}
        {task.type === "ORDERING" && (
          <OrderingInput
            task={task}
            answer={answer as Extract<TaskAnswer, { type: "ORDERING" }>}
            onChange={setAnswer}
            disabled={!!result}
          />
        )}
        {task.type === "NUMERIC" && (
          <NumericInput
            task={task}
            answer={answer as Extract<TaskAnswer, { type: "NUMERIC" }>}
            onChange={setAnswer}
            disabled={!!result}
          />
        )}
      </div>

      {task.hint && !result && (
        <HintBlock
          hint={task.hint}
          used={hintsUsed}
          cost={hintPenalty(task.points, 1)}
          onShow={() => setHintsUsed((n) => n + 1)}
        />
      )}

      {result ? (
        <ResultBanner result={result} />
      ) : (
        <Button type="button" size="sm" onClick={submit}>
          {tp.check}
        </Button>
      )}

      {result && !hideReset && (
        <Button type="button" variant="outline" size="sm" onClick={reset}>
          <RotateCcw className="w-4 h-4" /> {tp.retry}
        </Button>
      )}
    </div>
  );
}

/** Штраф не может съесть весь балл: у задания на 1 балл подсказка бесплатна. */
function hintPenalty(points: number, used: number): number {
  return used > 0 && points > 1 ? 1 : 0;
}

function HintBlock({
  hint,
  used,
  cost,
  onShow,
}: {
  hint: string;
  used: number;
  cost: number;
  onShow: () => void;
}) {
  const tp = useUiLocale().t.lessonPlan.player;
  if (used === 0) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-warning hover:text-warning"
        onClick={onShow}
      >
        <Lightbulb className="w-4 h-4" /> {tp.showHint}{cost > 0 ? fill(tp.hintCost, { n: cost }) : ""}
      </Button>
    );
  }
  return (
    <div className="flex items-start gap-2 rounded-xl border border-border bg-primary-soft px-3 py-2 text-xs text-ink">
      <Lightbulb className="w-4 h-4 mt-0.5 shrink-0" />
      <span><MathText text={hint} /></span>
    </div>
  );
}

function ResultBanner({ result }: { result: TaskResult }) {
  const tp = useUiLocale().t.lessonPlan.player;
  return (
    <div
      className={
        "flex items-start gap-2.5 rounded-xl border p-3 transition-colors " +
        (result.isCorrect
          ? "border-success/40 bg-success-soft text-success"
          : "border-warning/40 bg-warning-soft text-warning")
      }
    >
      {result.isCorrect ? (
        <CheckCircle2 className="w-5 h-5 mt-0.5 shrink-0" />
      ) : (
        <XCircle className="w-5 h-5 mt-0.5 shrink-0" />
      )}
      <div className="text-sm">
        <p className="font-medium">
          {result.score} / {result.maxScore} {pluralPoints(result.maxScore, tp)}
        </p>
        <p>{result.feedback}</p>
      </div>
    </div>
  );
}

function initialAnswer(task: InteractiveTask): TaskAnswer {
  switch (task.type) {
    case "MCQ":
      return { type: "MCQ", selectedIndex: null };
    case "TRUE_FALSE":
      return { type: "TRUE_FALSE", selected: null };
    case "SHORT_ANSWER":
      return { type: "SHORT_ANSWER", text: "" };
    case "FILL_BLANK":
      return { type: "FILL_BLANK", fillers: task.answers.map(() => "") };
    case "MATCHING":
      return { type: "MATCHING", pairs: [] };
    case "ORDERING": {
      // Start student with items shuffled (but not accidentally the correct order)
      const n = task.correctOrder.length;
      let order = shuffleIndices(n, `${task.id}:order`);
      if (order.every((v, i) => v === task.correctOrder[i]) && n > 1) {
        order = [...order];
        [order[0], order[1]] = [order[1], order[0]];
      }
      return { type: "ORDERING", order };
    }
    case "NUMERIC":
      return { type: "NUMERIC", value: null };
  }
}

// Перемешивание от id задачи, а не Math.random: иначе HTML сервера и клиента расходятся (hydration mismatch).
export function shuffleIndices(n: number, seed: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const random = () => {
    // mulberry32
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pluralPoints(n: number, tp: Dict["lessonPlan"]["player"]): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return tp.pointsMany;
  if (last === 1) return tp.pointsOne;
  if (last >= 2 && last <= 4) return tp.pointsFew;
  return tp.pointsMany;
}

function formatTime(s: number): string {
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

function fireConfetti(root: HTMLElement | null) {
  const rect = root?.getBoundingClientRect();
  const origin =
    rect
      ? {
          x: (rect.left + rect.width / 2) / window.innerWidth,
          y: (rect.top + 20) / window.innerHeight,
        }
      : { x: 0.5, y: 0.4 };
  void confetti({
    particleCount: 80,
    spread: 70,
    startVelocity: 35,
    origin,
    zIndex: 9999,
  });
}

// ---- per-type inputs ----

function McqInput({
  task,
  order,
  answer,
  onChange,
  disabled,
}: {
  task: Extract<InteractiveTask, { type: "MCQ" }>;
  order: number[];
  answer: Extract<TaskAnswer, { type: "MCQ" }>;
  onChange: (a: TaskAnswer) => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-1.5">
      {order.map((i) => (
        <label
          key={i}
          className={
            "flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-foreground transition-colors " +
            (answer.selectedIndex === i
              ? "border-primary bg-primary-soft ring-1 ring-primary/30"
              : "border-border bg-surface hover:border-border-strong hover:bg-muted/60")
          }
        >
          <input
            type="radio"
            disabled={disabled}
            checked={answer.selectedIndex === i}
            onChange={() => onChange({ type: "MCQ", selectedIndex: i })}
            className="mt-0.5 accent-primary"
          />
          <span className="text-sm leading-relaxed">
            {task.options[i] ? <MathText text={task.options[i]} /> : <em className="text-muted-foreground">—</em>}
          </span>
        </label>
      ))}
    </div>
  );
}

function TrueFalseInput({
  answer,
  onChange,
  disabled,
}: {
  answer: Extract<TaskAnswer, { type: "TRUE_FALSE" }>;
  onChange: (a: TaskAnswer) => void;
  disabled: boolean;
}) {
  const tp = useUiLocale().t.lessonPlan.player;
  return (
    <div className="flex gap-2">
      <Button
        type="button"
        variant={answer.selected === true ? "default" : "outline"}
        size="sm"
        disabled={disabled}
        onClick={() => onChange({ type: "TRUE_FALSE", selected: true })}
      >
        {tp.correct}
      </Button>
      <Button
        type="button"
        variant={answer.selected === false ? "default" : "outline"}
        size="sm"
        disabled={disabled}
        onClick={() => onChange({ type: "TRUE_FALSE", selected: false })}
      >
        {tp.wrong}
      </Button>
    </div>
  );
}

function ShortAnswerInput({
  answer,
  onChange,
  disabled,
}: {
  answer: Extract<TaskAnswer, { type: "SHORT_ANSWER" }>;
  onChange: (a: TaskAnswer) => void;
  disabled: boolean;
}) {
  const tp = useUiLocale().t.lessonPlan.player;
  return (
    <Input
      disabled={disabled}
      value={answer.text}
      onChange={(e) => onChange({ type: "SHORT_ANSWER", text: e.target.value })}
      placeholder={tp.answerPh}
    />
  );
}

function FillBlankInput({
  task,
  answer,
  onChange,
  disabled,
}: {
  task: Extract<InteractiveTask, { type: "FILL_BLANK" }>;
  answer: Extract<TaskAnswer, { type: "FILL_BLANK" }>;
  onChange: (a: TaskAnswer) => void;
  disabled: boolean;
}) {
  const parts = task.template.split("___");
  return (
    <div className="text-sm leading-8 flex flex-wrap gap-1 items-baseline">
      {parts.map((part, i) => (
        <span key={i} className="contents">
          <span>{part}</span>
          {i < parts.length - 1 && (
            <Input
              disabled={disabled}
              className="inline-block w-40"
              value={answer.fillers[i] ?? ""}
              onChange={(e) => {
                const fillers = [...answer.fillers];
                while (fillers.length < parts.length - 1) fillers.push("");
                fillers[i] = e.target.value;
                onChange({ type: "FILL_BLANK", fillers });
              }}
            />
          )}
        </span>
      ))}
    </div>
  );
}

function NumericInput({
  task,
  answer,
  onChange,
  disabled,
}: {
  task: Extract<InteractiveTask, { type: "NUMERIC" }>;
  answer: Extract<TaskAnswer, { type: "NUMERIC" }>;
  onChange: (a: TaskAnswer) => void;
  disabled: boolean;
}) {
  const tp = useUiLocale().t.lessonPlan.player;
  return (
    <div className="flex items-center gap-2">
      <Input
        type="number"
        step="any"
        disabled={disabled}
        className="max-w-[200px]"
        value={answer.value === null ? "" : answer.value}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === "") onChange({ type: "NUMERIC", value: null });
          else onChange({ type: "NUMERIC", value: Number(raw) });
        }}
        placeholder={tp.answerShortPh}
      />
      {task.unit && <span className="text-sm text-muted-foreground">{task.unit}</span>}
    </div>
  );
}

// ---- MATCHING (drag-and-drop) ----

function MatchingInput({
  task,
  answer,
  rightOrder,
  onChange,
  disabled,
}: {
  task: Extract<InteractiveTask, { type: "MATCHING" }>;
  answer: Extract<TaskAnswer, { type: "MATCHING" }>;
  rightOrder: number[];
  onChange: (a: TaskAnswer) => void;
  disabled: boolean;
}) {
  const tp = useUiLocale().t.lessonPlan.player;
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor));
  const assigned = new Map<number, number>(
    answer.pairs.map((p) => [p.rightIndex, p.leftIndex]),
  );
  const unplaced = rightOrder.filter((ri) => !assigned.has(ri));

  function setPair(rightIdx: number, leftIdx: number | null) {
    const without = answer.pairs.filter((p) => p.rightIndex !== rightIdx);
    if (leftIdx === null) {
      onChange({ type: "MATCHING", pairs: without });
    } else {
      // Also kick out any existing pair that used this leftIdx (1:1 match).
      const stripped = without.filter((p) => p.leftIndex !== leftIdx);
      onChange({ type: "MATCHING", pairs: [...stripped, { leftIndex: leftIdx, rightIndex: rightIdx }] });
    }
  }

  function handleDragEnd(ev: DragEndEvent) {
    if (disabled) return;
    const rightIdx = Number(String(ev.active.id).replace("r-", ""));
    const overId = ev.over?.id;
    if (overId === undefined) return;
    if (overId === "tray") {
      setPair(rightIdx, null);
      return;
    }
    const leftIdx = Number(String(overId).replace("l-", ""));
    setPair(rightIdx, leftIdx);
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">{tp.left}</p>
          {task.left.map((item, i) => (
            <LeftSlot key={i} index={i}>
              <div className="flex items-center gap-2">
                <span className="flex-1 text-sm">{item || "—"}</span>
              </div>
              {[...assigned.entries()]
                .filter(([, leftIdx]) => leftIdx === i)
                .map(([rightIdx]) => (
                  <DraggableRight
                    key={rightIdx}
                    rightIdx={rightIdx}
                    label={task.right[rightIdx] || fill(tp.option, { n: rightIdx + 1 })}
                    disabled={disabled}
                  />
                ))}
            </LeftSlot>
          ))}
        </div>
        <div className="space-y-1.5">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">
            {tp.dragFromRight}
          </p>
          <Tray>
            {unplaced.length === 0 && (
              <p className="text-xs text-muted-foreground italic p-2">{tp.allMoved}</p>
            )}
            {unplaced.map((ri) => (
              <DraggableRight
                key={ri}
                rightIdx={ri}
                label={task.right[ri] || fill(tp.option, { n: ri + 1 })}
                disabled={disabled}
              />
            ))}
          </Tray>
        </div>
      </div>
    </DndContext>
  );
}

function LeftSlot({
  index,
  children,
}: {
  index: number;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `l-${index}` });
  return (
    <div
      ref={setNodeRef}
      className={
        "min-h-[54px] rounded-xl border-2 border-dashed p-2.5 text-foreground transition-colors " +
        (isOver ? "border-primary bg-primary-soft/60" : "border-border bg-surface")
      }
    >
      {children}
    </div>
  );
}

function Tray({ children }: { children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: "tray" });
  return (
    <div
      ref={setNodeRef}
      className={
        "min-h-[80px] p-2 rounded border-2 border-dashed space-y-1 transition-colors " +
        (isOver ? "border-border-strong bg-muted" : "border-border bg-muted")
      }
    >
      {children}
    </div>
  );
}

function DraggableRight({
  rightIdx,
  label,
  disabled,
}: {
  rightIdx: number;
  label: string;
  disabled: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `r-${rightIdx}`,
    disabled,
  });
  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.5 : 1,
    touchAction: "none",
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={
        "flex items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-2 text-sm text-foreground shadow-sm " +
        (disabled ? "cursor-default" : "cursor-grab active:cursor-grabbing hover:border-primary")
      }
    >
      <GripVertical className="w-4 h-4 text-muted-foreground shrink-0" />
      <span>{label}</span>
    </div>
  );
}

// ---- ORDERING (sortable) ----

function OrderingInput({
  task,
  answer,
  onChange,
  disabled,
}: {
  task: Extract<InteractiveTask, { type: "ORDERING" }>;
  answer: Extract<TaskAnswer, { type: "ORDERING" }>;
  onChange: (a: TaskAnswer) => void;
  disabled: boolean;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleDragEnd(ev: DragEndEvent) {
    if (disabled) return;
    const { active, over } = ev;
    if (!over || active.id === over.id) return;
    const oldIdx = answer.order.findIndex((v) => `o-${v}` === active.id);
    const newIdx = answer.order.findIndex((v) => `o-${v}` === over.id);
    if (oldIdx < 0 || newIdx < 0) return;
    onChange({ type: "ORDERING", order: arrayMove(answer.order, oldIdx, newIdx) });
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext
        items={answer.order.map((v) => `o-${v}`)}
        strategy={verticalListSortingStrategy}
      >
        <ol className="space-y-1">
          {answer.order.map((itemIdx, pos) => (
            <SortableItem
              key={`o-${itemIdx}`}
              id={`o-${itemIdx}`}
              position={pos + 1}
              label={task.items[itemIdx]}
              disabled={disabled}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SortableItem({
  id,
  position,
  label,
  disabled,
}: {
  id: string;
  position: number;
  label: string;
  disabled: boolean;
}) {
  const tp = useUiLocale().t.lessonPlan.player;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  return (
    <li
      ref={setNodeRef}
      style={style}
      className={
        "flex items-center gap-2.5 rounded-xl border bg-surface p-3 text-foreground touch-none " +
        (disabled ? "border-border" : "border-border shadow-sm hover:border-border-strong")
      }
    >
      <button
        type="button"
        {...listeners}
        {...attributes}
        disabled={disabled}
        aria-label={tp.drag}
        className={
          "text-muted-foreground " + (disabled ? "cursor-default" : "cursor-grab active:cursor-grabbing")
        }
      >
        <GripVertical className="w-4 h-4" />
      </button>
      <span className="text-xs text-muted-foreground w-6">{position}.</span>
      <span className="flex-1 text-sm">{label}</span>
    </li>
  );
}
