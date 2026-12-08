import "server-only";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { COL, getDb, toObjectId } from "@/lib/mongo";

/**
 * Классы и группы учителя.
 *
 * Учитель ведёт несколько параллельных нагрузок: «5-А», «7-Б», кружок, секция.
 * Привязка плана к классу даёт группировку в дашборде, корректный подсчёт
 * нагрузки за четверть и возможность смотреть успеваемость по классу, а не
 * по всем классам сразу.
 */

export type SubgroupMode = "none" | "numbered" | "gender";

export interface ClassSubgroup {
  /** Стабильный идентификатор подгруппы: "1", "2", "boys", "girls" и т.п. */
  id: string;
  /** Отображаемое название: «1 подгруппа», «2 подгруппа», «Мальчики», «Девочки». */
  name: string;
  /** Плановое количество учеников в подгруппе (необязательно). */
  count?: number | null;
}

export interface TeacherClassDoc {
  _id?: ObjectId;
  owner_id: string;
  /** Отображаемое название: «5-А», «7-Б», «Кружок робототехники». */
  name: string;
  /** Класс 1–11, если это параллель; null для кружков и секций. */
  grade: number | null;
  /** Учебный год, чтобы «5-А» этого года не смешивалась с прошлым. */
  year: number;
  /** Общее количество учеников в классе (плановое / по списку). */
  students_count?: number | null;
  /** Количество мальчиков. */
  boys_count?: number | null;
  /** Количество девочек. */
  girls_count?: number | null;
  /** Режим деления на подгруппы: без деления, 1/2 подгруппы, мальчики/девочки. */
  subgroup_mode?: SubgroupMode;
  /** Список подгрупп класса (для информатики, языков, худ. труда, физкультуры). */
  subgroups?: ClassSubgroup[];
  created_at: Date;
  updated_at: Date;
}

export interface TeacherClass {
  id: string;
  name: string;
  grade: number | null;
  year: number;
  studentsCount: number | null;
  boysCount: number | null;
  girlsCount: number | null;
  subgroupMode: SubgroupMode;
  subgroups: ClassSubgroup[];
  createdAt: string;
}

/** Лимит нагрузки, чтобы случайно не завёл 500 классов. */
const MAX_CLASSES = 40;
const MAX_STUDENTS_PER_CLASS = 60;

const classNameSchema = z.string().trim().min(1, "Укажите название").max(60);
const gradeSchema = z.coerce.number().int().min(1).max(11).nullable();
const countSchema = z.number().int().min(0).max(MAX_STUDENTS_PER_CLASS).nullable();
const subgroupModeSchema = z.enum(["none", "numbered", "gender"]);
const subgroupItemSchema = z.object({
  id: z.string().trim().min(1).max(24),
  name: z.string().trim().min(1).max(40),
  count: countSchema.optional().default(null),
});

export const classInputSchema = z.object({
  name: classNameSchema,
  grade: gradeSchema.optional().default(null),
  studentsCount: countSchema.optional().default(null),
  boysCount: countSchema.optional().default(null),
  girlsCount: countSchema.optional().default(null),
  subgroupMode: subgroupModeSchema.optional().default("none"),
  subgroups: z.array(subgroupItemSchema).max(4).optional(),
});

export type ClassInput = {
  name: string;
  grade?: number | null;
  studentsCount?: number | null;
  boysCount?: number | null;
  girlsCount?: number | null;
  subgroupMode?: SubgroupMode;
  subgroups?: ClassSubgroup[];
};

export function defaultSubgroupsForMode(
  mode: SubgroupMode,
  counts?: { studentsCount?: number | null; boysCount?: number | null; girlsCount?: number | null },
): ClassSubgroup[] {
  if (mode === "numbered") {
    const total = counts?.studentsCount ?? null;
    const first = total !== null ? Math.ceil(total / 2) : null;
    const second = total !== null ? Math.floor(total / 2) : null;
    return [
      { id: "1", name: "1 подгруппа", count: first },
      { id: "2", name: "2 подгруппа", count: second },
    ];
  }
  if (mode === "gender") {
    return [
      { id: "boys", name: "Мальчики", count: counts?.boysCount ?? null },
      { id: "girls", name: "Девочки", count: counts?.girlsCount ?? null },
    ];
  }
  return [];
}

function normalizeAndValidateClassInput(
  input: ClassInput,
):
  | {
      ok: true;
      data: {
        name: string;
        grade: number | null;
        studentsCount: number | null;
        boysCount: number | null;
        girlsCount: number | null;
        subgroupMode: SubgroupMode;
        subgroups: ClassSubgroup[];
      };
    }
  | { ok: false; error: string } {
  const parsed = classInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Проверьте данные" };
  }

  let { studentsCount } = parsed.data;
  const { name, grade, boysCount, girlsCount, subgroupMode } = parsed.data;

  if (studentsCount === null && boysCount !== null && girlsCount !== null) {
    const sum = boysCount + girlsCount;
    if (sum > MAX_STUDENTS_PER_CLASS) {
      return { ok: false, error: `Укажите не более ${MAX_STUDENTS_PER_CLASS} учеников в одном классе.` };
    }
    studentsCount = sum;
  }

  if (studentsCount !== null) {
    if (boysCount !== null && boysCount > studentsCount) {
      return { ok: false, error: "Количество мальчиков не может превышать общее число учеников." };
    }
    if (girlsCount !== null && girlsCount > studentsCount) {
      return { ok: false, error: "Количество девочек не может превышать общее число учеников." };
    }
    if (boysCount !== null && girlsCount !== null && boysCount + girlsCount > studentsCount) {
      return { ok: false, error: "Сумма мальчиков и девочек не может превышать общее число учеников." };
    }
  }

  const rawSubgroups =
    subgroupMode === "none"
      ? []
      : parsed.data.subgroups && parsed.data.subgroups.length > 0
        ? parsed.data.subgroups.map((sg) => ({
            id: sg.id,
            name: sg.name,
            count: sg.count ?? null,
          }))
        : defaultSubgroupsForMode(subgroupMode, { studentsCount, boysCount, girlsCount });

  if (studentsCount !== null && rawSubgroups.length > 0) {
    const knownSubgroupSum = rawSubgroups.reduce((sum, sg) => sum + (sg.count ?? 0), 0);
    if (knownSubgroupSum > studentsCount) {
      return { ok: false, error: "Сумма учеников по подгруппам превышает общее число учеников." };
    }
  }

  return {
    ok: true,
    data: {
      name,
      grade: grade ?? null,
      studentsCount,
      boysCount,
      girlsCount,
      subgroupMode,
      subgroups: rawSubgroups,
    },
  };
}

/** Текущий учебный год: учебный год в РК начинается 1 сентября. */
export function currentSchoolYear(now = new Date()): number {
  const month = now.getUTCMonth() + 1; // 1..12
  // До конца августа ещё идёт учебный год, начавшийся в прошлом календаре.
  return month >= 9 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}

function toRow(doc: TeacherClassDoc): TeacherClass {
  const subgroupMode: SubgroupMode =
    doc.subgroup_mode === "numbered" || doc.subgroup_mode === "gender" ? doc.subgroup_mode : "none";
  const subgroups: ClassSubgroup[] = Array.isArray(doc.subgroups)
    ? doc.subgroups
        .filter((sg) => sg && typeof sg.id === "string" && typeof sg.name === "string")
        .map((sg) => ({
          id: sg.id,
          name: sg.name,
          count: typeof sg.count === "number" ? sg.count : null,
        }))
    : defaultSubgroupsForMode(subgroupMode, {
        studentsCount: doc.students_count ?? null,
        boysCount: doc.boys_count ?? null,
        girlsCount: doc.girls_count ?? null,
      });

  return {
    id: doc._id!.toString(),
    name: doc.name,
    grade: doc.grade,
    year: doc.year,
    studentsCount: typeof doc.students_count === "number" ? doc.students_count : null,
    boysCount: typeof doc.boys_count === "number" ? doc.boys_count : null,
    girlsCount: typeof doc.girls_count === "number" ? doc.girls_count : null,
    subgroupMode,
    subgroups,
    createdAt: doc.created_at.toISOString(),
  };
}

export async function listClasses(ownerId: string, year?: number): Promise<TeacherClass[]> {
  const db = await getDb();
  const filter: Record<string, unknown> = { owner_id: ownerId };
  if (year !== undefined) filter.year = year;
  const rows = await db
    .collection<TeacherClassDoc>(COL.classes)
    .find(filter)
    // Сначала параллели по классу, потом всё остальное — так список читается.
    .sort({ year: -1, grade: 1, name: 1 })
    .limit(MAX_CLASSES)
    .toArray();
  return rows.map(toRow);
}

/** Классы текущего учебного года — то, что показываем в конструкторе по умолчанию. */
export async function listCurrentClasses(ownerId: string): Promise<TeacherClass[]> {
  return listClasses(ownerId, currentSchoolYear());
}

export async function getClassById(ownerId: string, classId: string): Promise<TeacherClass | null> {
  const oid = toObjectId(classId);
  if (!oid) return null;
  const db = await getDb();
  const doc = await db.collection<TeacherClassDoc>(COL.classes).findOne({ _id: oid, owner_id: ownerId });
  return doc ? toRow(doc) : null;
}

export async function createClass(
  ownerId: string,
  input: ClassInput,
): Promise<{ ok: true; class: TeacherClass } | { ok: false; error: string }> {
  const validated = normalizeAndValidateClassInput(input);
  if (!validated.ok) return validated;
  const db = await getDb();
  const count = await db.collection(COL.classes).countDocuments({ owner_id: ownerId });
  if (count >= MAX_CLASSES) {
    return { ok: false, error: `Можно завести не более ${MAX_CLASSES} классов и групп. Удалите лишние.` };
  }
  const now = new Date();
  const year = currentSchoolYear();
  try {
    const created = await db.collection<TeacherClassDoc>(COL.classes).insertOne({
      owner_id: ownerId,
      name: validated.data.name,
      grade: validated.data.grade,
      year,
      students_count: validated.data.studentsCount,
      boys_count: validated.data.boysCount,
      girls_count: validated.data.girlsCount,
      subgroup_mode: validated.data.subgroupMode,
      subgroups: validated.data.subgroups,
      created_at: now,
      updated_at: now,
    });
    return {
      ok: true,
      class: {
        id: created.insertedId.toString(),
        name: validated.data.name,
        grade: validated.data.grade,
        year,
        studentsCount: validated.data.studentsCount,
        boysCount: validated.data.boysCount,
        girlsCount: validated.data.girlsCount,
        subgroupMode: validated.data.subgroupMode,
        subgroups: validated.data.subgroups,
        createdAt: now.toISOString(),
      },
    };
  } catch (e) {
    if ((e as { code?: number }).code === 11000) {
      return { ok: false, error: "Класс с таким названием уже есть." };
    }
    throw e;
  }
}

export async function updateClass(
  ownerId: string,
  classId: string,
  input: ClassInput,
): Promise<{ ok: true; class: TeacherClass } | { ok: false; error: string }> {
  const oid = toObjectId(classId);
  if (!oid) return { ok: false, error: "Класс не найден" };
  const validated = normalizeAndValidateClassInput(input);
  if (!validated.ok) return validated;
  const db = await getDb();
  const existing = await db.collection<TeacherClassDoc>(COL.classes).findOne({ _id: oid, owner_id: ownerId });
  if (!existing) return { ok: false, error: "Класс не найден" };
  const now = new Date();
  try {
    const res = await db.collection<TeacherClassDoc>(COL.classes).updateOne(
      { _id: oid, owner_id: ownerId },
      {
        $set: {
          name: validated.data.name,
          grade: validated.data.grade,
          students_count: validated.data.studentsCount,
          boys_count: validated.data.boysCount,
          girls_count: validated.data.girlsCount,
          subgroup_mode: validated.data.subgroupMode,
          subgroups: validated.data.subgroups,
          updated_at: now,
        },
      },
    );
    if (res.matchedCount === 0) return { ok: false, error: "Класс не найден" };
    return {
      ok: true,
      class: {
        id: classId,
        name: validated.data.name,
        grade: validated.data.grade,
        year: existing.year,
        studentsCount: validated.data.studentsCount,
        boysCount: validated.data.boysCount,
        girlsCount: validated.data.girlsCount,
        subgroupMode: validated.data.subgroupMode,
        subgroups: validated.data.subgroups,
        createdAt: existing.created_at.toISOString(),
      },
    };
  } catch (e) {
    if ((e as { code?: number }).code === 11000) {
      return { ok: false, error: "Класс с таким названием уже есть." };
    }
    throw e;
  }
}

export async function renameClass(
  ownerId: string,
  classId: string,
  name: string,
): Promise<{ ok: boolean; error?: string }> {
  const oid = toObjectId(classId);
  if (!oid) return { ok: false, error: "Класс не найден" };
  const parsed = classNameSchema.safeParse(name);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Проверьте название" };
  const db = await getDb();
  try {
    // owner_id в фильтре: чужой класс переименовать нельзя.
    const res = await db.collection(COL.classes).updateOne(
      { _id: oid, owner_id: ownerId },
      { $set: { name: parsed.data, updated_at: new Date() } },
    );
    if (res.matchedCount === 0) return { ok: false, error: "Класс не найден" };
    return { ok: true };
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return { ok: false, error: "Класс с таким названием уже есть." };
    throw e;
  }
}

/**
 * Удаление класса. Планы не удаляются — у них просто пропадает привязка,
 * иначе одно нажатие уничтожило бы работу за год.
 */
export async function deleteClass(ownerId: string, classId: string): Promise<{ ok: boolean; error?: string }> {
  const oid = toObjectId(classId);
  if (!oid) return { ok: false, error: "Класс не найден" };
  const db = await getDb();
  const res = await db.collection(COL.classes).deleteOne({ _id: oid, owner_id: ownerId });
  if (res.deletedCount === 0) return { ok: false, error: "Класс не найден" };
  await Promise.all([
    db.collection(COL.plans).updateMany({ owner_id: ownerId, class_id: classId }, { $unset: { class_id: "" } }),
    db.collection(COL.kits).updateMany({ owner_id: ownerId, class_id: classId }, { $unset: { class_id: "" } }),
  ]);
  return { ok: true };
}

/** Принадлежит ли класс владельцу — для защиты привязки в формах. */
export async function classBelongsTo(ownerId: string, classId: string | null | undefined): Promise<boolean> {
  if (!classId) return true; // привязка необязательна
  const oid = toObjectId(classId);
  if (!oid) return false;
  const db = await getDb();
  const doc = await db.collection(COL.classes).findOne({ _id: oid, owner_id: ownerId }, { projection: { _id: 1 } });
  return Boolean(doc);
}

/** Карта «id → название» для подписей в списках. */
export async function classNameMap(ownerId: string): Promise<Record<string, string>> {
  const rows = await listClasses(ownerId);
  return Object.fromEntries(rows.map((c) => [c.id, c.name]));
}
