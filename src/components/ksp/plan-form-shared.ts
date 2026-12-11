import type { KspContent, Language } from "@/lib/types/ksp";
import { fill, type Dict } from "@/lib/i18n/dictionaries";
import type { DraftState } from "./hooks/use-plan-draft";

/** Функциональная форма обязательна: колбэки AI приходят позже клика и не должны читать устаревший content. */
export type SetContent = (next: KspContent | ((prev: KspContent) => KspContent)) => void;

/** Контекст для точечных AI-кнопок и редактора этапов. */
export interface AiFieldContext {
  topic: string;
  subject: string;
  grade: number;
  language: Language;
}

/** Элемент диффа AI-результата: что изменится при применении. */
export interface DiffItem {
  label: string;
  filled: boolean; // true — поле было пустым; false — перезапись
  preview: string; // начало нового значения
}
export type ContentDiff = DiffItem[];

export function sameEditableDraft(a: DraftState, b: DraftState): boolean {
  return JSON.stringify({ ...a, id: undefined }) === JSON.stringify({ ...b, id: undefined });
}

export function formatSavedAt(value: string | null): string {
  if (!value) return "—";
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
  } catch {
    return value;
  }
}

/** Сравнивает контент до/после AI: список изменённых полей для подтверждения. */
export function diffContent(before: KspContent, after: KspContent, t: Dict): ContentDiff {
  const out: ContentDiff = [];
  const str = (v: unknown): string => (Array.isArray(v) ? v.map(String).join("; ") : String(v ?? ""));
  const push = (label: string, b: unknown, a: unknown) => {
    const bs = str(b).trim();
    const as = str(a).trim();
    if (!as || as === bs) return;
    out.push({ label, filled: !bs, preview: as.slice(0, 140) + (as.length > 140 ? "…" : "") });
  };
  const d = t.planEditor.diff;
  push(d.topic, before.topic, after.topic);
  push(d.lessonObjectives, before.lessonObjectives, after.lessonObjectives);
  push(d.criteria, before.assessmentCriteria, after.assessmentCriteria);
  push(d.terms, before.languageObjectives?.terms, after.languageObjectives?.terms);
  push(d.phrases, before.languageObjectives?.phrases, after.languageObjectives?.phrases);
  push(d.values, before.values, after.values);
  push(d.links, before.crossCurricularLinks, after.crossCurricularLinks);
  push(d.prior, before.priorKnowledge, after.priorKnowledge);
  const stageNames = {
    beginning: d.stageBeginning,
    middle: d.stageMiddle,
    end: d.stageEnd,
  } as const;
  (Object.keys(stageNames) as Array<keyof typeof stageNames>).forEach((key) => {
    const b = before.stages[key];
    const a = after.stages[key];
    if (!b || !a) return;
    const name = stageNames[key];
    push(`${name}: ${d.time}`, b.time, a.time);
    push(`${name}: ${d.teacherWords}`, b.teacherActions, a.teacherActions);
    push(`${name}: ${d.studentActions}`, b.studentActions, a.studentActions);
    push(`${name}: ${d.resources}`, b.resources, a.resources);
    push(`${name}: ${d.questions}`, b.keyQuestions, a.keyQuestions);
    push(`${name}: ${d.descriptors}`, b.descriptors, a.descriptors);
    push(`${name}: ${d.assessment}`, b.assessmentMethod, a.assessmentMethod);
    const bt = (b.tasks ?? []).length;
    const at = (a.tasks ?? []).length;
    if (at > 0 && (at !== bt || JSON.stringify(b.tasks) !== JSON.stringify(a.tasks))) {
      out.push({
        label: `${name}: ${fill(d.tasks, { n: at })}`,
        filled: bt === 0,
        preview: (a.tasks ?? []).map((task) => task.question).join("; ").slice(0, 140),
      });
    }
  });
  push(d.homework, before.stages.end?.homework, after.stages.end?.homework);
  push(d.summary, before.stages.end?.summary, after.stages.end?.summary);
  push(d.formative, before.evaluation?.formativeAssessment, after.evaluation?.formativeAssessment);
  push(d.differentiation, before.evaluation?.differentiation, after.evaluation?.differentiation);
  push(d.health, before.evaluation?.healthAndSafety, after.evaluation?.healthAndSafety);
  push(d.reflection, before.evaluation?.reflection, after.evaluation?.reflection);
  return out;
}
