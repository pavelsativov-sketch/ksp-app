"use client";

import { useState } from "react";
import { Plus, Trash2, Wand2, Loader2, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import {
  emptyTask,
  taskTypeLabel,
  differentiationLevelLabel,
  differentiationLevelBadgeClass,
  type DifferentiationLevel,
  type InteractiveTask,
  type TaskType,
} from "@/lib/ksp/tasks";
import { TaskPlayer } from "./task-player";
import { MathText } from "@/lib/math/render-math";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { PlanBlockPicker, blockProvenance, type PlanReuseBlock } from "./plan-block-picker";
import { FillBlankEditor, MatchingEditor, McqEditor, NumericEditor, OrderingEditor, ShortAnswerEditor, TrueFalseEditor } from "./task-editors";

const TYPES: TaskType[] = [
  "MCQ",
  "TRUE_FALSE",
  "SHORT_ANSWER",
  "FILL_BLANK",
  "MATCHING",
  "ORDERING",
  "NUMERIC",
];

export interface TaskBuilderProps {
  tasks: InteractiveTask[];
  onChange: (tasks: InteractiveTask[]) => void;
  context: {
    stage: "beginning" | "middle" | "end";
    topic: string;
    grade: number;
    subject: string;
    language: "ru" | "kz";
  };
  availableObjectives?: Array<{ code: string; text: string }>;
  availableCriteria?: string[];
}

type TaskVariationStyle = "alternate" | "simpler" | "harder" | "pair" | "shorter";
type TaskGenerationContext = TaskBuilderProps["context"];
const LEVELS: DifferentiationLevel[] = ["A","B","C"];

const VARIATION_LABELS: Record<TaskVariationStyle, { ru: string; kk: string }> = {
  alternate: { ru: "Другой контекст", kk: "Басқа контекст" },
  simpler: { ru: "Проще", kk: "Жеңілірек" },
  harder: { ru: "Сложнее", kk: "Күрделірек" },
  pair: { ru: "Для пары", kk: "Жұптық жұмыс" },
  shorter: { ru: "Короче", kk: "Қысқарақ" },
};

async function requestTaskVariants(context: TaskGenerationContext, baseTask?: InteractiveTask, variationStyle?: TaskVariationStyle, differentiationLevel?: DifferentiationLevel) {
  const cleanBaseTask = baseTask ? { ...baseTask } : undefined;
  if (cleanBaseTask) {
    delete cleanBaseTask.aiGenerated;
    delete cleanBaseTask.aiReviewed;
  }
  const response = await fetch("/api/ai/generate-tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...context, count: 3, ...(cleanBaseTask ? { baseTask: cleanBaseTask } : {}), ...(variationStyle ? { variationStyle } : {}), ...(differentiationLevel ? { differentiationLevel } : {}) }),
  });
  const data = await response.json().catch(() => ({})) as { tasks?: InteractiveTask[]; error?: string };
  if (!response.ok) throw new Error(data.error || "Не удалось подготовить варианты задания.");
  if (!Array.isArray(data.tasks) || data.tasks.length < 2 || data.tasks.length > 3) {
    throw new Error("Сервис вернул меньше двух корректных вариантов. Повторите попытку.");
  }
  return data.tasks.map((task) => ({ ...task, aiGenerated: true, aiReviewed: false }));
}

export function TaskBuilder({ tasks, onChange, context, availableObjectives = [], availableCriteria = [] }: TaskBuilderProps) {
  const [newType, setNewType] = useState<TaskType>("MCQ");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [alternatives, setAlternatives] = useState<InteractiveTask[]>([]);
  const [bulkLevel, setBulkLevel] = useState<DifferentiationLevel | "">("");
  const { locale } = useUiLocale();
  const isKk = locale === "kk";

  function addTask() {
    onChange([...tasks, emptyTask(newType)]);
  }

  function updateTask(idx: number, task: InteractiveTask) {
    onChange(tasks.map((t, i) => (i === idx ? (task.aiGenerated ? { ...task, aiReviewed: false } : task) : t)));
  }

  function updateReview(idx: number, reviewed: boolean) {
    onChange(tasks.map((task, i) => (i === idx && task.aiGenerated ? { ...task, aiReviewed: reviewed } : task)));
  }

  function removeTask(idx: number) {
    onChange(tasks.filter((_, i) => i !== idx));
  }

  async function generateTasks() {
    setAiError(null);
    if (!context.topic.trim()) {
      setAiError(isKk ? "Сабақ тақырыбын көрсетіңіз." : "Укажите тему урока.");
      return;
    }
    setAiLoading(true);
    try {
      setAlternatives(await requestTaskVariants(context, undefined, undefined, bulkLevel || undefined));
    } catch (e) {
      setAiError(e instanceof Error ? e.message : isKk ? "Нұсқаларды жасау мүмкін болмады." : "Не удалось подготовить варианты.");
    } finally {
      setAiLoading(false);
    }
  }

  function acceptAlternative(index: number) {
    const selected = alternatives[index];
    if (!selected) return;
    onChange([...tasks, selected]);
    setAlternatives([]);
    setAiError(null);
  }

  function reuseTask(block: PlanReuseBlock) {
    if (block.kind !== "task") return;
    const copy = JSON.parse(JSON.stringify(block.payload)) as InteractiveTask;
    onChange([...tasks, {
      ...copy,
      id: globalThis.crypto?.randomUUID?.() ?? `copy_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
      copiedFrom: blockProvenance(block),
      ...(copy.aiGenerated ? { aiReviewed: false } : {}),
    }]);
  }

  return (
    <div className="space-y-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="editorial-kicker">
          {isKk ? "Интерактивті тапсырмалар" : "Интерактивные задания"} {tasks.length > 0 && `(${tasks.length})`}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PlanBlockPicker
            kind="task"
            target={{ grade: context.grade, language: context.language, objectiveCodes: availableObjectives.map((objective) => objective.code) }}
            onUse={reuseTask}
          />
          <Select
            value={newType}
            onValueChange={(v) => setNewType(v as TaskType)}
          >
            <SelectTrigger className="w-[220px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {taskTypeLabel(t)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <select
            value={bulkLevel}
            onChange={(e) => setBulkLevel(e.target.value as DifferentiationLevel | "")}
            className="h-9 rounded-lg border border-border bg-surface px-2.5 text-xs text-foreground"
            title={isKk ? "Дифференциация деңгейі" : "Уровень дифференциации"}
            aria-label={isKk ? "AI генерация деңгейі" : "Уровень для AI-генерации"}
          >
            <option value="">{isKk ? "Деңгей — кез келген" : "Уровень — любой"}</option>
            {LEVELS.map((lv) => (
              <option key={lv} value={lv}>{differentiationLevelLabel(lv as DifferentiationLevel, isKk ? "kk" : "ru")}</option>
            ))}
          </select>
          <Button type="button" variant="outline" size="sm" onClick={addTask}>
            <Plus className="w-4 h-4" /> Добавить
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={generateTasks}
            disabled={aiLoading || alternatives.length > 0}
            aria-busy={aiLoading}
            title={isKk ? "AI арқылы 2–3 балама дайындау" : "Подготовить 2–3 альтернативы с AI"}
          >
            {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            {isKk ? "AI нұсқалары" : "AI-варианты"}
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {isKk ? "Ұсыныстар КСП-ға тек сіз таңдағаннан кейін қосылады." : "Предложения не меняют КСП, пока вы явно не добавите выбранный вариант."}
      </p>
      {aiError && (
        <p role="alert" className="rounded-xl border border-border bg-danger-soft p-3 text-xs text-danger">
          {aiError}
        </p>
      )}
      {alternatives.length > 0 && (
        <section aria-label={isKk ? "AI тапсырма нұсқалары" : "Предлагаемые AI варианты"} className="space-y-3 rounded-2xl border border-border bg-muted p-4">
          <div>
            <h3 className="text-sm font-semibold text-foreground">{isKk ? "Таңдау үшін ұсыныстар" : "Варианты для выбора"}</h3>
            <p className="mt-1 text-xs text-muted-foreground">{isKk ? "Әрқайсысын қарап шығыңыз. Таңдалған нұсқа ғана КСП-ға қосылады." : "Просмотрите варианты; в КСП попадёт только тот, который вы примете."}</p>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {alternatives.map((candidate, index) => (
              <TaskCandidate
                key={candidate.id}
                task={candidate}
                index={index}
                isKk={isKk}
                acceptLabel={isKk ? "Осы тапсырманы қосу" : "Добавить как новое задание"}
                onAccept={() => acceptAlternative(index)}
                onReject={() => setAlternatives((current) => current.filter((_, i) => i !== index))}
              />
            ))}
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setAlternatives([])}>
            {isKk ? "Барлық ұсыныстан бас тарту" : "Отклонить все предложения"}
          </Button>
        </section>
      )}
      {tasks.length === 0 && (
        <p className="text-xs text-muted-foreground italic">
          {isKk ? "Әзірге тапсырма жоқ — қолмен қосыңыз немесе AI нұсқаларын қарап шығыңыз." : "Пока заданий нет — добавьте вручную или просмотрите AI-варианты."}
        </p>
      )}
      <div className="space-y-2">
        {tasks.map((task, idx) => (
          <TaskCard
            key={task.id}
            task={task}
            context={context}
            onChange={(t) => updateTask(idx, t)}
            onReviewChange={(reviewed) => updateReview(idx, reviewed)}
            onDelete={() => removeTask(idx)}
            availableObjectives={availableObjectives}
            availableCriteria={availableCriteria}
          />
        ))}
      </div>
    </div>
  );
}

function TaskCandidate({
  task,
  index,
  isKk,
  acceptLabel,
  onAccept,
  onReject,
}: {
  task: InteractiveTask;
  index: number;
  isKk: boolean;
  acceptLabel: string;
  onAccept: () => void;
  onReject: () => void;
}) {
  return (
    <article className="space-y-3 rounded-xl border border-border bg-surface p-3.5 text-foreground shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">{isKk ? `Ұсыныс ${index + 1}` : `Вариант ${index + 1}`}</h4>
        <span className="flex items-center gap-1 text-xs text-muted-foreground">{taskTypeLabel(task.type)} · {task.points} {isKk ? "ұпай" : "балл"}{task.differentiationLevel && <span className={`rounded-full border px-1.5 py-0.5 text-[10px] ${differentiationLevelBadgeClass(task.differentiationLevel)}`}>{task.differentiationLevel}</span>}</span>
      </div>
      <p className="text-sm leading-relaxed text-foreground"><MathText text={task.question} /></p>
      <details>
        <summary className="cursor-pointer text-xs font-medium text-muted-foreground">{isKk ? "Оқушы көрінісін алдын ала қарау" : "Предпросмотр для ученика"}</summary>
        <div className="mt-2 rounded-lg bg-muted p-3"><TaskPlayer task={task} /></div>
      </details>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={onAccept}>{acceptLabel}</Button>
        <Button type="button" variant="ghost" size="sm" onClick={onReject}>{isKk ? "Қабылдамау" : "Отклонить"}</Button>
      </div>
    </article>
  );
}

function TaskCard({
  task,
  onChange,
  onReviewChange,
  onDelete,
  context,
  availableObjectives,
  availableCriteria,
}: {
  task: InteractiveTask;
  onChange: (t: InteractiveTask) => void;
  onReviewChange: (reviewed: boolean) => void;
  onDelete: () => void;
  context: TaskGenerationContext;
  availableObjectives: Array<{ code: string; text: string }>;
  availableCriteria: string[];
}) {
  const [open, setOpen] = useState(true);
  const [preview, setPreview] = useState(false);
  const [variants, setVariants] = useState<InteractiveTask[]>([]);
  const [variantLoading, setVariantLoading] = useState(false);
  const [variantError, setVariantError] = useState<string | null>(null);
  const [variationStyle, setVariationStyle] = useState<TaskVariationStyle>("alternate");
  const [genLevel, setGenLevel] = useState<DifferentiationLevel | "">("");
  const { locale } = useUiLocale();
  const isKk = locale === "kk";

  async function generateAlternatives() {
    setVariantError(null);
    setVariantLoading(true);
    try {
      setVariants(await requestTaskVariants(context, task, variationStyle, genLevel || undefined));
    } catch (error) {
      setVariantError(error instanceof Error ? error.message : isKk ? "Нұсқаларды жасау мүмкін болмады." : "Не удалось подготовить варианты.");
    } finally {
      setVariantLoading(false);
    }
  }

  function acceptVariant(variant: InteractiveTask) {
    onChange({
      ...variant,
      id: task.id,
      points: task.points,
      objectiveCode: task.objectiveCode,
      criterionTexts: task.criterionTexts,
      aiGenerated: true,
      aiReviewed: false,
    });
    setVariants([]);
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/60 px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          {open ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
          <span className="shrink-0 rounded-md bg-primary-soft px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-ink">
            {taskTypeLabel(task.type)}
          </span>
          {task.differentiationLevel && (
            <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${differentiationLevelBadgeClass(task.differentiationLevel)}`}>
              {task.differentiationLevel}
            </span>
          )}
          <span className="line-clamp-2 text-foreground">
            {task.question ? <MathText text={task.question} /> : <em className="text-muted-foreground">без вопроса</em>}
          </span>
        </button>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <label className="sr-only" htmlFor={`variation-style-${task.id}`}>{isKk ? "Нұсқа бағыты" : "Направление варианта"}</label>
          <select
            id={`variation-style-${task.id}`}
            value={variationStyle}
            onChange={(event) => setVariationStyle(event.target.value as TaskVariationStyle)}
            className="max-w-36 rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-foreground"
          >
            {(Object.keys(VARIATION_LABELS) as TaskVariationStyle[]).map((style) => (
              <option key={style} value={style}>{VARIATION_LABELS[style][isKk ? "kk" : "ru"]}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor={`gen-level-${task.id}`}>{isKk ? "Деңгей" : "Уровень"}</label>
          <select
            id={`gen-level-${task.id}`}
            value={genLevel}
            onChange={(e) => setGenLevel(e.target.value as DifferentiationLevel | "")}
            className="max-w-32 rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-foreground"
            title={isKk ? "Генерация деңгейі" : "Уровень генерации"}
          >
            <option value="">{isKk ? "Деңгей — ағымдағы" : "Уровень — как у задания"}</option>
            {LEVELS.map((lv) => (
              <option key={lv} value={lv}>{differentiationLevelLabel(lv as DifferentiationLevel, isKk ? "kk" : "ru")}</option>
            ))}
          </select>
          <Button type="button" variant="outline" size="sm" onClick={generateAlternatives} disabled={variantLoading} aria-busy={variantLoading}>
            {variantLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            {isKk ? "AI нұсқалары" : "AI-варианты"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setPreview(!preview)}
          >
            {preview ? "Скрыть" : "Проба"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onDelete}
            className="text-red-600 hover:text-red-700"
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {task.aiGenerated && (
        <aside className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-warning-soft px-4 py-3 text-xs" aria-label={isKk ? "AI мазмұнының тексерілу күйі" : "Проверка AI-содержимого"}>
          <div>
            <p className="font-semibold text-warning">{task.aiReviewed ? (isKk ? "Мұғалім тексерді" : "Учитель проверил") : (isKk ? "Мұғалім тексеруі қажет" : "Нужно проверить учителю")}</p>
            <p className="mt-0.5 text-muted-foreground">{isKk ? "Дереккөз тіркелмеген — қолмен тексеру бөлек белгіленеді." : "Источники не указаны; ручная проверка — отдельная отметка."}</p>
          </div>
          <label className="flex cursor-pointer items-center gap-2 font-medium text-warning">
            <input type="checkbox" checked={task.aiReviewed === true} onChange={(event) => onReviewChange(event.target.checked)} />
            {task.aiReviewed ? (isKk ? "Тексерілген деп белгіленді" : "Отмечено как проверенное") : (isKk ? "Мазмұнды тексердім" : "Я проверил(а) содержание")}
          </label>
        </aside>
      )}
      {task.copiedFrom && (
        <p className="border-b border-border bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
          {isKk ? "Дереккөз жоспар" : "Скопировано из плана"} «{task.copiedFrom.sourcePlanTitle}» · {task.copiedFrom.sourceGrade} {isKk ? "сынып" : "класс"}
        </p>
      )}

      {variantError && <p role="alert" className="mx-3 mt-3 rounded-lg border border-border bg-danger-soft p-2 text-xs text-danger">{variantError}</p>}
      {variants.length > 0 && (
        <section className="space-y-3 border-b border-border bg-muted p-3" aria-label={isKk ? "Тапсырма баламалары" : "Альтернативы текущего задания"}>
          <div>
            <h3 className="text-sm font-semibold">{isKk ? "Бастапқы тапсырманың баламалары" : "Варианты исходного задания"}</h3>
            <p className="mt-1 text-xs text-muted-foreground">{isKk ? "Бастапқы нұсқа өзгермейді. Таңдасаңыз ғана мәтін жаңарады; ұпайлар мен мақсаттар сақталады." : "Исходная задача не меняется до принятия; при замене баллы, цель и критерии сохраняются."}</p>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {variants.map((variant, index) => (
              <TaskCandidate
                key={variant.id}
                task={variant}
                index={index}
                isKk={isKk}
                acceptLabel={isKk ? "Осы нұсқамен ауыстыру" : "Заменить после проверки"}
                onAccept={() => acceptVariant(variant)}
                onReject={() => setVariants((current) => current.filter((_, i) => i !== index))}
              />
            ))}
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setVariants([])}>{isKk ? "Бастапқы тапсырманы сақтау" : "Сохранить исходное задание"}</Button>
        </section>
      )}

      {open && (
        <div className="p-3 space-y-3">
          <CommonFields task={task} onChange={onChange} />
          {task.type === "MCQ" && <McqEditor task={task} onChange={onChange} />}
          {task.type === "TRUE_FALSE" && <TrueFalseEditor task={task} onChange={onChange} />}
          {task.type === "SHORT_ANSWER" && <ShortAnswerEditor task={task} onChange={onChange} />}
          {task.type === "FILL_BLANK" && <FillBlankEditor task={task} onChange={onChange} />}
          {task.type === "MATCHING" && <MatchingEditor task={task} onChange={onChange} />}
          {task.type === "ORDERING" && <OrderingEditor task={task} onChange={onChange} />}
          {task.type === "NUMERIC" && <NumericEditor task={task} onChange={onChange} />}
          <TaskOptions task={task} onChange={onChange} availableObjectives={availableObjectives} availableCriteria={availableCriteria} />
        </div>
      )}

      {preview && (
        <div className="border-t border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
            Превью для ученика
          </p>
          <TaskPlayer task={task} />
        </div>
      )}
    </div>
  );
}

function CommonFields({
  task,
  onChange,
}: {
  task: InteractiveTask;
  onChange: (t: InteractiveTask) => void;
}) {
  const questionId = `task-question-${task.id}`;
  const pointsId = `task-points-${task.id}`;
  const levelId = `task-level-${task.id}`;
  return (
    <div className="grid grid-cols-1 md:grid-cols-[1fr_110px_160px] gap-3">
      <div>
        <Label htmlFor={questionId}>Вопрос / инструкция</Label>
        <Textarea
          id={questionId}
          rows={2}
          value={task.question}
          onChange={(e) => onChange({ ...task, question: e.target.value })}
          placeholder="Напр. «Какое из чисел является простым?»"
        />
      </div>
      <div>
        <Label htmlFor={pointsId}>Баллов</Label>
        <Input
          id={pointsId}
          type="number"
          min={1}
          max={100}
          value={task.points}
          onChange={(e) => onChange({ ...task, points: Math.max(1, Number(e.target.value) || 1) })}
        />
      </div>
      <div>
        <Label htmlFor={levelId}>Дифференциация</Label>
        <select
          id={levelId}
          value={task.differentiationLevel ?? ""}
          onChange={(e) => {
            const v = e.target.value as DifferentiationLevel | "";
            onChange({ ...task, differentiationLevel: v || undefined });
          }}
          className="flex h-9 w-full rounded-lg border border-border bg-surface px-3 py-1 text-sm text-foreground"
        >
          <option value="">— без уровня —</option>
          {(["A","B","C"] as DifferentiationLevel[]).map((lv) => (
            <option key={lv} value={lv}>{differentiationLevelLabel(lv, "ru")} </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function TaskOptions({
  task,
  onChange,
  availableObjectives,
  availableCriteria,
}: {
  task: InteractiveTask;
  onChange: (t: InteractiveTask) => void;
  availableObjectives: Array<{ code: string; text: string }>;
  availableCriteria: string[];
}) {
  const hasObjectives = availableObjectives.some((o) => o.code);
  const criteria = [...new Set(availableCriteria.map((criterion) => criterion.trim()).filter(Boolean))];
  const { locale } = useUiLocale();
  const isKk = locale === "kk";
  return (
    <details className="group">
      <summary className="text-xs text-muted-foreground cursor-pointer select-none">
        {isKk ? "Қосымша баптаулар — ишара, таймер, мақсаттар мен критерийлер" : "Доп. настройки — подсказка, таймер, цели и критерии"}
      </summary>
      <div className="mt-2 grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="md:col-span-3">
          <Label>Подсказка ученику (за показ снимается 1 балл, у задания на 1 балл бесплатна)</Label>
          <Input
            value={task.hint ?? ""}
            onChange={(e) => onChange({ ...task, hint: e.target.value })}
            placeholder="Напр. «Вспомните правило порядка действий»"
          />
        </div>
        <div>
          <Label>Таймер (сек, 0 = без)</Label>
          <Input
            type="number"
            min={0}
            max={3600}
            value={task.timeLimitSec ?? 0}
            onChange={(e) =>
              onChange({ ...task, timeLimitSec: Math.max(0, Number(e.target.value) || 0) })
            }
          />
        </div>
        {task.type === "MCQ" && (
          <div className="flex items-center gap-2 mt-5">
            <input
              id={`shuffle-${task.id}`}
              type="checkbox"
              checked={!!task.shuffle}
              onChange={(e) => onChange({ ...task, shuffle: e.target.checked })}
            />
            <Label htmlFor={`shuffle-${task.id}`} className="text-sm font-normal">
              Перемешивать варианты
            </Label>
          </div>
        )}
        <div className="md:col-span-3">
          <Label>Привязка к цели ГОСО</Label>
          {hasObjectives ? (
            <Select
              value={task.objectiveCode ?? "__none__"}
              onValueChange={(v) =>
                onChange({ ...task, objectiveCode: v === "__none__" ? undefined : v })
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Выберите цель из КСП" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">— без привязки —</SelectItem>
                {availableObjectives
                  .filter((o) => o.code)
                  .map((o) => (
                    <SelectItem key={o.code} value={o.code}>
                      <span className="tabular-nums text-xs mr-2">{o.code}</span>
                      {o.text.length > 60 ? o.text.slice(0, 60) + "…" : o.text}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          ) : (
            <Input
              value={task.objectiveCode ?? ""}
              onChange={(e) => onChange({ ...task, objectiveCode: e.target.value })}
              placeholder="сначала добавьте цели ГОСО в табе «Цели» — или впишите код вручную"
            />
          )}
        </div>
        <fieldset className="md:col-span-3 space-y-2">
          <legend className="text-sm font-medium">{isKk ? "Байланысты бағалау критерийлері" : "Связанные критерии оценивания"}</legend>
          {criteria.length === 0 ? (
            <p className="text-xs text-muted-foreground">{isKk ? "Алдымен «Мақсаттар» бөлімінде бағалау критерийлерін қосыңыз." : "Добавьте критерии оценивания во вкладке «Цели», затем свяжите их с заданием."}</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {criteria.map((criterion, index) => {
                const id = `criterion-${task.id}-${index}`;
                return (
                  <label key={criterion} htmlFor={id} className="flex items-start gap-2 rounded-lg border border-border bg-surface p-2 text-sm">
                    <input
                      id={id}
                      type="checkbox"
                      checked={(task.criterionTexts ?? []).includes(criterion)}
                      onChange={(event) => {
                        const selected = new Set(task.criterionTexts ?? []);
                        if (event.target.checked) selected.add(criterion);
                        else selected.delete(criterion);
                        onChange({ ...task, criterionTexts: [...selected] });
                      }}
                      className="mt-1"
                    />
                    <span>{criterion}</span>
                  </label>
                );
              })}
            </div>
          )}
        </fieldset>
      </div>
    </details>
  );
}
