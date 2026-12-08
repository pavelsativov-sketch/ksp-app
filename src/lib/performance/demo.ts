/**
 * Демо-данные «Умной аналитики»: детерминированный синтетический журнал без
 * реальных учеников (имена — условные «имя + инициал»). Нужен, чтобы учитель
 * увидел аналитику до загрузки своего журнала.
 *
 * В данные заложены закономерности, которые движок должен найти:
 * - 7А, математика: у части класса слабые «Десятичные дроби» и «Проценты»
 *   (связаны: Проценты ≈ Десятичные − 18), поэтому rootCauses находит корень;
 * - ученик из примера задания: Обыкн. 85, Десятичные 75, Проценты 42, Уравнения 90;
 * - самая трудная тема класса — «Проценты»;
 * - трое учеников с устойчивым снижением по неделям;
 * - один ученик с 4 пропусками без уважительной причины.
 */
import { studentKeyOf, type AttendanceMark, type PerformanceKind, type PerformanceRecord } from "./types";

const WEEKS = 10;
const SOR_MAX = 20;
const SOCH_TASK_MAX = 10;

const SUBJECTS: { name: string; lessonsPerWeek: number; topics: { topic: string; offset: number }[] }[] = [
  {
    name: "Математика",
    lessonsPerWeek: 3,
    topics: [
      { topic: "Обыкновенные дроби", offset: 0 },
      { topic: "Десятичные дроби", offset: -5 },
      { topic: "Проценты", offset: 0 }, // считается от «Десятичных», см. topicPct
      { topic: "Пропорции", offset: -3 },
      { topic: "Уравнения", offset: 0 },
    ],
  },
  {
    name: "Физика",
    lessonsPerWeek: 2,
    topics: [
      { topic: "Физические величины и измерения", offset: 2 },
      { topic: "Механическое движение", offset: -2 },
      { topic: "Плотность вещества", offset: -6 },
      { topic: "Сила тяжести и вес тела", offset: -4 },
      { topic: "Давление", offset: -3 },
    ],
  },
  {
    name: "Казахский язык",
    lessonsPerWeek: 2,
    topics: [
      { topic: "Менің отбасым", offset: 3 },
      { topic: "Табиғат және адам", offset: -2 },
      { topic: "Салт-дәстүр", offset: -4 },
      { topic: "Спорт және денсаулық", offset: 0 },
    ],
  },
];

const NAMES_7A = [
  "Арман Т.", "Айгерим С.", "Данияр К.", "Алина М.", "Ерлан Б.", "Камила Ж.", "Нурсултан А.",
  "Полина В.", "Тимур Е.", "Дана Р.", "Максим Л.", "Асель Н.", "Санжар О.", "Виктория П.",
];
const NAMES_7B = [
  "Алихан Д.", "Мадина Ж.", "Илья С.", "Жанель К.", "Ринат М.", "Аружан Т.", "Кирилл Н.",
  "Томирис Б.", "Ержан А.", "София Г.", "Бекзат У.", "Анель Х.", "Даниил Ф.", "Сабина Ы.",
];

/** Ученик из примера задания: фиксированные проценты по темам математики. */
const EXAMPLE_STUDENT = "Арман Т.";
const EXAMPLE_PCT: Record<string, number> = {
  "Обыкновенные дроби": 85,
  "Десятичные дроби": 75,
  Проценты: 42,
  Пропорции: 70,
  Уравнения: 90,
};
/** Слабые «Десятичные» → «Проценты» (корень проблемы) в 7А. */
const WEAK_DECIMALS = new Set(["Данияр К.", "Ерлан Б.", "Максим Л.", "Санжар О."]);
/** Устойчивое снижение по неделям. */
const DECLINING = new Set(["Нурсултан А.", "Ринат М.", "Ержан А."]);
/** Пропуски без уважительной причины. */
const TRUANT = "Кирилл Н.";
const TRUANT_ABSENCES = 4;

export const DEMO_PLANTED = {
  exampleStudent: EXAMPLE_STUDENT,
  weakDecimals: [...WEAK_DECIMALS],
  declining: [...DECLINING],
  truant: TRUANT,
  hardestMathTopic: "Проценты",
} as const;

/** mulberry32: маленький детерминированный ГПСЧ. */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Понедельники последних WEEKS недель, последняя — текущая. */
function weekMondays(today: Date): Date[] {
  const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return Array.from({ length: WEEKS }, (_, i) => new Date(d.getTime() - (WEEKS - 1 - i) * 7 * 86_400_000));
}

interface StudentModel {
  name: string;
  base: number;
  decimals: number; // освоение «Десятичных» (для связи с «Процентами»)
  noise: number;
}

function topicPct(s: StudentModel, subject: string, topic: string, offset: number, week: number, rnd: () => number): number {
  if (DECLINING.has(s.name)) return 90 - 5 * week; // ~90 → ~45 за 10 недель
  if (subject === "Математика" && s.name === EXAMPLE_STUDENT) return EXAMPLE_PCT[topic] ?? s.base;
  if (subject === "Математика" && topic === "Десятичные дроби") return s.decimals;
  if (subject === "Математика" && topic === "Проценты") return s.decimals - 18 + (rnd() - 0.5) * 6;
  return s.base + offset;
}

/**
 * Синтетический журнал 7А и 7Б за 10 недель: текущие оценки, СОР по каждой теме,
 * СОЧ (задания по темам) в последнюю неделю, отметки посещаемости на каждом уроке.
 */
export function buildDemoRecords(ownerId: string, schoolId: string | null, today: Date = new Date()): PerformanceRecord[] {
  const mondays = weekMondays(today);
  const todayIso = isoDate(today);
  const out: PerformanceRecord[] = [];
  const classes: [string, string[], number][] = [
    ["7А", NAMES_7A, 7001],
    ["7Б", NAMES_7B, 7002],
  ];

  for (const [className, names, seed] of classes) {
    const rnd = prng(seed);
    const students: StudentModel[] = names.map((name) => {
      const base = WEAK_DECIMALS.has(name) ? 80 + rnd() * 8 : 64 + rnd() * 28;
      const decimals = WEAK_DECIMALS.has(name) ? 52 + rnd() * 8 : base - 5 + (rnd() - 0.5) * 12;
      return { name, base, decimals, noise: name === EXAMPLE_STUDENT ? 0 : 6 };
    });

    const push = (
      s: StudentModel,
      subject: string,
      topic: string,
      kind: PerformanceKind,
      date: string,
      ref: string,
      extra: { scorePct?: number | null; rawScore?: number | null; maxScore?: number | null; attendance?: AttendanceMark | null },
    ) => {
      out.push({
        ownerId,
        schoolId,
        className,
        subject,
        studentName: s.name,
        studentKey: studentKeyOf(s.name),
        topic,
        section: null,
        kind,
        scorePct: extra.scorePct ?? null,
        rawScore: extra.rawScore ?? null,
        maxScore: extra.maxScore ?? null,
        attendance: extra.attendance ?? null,
        date: date > todayIso ? todayIso : date,
        source: "demo",
        sourceRef: `demo:${className}:${ref}`,
      });
    };

    for (const subj of SUBJECTS) {
      const nTopics = subj.topics.length;
      const topicOfWeek = (w: number) => subj.topics[Math.min(nTopics - 1, Math.floor((w * nTopics) / WEEKS))]!;
      let truantLeft = className === "7Б" && subj.name === "Математика" ? TRUANT_ABSENCES : 0;

      for (let w = 0; w < WEEKS; w++) {
        const t = topicOfWeek(w);
        const lastWeekOfTopic = topicOfWeek(w + 1) !== t || w === WEEKS - 1;
        for (let l = 0; l < subj.lessonsPerWeek; l++) {
          const date = isoDate(new Date(mondays[w]!.getTime() + l * 86_400_000));
          const ref = `${subj.name}:w${w}:l${l}`;
          for (const s of students) {
            let mark: AttendanceMark = "present";
            if (s.name === TRUANT && truantLeft > 0 && w >= 3 && l === 0) {
              mark = "absent";
              truantLeft -= 1;
            } else if (s.name !== TRUANT && rnd() < 0.04) {
              mark = (["sick", "excused", "late"] as const)[Math.floor(rnd() * 3)]!;
            }
            push(s, subj.name, t.topic, "attendance", date, `${ref}:att`, { attendance: mark });
            if (mark !== "present" && mark !== "late") continue;
            if (rnd() > 0.6) continue; // оценку получает не каждый ученик на каждом уроке
            const p = topicPct(s, subj.name, t.topic, t.offset, w, rnd);
            const grade = clamp(Math.round((p + (rnd() - 0.5) * 2 * s.noise) / 10), 1, 10);
            push(s, subj.name, t.topic, "current", date, ref, { scorePct: grade * 10, rawScore: grade, maxScore: 10 });
          }
        }
        if (lastWeekOfTopic) {
          const date = isoDate(new Date(mondays[w]!.getTime() + 3 * 86_400_000));
          for (const s of students) {
            const p = topicPct(s, subj.name, t.topic, t.offset, w, rnd);
            const raw = clamp(Math.round(((p + (rnd() - 0.5) * 2 * s.noise) / 100) * SOR_MAX), 0, SOR_MAX);
            push(s, subj.name, t.topic, "sor", date, `${subj.name}:sor:${t.topic}`, {
              scorePct: (raw / SOR_MAX) * 100,
              rawScore: raw,
              maxScore: SOR_MAX,
            });
          }
        }
      }

      // СОЧ: по одному заданию на тему четверти, в последнюю неделю.
      const sochDate = isoDate(new Date(mondays[WEEKS - 1]!.getTime() + 4 * 86_400_000));
      subj.topics.forEach((t, i) => {
        for (const s of students) {
          const p = topicPct(s, subj.name, t.topic, t.offset, WEEKS - 1, rnd);
          const raw = clamp(Math.round(((p + (rnd() - 0.5) * 2 * s.noise) / 100) * SOCH_TASK_MAX), 0, SOCH_TASK_MAX);
          push(s, subj.name, t.topic, "soch", sochDate, `${subj.name}:soch:task${i + 1}`, {
            scorePct: (raw / SOCH_TASK_MAX) * 100,
            rawScore: raw,
            maxScore: SOCH_TASK_MAX,
          });
        }
      });
    }
  }
  return out;
}
