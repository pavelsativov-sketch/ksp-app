/**
 * «Пакет фактов» для ИИ и проверка «ИИ не может придумать цифру».
 *
 * ИИ получает только проверенные факты с идентификаторами (F1, F2…), а сервер
 * затем убирает из ответа каждое предложение, где есть число, которого нет в
 * фактах. Имена учеников наружу не уходят: вместо них метки S1, S2…
 * Здесь же детерминированные рекомендации без ИИ — на случай отказа провайдеров.
 */
import { createHash } from "node:crypto";
import type { RootCause, StudentProfile, TopicMastery, TopicStat } from "./engine";
import { MASTERY, type PerformanceKind } from "./types";

export type Lang = "ru" | "kk";

export interface Fact {
  id: string;
  text: string;
  topic?: string;
}

export interface Recommendation {
  topic: string;
  priority: number;
  action: string;
  exercises: string[];
  teacherTip: string;
  basedOn: string[];
}

export interface PlanWeek {
  week: number;
  focus: string;
  activities: string[];
}

export interface StudentRecommendations {
  summary: string;
  items: Recommendation[];
  plan: PlanWeek[];
}

export const fmt = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",").replace("-", "−");
const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : fmt(n));

const KIND_LABEL: Record<Lang, Record<PerformanceKind, string>> = {
  ru: { current: "текущая", sor: "СОР", soch: "СОЧ", test: "тест", homework: "ДЗ", attendance: "посещаемость" },
  kk: { current: "ағымдағы", sor: "БЖБ", soch: "ТЖБ", test: "тест", homework: "ҮЖ", attendance: "қатысу" },
};

export function factsHash(facts: Fact[]): string {
  return createHash("sha256").update(JSON.stringify(facts)).digest("hex").slice(0, 16);
}

export function makeFacts(texts: { text: string; topic?: string }[]): Fact[] {
  return texts.map((f, i) => ({ id: `F${i + 1}`, ...f }));
}

function topicFact(t: TopicMastery, classAvg: number | undefined, lang: Lang): string {
  const parts = t.evidence.slice(-4).map((e) => `${KIND_LABEL[lang][e.kind]} ${fmt(e.scorePct)}%`).join(", ");
  const cls = classAvg === undefined ? "" : lang === "kk" ? `; сынып орташасы ${fmt(classAvg)}%` : `; средний по классу ${fmt(classAvg)}%`;
  return lang === "kk"
    ? `«${t.topic}» тақырыбы: ${fmt(t.pct)}% (${t.count} жұмыс: ${parts})${cls}`
    : `Тема «${t.topic}»: ${fmt(t.pct)}% по ${t.count} ${t.count === 1 ? "работе" : "работам"} (${parts})${cls}`;
}

function rootFact(rc: RootCause, lang: Lang): string {
  return lang === "kk"
    ? `Ертерек өткен «${rc.cause}» тақырыбы: ${fmt(rc.causePct)}%; сынып бойынша «${rc.topic}» тақырыбымен байланысы r=${fmt(rc.correlation)} (n=${rc.n} оқушы)`
    : `Более ранняя тема «${rc.cause}»: ${fmt(rc.causePct)}%; по классу связана с темой «${rc.topic}», r=${fmt(rc.correlation)} (n=${rc.n} учеников)`;
}

/** Проверенные факты об ученике — единственный вход для ИИ. */
export function buildStudentFacts(profile: StudentProfile, subject: string, lang: Lang): Fact[] {
  const kk = lang === "kk";
  const out: { text: string; topic?: string }[] = [];
  out.push({
    text: kk
      ? `${profile.className} сыныбы, ${subject}: оқушының орташа нәтижесі ${profile.overall === null ? "—" : `${fmt(profile.overall)}%`}, ${profile.topics.length} тақырып`
      : `${profile.className}, ${subject}: средний результат ученика ${profile.overall === null ? "—" : `${fmt(profile.overall)}%`} по ${profile.topics.length} темам`,
  });
  for (const t of profile.weakTopics.slice(0, 4)) out.push({ text: topicFact(t, profile.classTopicAvg[t.topic], lang), topic: t.topic });
  for (const rc of profile.rootCauses.slice(0, 3)) out.push({ text: rootFact(rc, lang), topic: rc.cause });
  const middling = profile.topics.filter((t) => t.level === "attention").sort((a, b) => a.pct - b.pct).slice(0, 2);
  for (const t of middling) {
    if (!out.some((f) => f.topic === t.topic)) out.push({ text: topicFact(t, profile.classTopicAvg[t.topic], lang), topic: t.topic });
  }
  const strong = profile.topics.filter((t) => t.level === "strong").sort((a, b) => b.pct - a.pct).slice(0, 2);
  for (const t of strong) {
    out.push({ text: kk ? `Жақсы меңгерілген тақырып «${t.topic}»: ${fmt(t.pct)}%` : `Хорошо освоена тема «${t.topic}»: ${fmt(t.pct)}%`, topic: t.topic });
  }
  const tr = profile.trend;
  if (tr.points.length >= 2) {
    out.push({
      text: kk
        ? `Динамика ${tr.points.length} апта: ${signed(tr.slopePerWeek)} п.п./апта, барлығы ${signed(tr.deltaPct)} п.п.${tr.declining ? " (тұрақты төмендеу)" : ""}`
        : `Динамика за ${tr.points.length} нед.: ${signed(tr.slopePerWeek)} п.п./нед, всего ${signed(tr.deltaPct)} п.п.${tr.declining ? " (устойчивое снижение)" : ""}`,
    });
  }
  if (profile.attendance.absent > 0) {
    out.push({
      text: kk
        ? `Себепсіз қатыспау: ${profile.attendance.absent} (${profile.attendance.marks} белгіден)`
        : `Пропуски без уважительной причины: ${profile.attendance.absent} из ${profile.attendance.marks} отметок`,
    });
  }
  return makeFacts(out);
}

/** Тема «Проценты» класса: средний и доля ниже порога — для группы/ассистента. */
export function topicStatFact(className: string, subject: string, t: TopicStat, lang: Lang, gap: number = MASTERY.gap): string {
  return lang === "kk"
    ? `${className}, ${subject}, «${t.topic}»: орташа ${fmt(t.avgPct)}%, ${gap}%-дан төмен ${t.studentsBelowGap} оқушы (${t.studentsTotal} ішінен)`
    : `${className}, ${subject}, тема «${t.topic}»: средний ${fmt(t.avgPct)}%, ниже ${gap}% у ${t.studentsBelowGap} из ${t.studentsTotal} учеников`;
}

// ---------- Проверка чисел ----------

const NUMBER_RE = /\d+(?:[.,]\d+)?/g;
/** Метки фактов и учеников (F3, S12) — не числа о данных. */
const TOKEN_RE = /\b[FS]\d+\b/g;

const normNum = (s: string) => String(Number(s.replace(",", ".")));

export function numbersIn(text: string): string[] {
  return (text.replace(TOKEN_RE, " ").match(NUMBER_RE) ?? []).map(normNum);
}

/** Все числа, которые встречаются в фактах. Плюс разрешённые служебные (номера недель и т.п.). */
export function allowedNumbers(facts: Fact[], extra: number[] = []): Set<string> {
  const set = new Set<string>(extra.map((n) => String(n)));
  for (const f of facts) for (const n of numbersIn(f.text)) set.add(n);
  return set;
}

/**
 * Убирает предложения, где есть число не из фактов. Возвращает очищенный текст
 * и сколько предложений пришлось убрать (показывается учителю как «проверено»).
 */
export function guardNumbers(text: string, allowed: Set<string>): { text: string; removed: number } {
  const sentences = text.split(/(?<=[.!?;])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const kept = sentences.filter((s) => numbersIn(s).every((n) => allowed.has(n)));
  return { text: kept.join(" "), removed: sentences.length - kept.length };
}

export interface GuardStats {
  removedSentences: number;
  droppedItems: number;
}

/** Проверка рекомендаций ИИ: ссылки только на известные факты, числа только из фактов. */
export function verifyRecommendations(raw: StudentRecommendations, facts: Fact[]): { result: StudentRecommendations; guard: GuardStats } {
  const ids = new Set(facts.map((f) => f.id));
  const allowed = allowedNumbers(facts, [1, 2, 3, 4]);
  const guard: GuardStats = { removedSentences: 0, droppedItems: 0 };
  const clean = (s: string) => {
    const g = guardNumbers(s, allowed);
    guard.removedSentences += g.removed;
    return g.text;
  };
  const items: Recommendation[] = [];
  for (const item of raw.items) {
    const basedOn = item.basedOn.filter((id) => ids.has(id));
    const action = clean(item.action);
    if (!basedOn.length || !action) {
      guard.droppedItems += 1;
      continue;
    }
    // Упражнения — учебный материал (в них есть свои числа), их не сверяем с данными.
    items.push({ ...item, basedOn, action, teacherTip: clean(item.teacherTip) });
  }
  const plan = raw.plan
    .map((w) => ({ ...w, focus: clean(w.focus) }))
    .filter((w) => w.focus);
  return { result: { summary: clean(raw.summary), items, plan }, guard };
}

// ---------- Детерминированный запасной вариант ----------

function exercisesFor(topic: string, lang: Lang): string[] {
  return lang === "kk"
    ? [
        `Бастапқы деңгей: «${topic}» бойынша шешілген 2 мысалды талдап, 3 ұқсас есеп шығару`,
        `Бастапқы деңгей: негізгі ережені өз сөзімен жазып, 1 мысал келтіру`,
        `Орта деңгей: «${topic}» бойынша 4 есеп, біреуін шешу жолын түсіндіріп`,
      ]
    : [
        `Начальный уровень: разобрать 2 решённых примера по теме «${topic}» и решить 3 похожих`,
        `Начальный уровень: своими словами записать главное правило и привести 1 пример`,
        `Средний уровень: решить 4 задачи по теме «${topic}», для одной объяснить ход решения`,
      ];
}

/** Рекомендации без ИИ: сначала более ранняя «корневая» тема, затем сама слабая тема. */
export function fallbackRecommendations(profile: StudentProfile, facts: Fact[], lang: Lang, gap: number = MASTERY.gap): StudentRecommendations {
  const kk = lang === "kk";
  const factFor = (topic: string) => facts.filter((f) => f.topic === topic).map((f) => f.id);
  const items: Recommendation[] = [];
  const seen = new Set<string>();
  for (const weak of profile.weakTopics.slice(0, 3)) {
    const rc = profile.rootCauses.find((r) => r.topic === weak.topic);
    if (rc && !seen.has(rc.cause)) {
      seen.add(rc.cause);
      items.push({
        topic: rc.cause,
        priority: items.length + 1,
        action: kk
          ? `Алдымен «${rc.cause}» тақырыбын қайталау: ол ертерек өтілген және «${weak.topic}» нәтижесімен байланысты.`
          : `Сначала повторить «${rc.cause}»: эта тема шла раньше и по данным класса связана с результатом по «${weak.topic}».`,
        exercises: exercisesFor(rc.cause, lang),
        teacherTip: kk ? "Бұл — деректердегі заңдылық, себеп емес: қысқа ауызша сұрақпен тексеріңіз." : "Это закономерность в данных, а не установленная причина: проверьте коротким устным опросом.",
        basedOn: [...factFor(rc.cause), ...factFor(weak.topic)],
      });
    }
    if (seen.has(weak.topic)) continue;
    seen.add(weak.topic);
    items.push({
      topic: weak.topic,
      priority: items.length + 1,
      action: kk ? `«${weak.topic}» тақырыбын мысалдар арқылы қайталау.` : `Повторить тему «${weak.topic}» на разобранных примерах.`,
      exercises: exercisesFor(weak.topic, lang),
      teacherTip: kk ? "Қай қадамда қате жіберілетінін 1–2 есеппен анықтаңыз." : "На 1–2 задачах посмотрите, на каком шаге возникает ошибка.",
      basedOn: factFor(weak.topic),
    });
  }
  const topics = items.map((i) => i.topic);
  const plan: PlanWeek[] = topics.length
    ? [
        { week: 1, focus: topics[0]!, activities: kk ? ["Ережені қайталау", "Бастапқы деңгейдегі жаттығулар"] : ["Повторение правила", "Упражнения начального уровня"] },
        { week: 2, focus: topics[1] ?? topics[0]!, activities: kk ? ["Орта деңгейдегі есептер", "Қатемен жұмыс"] : ["Задачи среднего уровня", "Работа над ошибками"] },
        { week: 3, focus: kk ? "Қысқа тексеру жұмысы" : "Короткая проверочная работа", activities: kk ? ["Аралас есептер", "Нәтижені талдау"] : ["Смешанные задачи по темам недель 1–2", "Разбор результата с учеником"] },
      ]
    : [];
  const summary = topics.length
    ? kk
      ? `Деректер бойынша назар аударатын тақырыптар: ${topics.map((t) => `«${t}»`).join(", ")}.`
      : `По данным стоит уделить внимание темам: ${topics.map((t) => `«${t}»`).join(", ")}.`
    : kk
      ? `${gap}%-дан төмен тақырыптар жоқ.`
      : `Тем ниже ${gap}% нет — серьёзных пробелов по данным не видно.`;
  return { summary, items, plan };
}

/** Метки S1, S2… обратно в имена — только в ответе учителю, ИИ имён не видит. */
export function restoreNames(text: string, names: string[]): string {
  return text.replace(/\bS(\d+)\b/g, (m, i: string) => names[Number(i) - 1] ?? m);
}
