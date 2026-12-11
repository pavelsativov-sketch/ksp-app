"use server";

import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { isStudentOnlyUser } from "@/lib/school-permissions";
import { getDict } from "@/lib/i18n/server";
import { listFacets, listRecords } from "@/lib/performance/repo";
import { masteryByStudent, studentProfile } from "@/lib/performance/engine";
import { buildStudentFacts } from "@/lib/performance/explain";
import { sorWorksFrom, type SorWork } from "@/lib/school/analytics-prefill";

/**
 * Данные «Аналитики успеваемости» учителя для генераторов ИОМ и анализа СОР/СОЧ.
 * Учитель видит только свои записи (listRecords по owner_id). ФИО ученика
 * возвращается только для выбора в списке; к ИИ уходят факты и баллы без имён.
 */
const text = z.string().trim().min(1).max(80);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

type Fail = { error: string };

async function teacher(): Promise<{ id: string; kk: boolean } | Fail> {
  const [{ locale }, user] = await Promise.all([getDict(), getCurrentUser()]);
  const kk = locale === "kk";
  if (!user) return { error: kk ? "Жүйеге кіріңіз." : "Войдите в систему." };
  if (await isStudentOnlyUser(user.id)) return { error: kk ? "Қолжетімділік жоқ." : "Нет доступа." };
  return { id: user.id, kk };
}

const failed = (kk: boolean): Fail => ({ error: kk ? "Талдау деректерін жүктеу мүмкін болмады." : "Не удалось загрузить данные аналитики." });

/** Классы и предметы, по которым у учителя есть результаты. */
export async function analyticsClassesAction(): Promise<{ classes: { className: string; subjects: string[] }[] } | Fail> {
  const me = await teacher();
  if ("error" in me) return me;
  try {
    const facets = await listFacets(me.id);
    return { classes: facets.classes.map(({ className, subjects }) => ({ className, subjects })) };
  } catch {
    return failed(me.kk);
  }
}

/** Ученики класса по предмету: от самого слабого среднего к сильному. */
export async function analyticsStudentsAction(
  className: string,
  subject: string,
): Promise<{ students: { key: string; name: string; overall: number | null }[] } | Fail> {
  const me = await teacher();
  if ("error" in me) return me;
  const input = z.object({ className: text, subject: text }).safeParse({ className, subject });
  if (!input.success) return failed(me.kk);
  try {
    const records = await listRecords(me.id, input.data);
    const students = masteryByStudent(records)
      .map((s) => ({ key: s.studentKey, name: s.studentName, overall: s.overall === null ? null : Math.round(s.overall) }))
      .sort((a, b) => (a.overall ?? 101) - (b.overall ?? 101));
    return { students };
  } catch {
    return failed(me.kk);
  }
}

/** Пробелы ученика для ИОМ: слабые темы, возможные корни, динамика — проверенные факты без ФИО. */
export async function iomPrefillAction(
  className: string,
  subject: string,
  studentKey: string,
): Promise<{ gaps: string; track: "gaps" | "gifted" } | Fail> {
  const me = await teacher();
  if ("error" in me) return me;
  const input = z.object({ className: text, subject: text, studentKey: z.string().trim().min(1).max(200) }).safeParse({ className, subject, studentKey });
  if (!input.success) return failed(me.kk);
  try {
    const records = await listRecords(me.id, { className: input.data.className, subject: input.data.subject });
    const profile = studentProfile(records, input.data.studentKey);
    if (!profile) return { error: me.kk ? "Бұл оқушы бойынша нәтиже жоқ." : "По этому ученику нет результатов." };
    const facts = buildStudentFacts(profile, input.data.subject, me.kk ? "kk" : "ru");
    return {
      gaps: facts.map((f) => `• ${f.text}`).join("\n").slice(0, 1500),
      track: (profile.overall ?? 0) >= 85 && profile.weakTopics.length === 0 ? "gifted" : "gaps",
    };
  } catch {
    return failed(me.kk);
  }
}

/** СОР/СОЧ класса за период: баллы без имён — сразу в анализ. */
export async function sorWorksAction(
  className: string,
  subject: string,
  from: string,
  to: string,
): Promise<{ works: SorWork[] } | Fail> {
  const me = await teacher();
  if ("error" in me) return me;
  const input = z.object({ className: text, subject: text, from: date, to: date }).safeParse({ className, subject, from, to });
  if (!input.success) return failed(me.kk);
  try {
    return { works: sorWorksFrom(await listRecords(me.id, input.data)) };
  } catch {
    return failed(me.kk);
  }
}
