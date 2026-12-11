import { COL, getDb, toObjectId } from "@/lib/mongo";
import { getPlanById, type PlanDoc } from "@/lib/plans-repo";
import type { MaterialKind, StageKey } from "@/lib/types/ksp";
import type { WorksheetTask } from "@/lib/handouts/types";

/**
 * Материалы урока на сервере (docs/lesson-kit-design.md, шаг 1). Раньше лист, ООП,
 * карточки и презентация жили только в браузере учителя и терялись при смене
 * устройства; КСП о них не знал. Один материал каждого вида на урок.
 */
export interface PlanMaterialDoc {
  _id: string;
  plan_id: string;
  owner_id: string;
  kind: MaterialKind;
  stage: StageKey;
  title: string;
  payload: unknown;
  created_at: Date;
  updated_at: Date;
}

export interface PlanMaterialSummary {
  kind: MaterialKind;
  stage: StageKey;
  title: string;
  updatedAt: string;
}

/** Ключ документа: один материал вида на урок, повторная генерация заменяет его. */
export const materialId = (planId: string, kind: MaterialKind) => `${planId}:${kind}`;

/** Документ Mongo не больше 16 МБ; лист с картинками — несколько мегабайт. */
const MAX_PAYLOAD_BYTES = 12 * 1024 * 1024;

async function collection() {
  return (await getDb()).collection<PlanMaterialDoc>(COL.planMaterials);
}

export async function savePlanMaterial(input: { planId: string; ownerId: string; kind: MaterialKind; stage: StageKey; title: string; payload: unknown }): Promise<void> {
  const size = Buffer.byteLength(JSON.stringify(input.payload ?? null));
  if (size > MAX_PAYLOAD_BYTES) throw new Error(`Материал слишком большой для сохранения (${Math.round(size / 1024 / 1024)} МБ)`);
  const now = new Date();
  await (await collection()).updateOne(
    { _id: materialId(input.planId, input.kind), owner_id: input.ownerId },
    {
      $set: { plan_id: input.planId, owner_id: input.ownerId, kind: input.kind, stage: input.stage, title: input.title, payload: input.payload, updated_at: now },
      $setOnInsert: { created_at: now },
    },
    { upsert: true },
  );
}

const PLAN_ID = /^[0-9a-f]{24}$/i;

/**
 * Сохраняет созданный материал в урок, если урок принадлежит пользователю. Ошибка
 * сохранения не ломает генерацию: учитель всё равно получает материал в ответе.
 */
export async function saveToOwnedPlan(input: { planId?: string; ownerId: string; kind: MaterialKind; stage?: StageKey; title: string; payload: unknown }): Promise<boolean> {
  if (!input.planId || !PLAN_ID.test(input.planId)) return false;
  try {
    const plan = await getPlanById(input.planId);
    if (!plan || plan.owner_id !== input.ownerId) return false;
    await savePlanMaterial({ ...input, planId: input.planId, stage: input.stage ?? "middle" });
    return true;
  } catch (error) {
    console.error("Plan material save failed", { planId: input.planId, kind: input.kind, error });
    return false;
  }
}

export async function listPlanMaterials(planId: string, ownerId: string): Promise<PlanMaterialSummary[]> {
  const docs = await (await collection())
    .find({ plan_id: planId, owner_id: ownerId }, { projection: { payload: 0 } })
    .sort({ updated_at: -1 })
    .toArray();
  return docs.map((doc) => ({ kind: doc.kind, stage: doc.stage, title: doc.title, updatedAt: doc.updated_at.toISOString() }));
}

export interface LessonMaterialsGroup {
  planId: string;
  title: string;
  grade: number;
  subjectId: string | null;
  updatedAt: string;
  materials: PlanMaterialSummary[];
}

/** Сколько материалов смотрим для «Моих материалов»: 8 видов × 60+ уроков. */
const OWNER_MATERIALS_LIMIT = 500;

/**
 * «Мои материалы»: всё, что создано для уроков владельца, сгруппировано по уроку.
 * Материалы удалённых уроков не показываем. Поиск — по теме урока и названию материала.
 */
export async function listMaterialsByLesson(ownerId: string, query = ""): Promise<LessonMaterialsGroup[]> {
  const docs = await (await collection())
    .find({ owner_id: ownerId }, { projection: { payload: 0 } })
    .sort({ updated_at: -1 })
    .limit(OWNER_MATERIALS_LIMIT)
    .toArray();
  const ids = [...new Set(docs.map((doc) => doc.plan_id))].map(toObjectId).filter((id) => id !== null);
  if (ids.length === 0) return [];
  const plans = await (await getDb())
    .collection<PlanDoc>(COL.plans)
    .find({ _id: { $in: ids }, owner_id: ownerId }, { projection: { title: 1, grade: 1, subject_id: 1, "content.topic": 1 } })
    .toArray();
  const byId = new Map(plans.map((plan) => [String(plan._id), plan]));
  const needle = query.trim().toLocaleLowerCase("ru");
  const groups = new Map<string, LessonMaterialsGroup>();
  for (const doc of docs) {
    const plan = byId.get(doc.plan_id);
    if (!plan) continue;
    let group = groups.get(doc.plan_id);
    if (!group) {
      group = { planId: doc.plan_id, title: plan.content?.topic || plan.title, grade: plan.grade, subjectId: plan.subject_id, updatedAt: doc.updated_at.toISOString(), materials: [] };
      groups.set(doc.plan_id, group);
    }
    group.materials.push({ kind: doc.kind, stage: doc.stage, title: doc.title, updatedAt: doc.updated_at.toISOString() });
  }
  const all = [...groups.values()];
  if (!needle) return all;
  return all.filter((g) => [g.title, ...g.materials.map((m) => m.title)].some((text) => text.toLocaleLowerCase("ru").includes(needle)));
}

export async function getPlanMaterial(planId: string, ownerId: string, kind: MaterialKind): Promise<PlanMaterialDoc | null> {
  return (await collection()).findOne({ _id: materialId(planId, kind), owner_id: ownerId });
}

/** Все сохранённые материалы урока с payload (для выгрузки полного комплекта в ZIP). */
export async function listFullPlanMaterials(planId: string, ownerId: string): Promise<PlanMaterialDoc[]> {
  return (await collection())
    .find({ plan_id: planId, owner_id: ownerId })
    .sort({ updated_at: -1 })
    .toArray();
}

/** Задания рабочего листа без картинок и Word-файла: для баллов в «Оценивании». */
export async function getWorksheetTasks(planId: string, ownerId: string): Promise<{ stage: StageKey; tasks: WorksheetTask[] } | null> {
  const doc = await (await collection()).findOne(
    { _id: materialId(planId, "worksheet"), owner_id: ownerId },
    { projection: { stage: 1, "payload.handout.tasks.descriptor": 1, "payload.handout.tasks.criterion": 1, "payload.handout.tasks.points": 1 } },
  );
  const tasks = (doc?.payload as { handout?: { tasks?: WorksheetTask[] } } | undefined)?.handout?.tasks;
  return doc && Array.isArray(tasks) ? { stage: doc.stage, tasks } : null;
}

/** Карточки групп или пар без картинок: названия и задания для слайда «Групповая работа». */
export async function getGroupCardsSummary(planId: string, ownerId: string): Promise<{ mode: "group" | "pair"; cards: Array<{ title: string; tasks: string[] }> } | null> {
  const docs = await (await collection())
    .find(
      { _id: { $in: [materialId(planId, "group_cards"), materialId(planId, "pair_cards")] }, owner_id: ownerId },
      { projection: { kind: 1, updated_at: 1, "payload.cards.title": 1, "payload.cards.tasks.text": 1 } },
    )
    .sort({ updated_at: -1 })
    .limit(1)
    .toArray();
  const doc = docs[0];
  const cards = (doc?.payload as { cards?: Array<{ title?: string; tasks?: Array<{ text?: string }> }> } | undefined)?.cards;
  if (!doc || !Array.isArray(cards) || cards.length === 0) return null;
  return {
    mode: doc.kind === "pair_cards" ? "pair" : "group",
    cards: cards.map((card) => ({ title: card.title ?? "", tasks: (card.tasks ?? []).map((task) => task.text ?? "").filter(Boolean) })),
  };
}

export async function deletePlanMaterial(planId: string, ownerId: string, kind: MaterialKind): Promise<boolean> {
  const result = await (await collection()).deleteOne({ _id: materialId(planId, kind), owner_id: ownerId });
  return result.deletedCount > 0;
}
