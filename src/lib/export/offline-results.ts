import { z } from "zod";
import { normalizeRecord } from "@/lib/performance/repo";
import { MASTERY, type PerformanceKind, type PerformanceRecord } from "@/lib/performance/types";
import {
  cleanClassName,
  cleanStudentDisplayName,
  cleanSubjectName,
  scaleHomeworkToTen,
} from "@/lib/journal";

/**
 * Pure parser and converter for Mekty offline HTML result bundles (.json).
 *
 * Keeps validation & conversion free of DB imports so it can be unit-tested
 * directly and reused across API routes.
 */

const workKindSchema = z
  .enum(["current", "sor", "soch", "test", "homework"])
  .catch("test");

const offlineGapSchema = z.object({
  topic: z.string().trim().min(1).max(240),
  objectiveCode: z.string().trim().max(80).nullable().optional(),
  earned: z.number().finite().min(0).max(1000),
  max: z.number().finite().positive().max(1000),
  pct: z.number().finite().min(0).max(100).optional(),
});

const offlineTaskResultSchema = z.object({
  index: z.number().int().min(0).max(100),
  id: z.string().trim().max(100).optional(),
  question: z.string().trim().max(2000).optional().default(""),
  type: z.string().trim().max(40).optional().default("MCQ"),
  topic: z.string().trim().max(240).optional().default(""),
  objectiveCode: z.string().trim().max(80).nullable().optional(),
  criterion: z.string().trim().max(400).nullable().optional(),
  correct: z.boolean(),
  omitted: z.boolean().optional().default(false),
  score: z.number().finite().min(0).max(200),
  maxScore: z.number().finite().positive().max(200),
  answer: z.unknown().optional(),
});

const offlineSubmissionSchema = z.object({
  studentName: z.string().trim().min(1).max(160),
  className: z.string().trim().max(40).optional().default(""),
  submittedAt: z.string().trim().max(40).optional(),
  score: z.number().finite().min(0).max(5000),
  maxScore: z.number().finite().positive().max(5000),
  scorePct: z.number().finite().min(0).max(100).optional(),
  grade10: z.number().int().min(1).max(10).optional(),
  tasks: z.array(offlineTaskResultSchema).max(100).optional().default([]),
  gaps: z.array(offlineGapSchema).max(100).optional().default([]),
});

export const offlineResultBundleSchema = z.object({
  format: z.literal("mekty-offline-result"),
  schemaVersion: z.literal(1),
  exportedAt: z.string().trim().max(40).optional(),
  work: z.object({
    workId: z.string().trim().max(160).optional().default("offline"),
    assignmentId: z.string().trim().max(64).nullable().optional(),
    assignmentCode: z.string().trim().max(16).nullable().optional(),
    planId: z.string().trim().max(64).nullable().optional(),
    title: z.string().trim().min(1).max(240),
    topic: z.string().trim().max(240).optional().default(""),
    subject: z.string().trim().max(120).optional().default(""),
    grade: z.number().int().min(1).max(11).nullable().optional(),
    className: z.string().trim().max(40).optional().default(""),
    kind: workKindSchema.default("test"),
    maxScore: z.number().finite().positive().max(5000).optional(),
    language: z.enum(["ru", "kz"]).optional().default("ru"),
  }),
  submissions: z.array(offlineSubmissionSchema).min(1).max(500),
});

export type OfflineResultBundle = z.infer<typeof offlineResultBundleSchema>;
export type OfflineSubmission = z.infer<typeof offlineSubmissionSchema>;

export interface ParsedOfflineStudentRow {
  studentName: string;
  className: string;
  subject: string;
  workTitle: string;
  topic: string;
  kind: PerformanceKind;
  date: string;
  score: number;
  maxScore: number;
  scorePct: number;
  grade10: number;
  gaps: Array<{ topic: string; objectiveCode: string | null; earned: number; max: number; pct: number; level: "gap" | "attention" | "ok" }>;
  perTask: Array<{ correct: boolean; score: number; omitted: boolean }>;
  assignmentId: string | null;
  assignmentCode: string | null;
  workId: string;
}

export interface ParsedOfflineImport {
  rows: ParsedOfflineStudentRow[];
  performanceRecords: PerformanceRecord[];
  errors: Array<{ file: string; message: string }>;
}

function isoDateFrom(raw?: string): string {
  if (raw && /^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const d = raw ? new Date(raw) : new Date();
  return Number.isNaN(d.getTime()) ? new Date().toISOString().slice(0, 10) : d.toISOString().slice(0, 10);
}

/**
 * Parses one or multiple raw JSON texts (each containing either a single bundle
 * or an array of bundles) into validated student rows + PerformanceRecord list
 * (overall work record + per-objective/topic gap records).
 */
export function parseOfflineResultInputs(
  inputs: Array<{ name: string; text: string }>,
  opts: {
    ownerId: string;
    schoolId?: string | null;
    overrideClassName?: string;
    overrideSubject?: string;
    overrideAssignmentId?: string | null;
  },
): ParsedOfflineImport {
  const rows: ParsedOfflineStudentRow[] = [];
  const performanceRecords: PerformanceRecord[] = [];
  const errors: Array<{ file: string; message: string }> = [];

  for (const item of inputs) {
    let raw: unknown;
    try {
      raw = JSON.parse(item.text.trim());
    } catch {
      errors.push({ file: item.name, message: "Некорректный JSON-файл результата" });
      continue;
    }

    const candidates = Array.isArray(raw) ? raw : [raw];
    for (const candidate of candidates) {
      const parsed = offlineResultBundleSchema.safeParse(candidate);
      if (!parsed.success) {
        errors.push({
          file: item.name,
          message: `Неизвестный формат файла (ожидается результат офлайн-работы Mekty)`,
        });
        continue;
      }

      const bundle = parsed.data;
      const work = bundle.work;
      const subject = cleanSubjectName(opts.overrideSubject?.trim() || work.subject);
      const workTopic = (work.topic || work.title).trim();

      for (const sub of bundle.submissions) {
        const studentName = cleanStudentDisplayName(sub.studentName);
        if (studentName.length < 2) {
          errors.push({ file: item.name, message: `Слишком короткое имя ученика: «${sub.studentName}»` });
          continue;
        }

        const className = cleanClassName(
          opts.overrideClassName?.trim() || sub.className || work.className,
          work.grade ?? null,
        );

        // Recompute from per-task breakdown when available to prevent accidental inconsistency
        let score = sub.score;
        let maxScore = sub.maxScore;
        if (sub.tasks.length > 0) {
          maxScore = sub.tasks.reduce((acc, t) => acc + Math.max(1, t.maxScore), 0);
          score = sub.tasks.reduce((acc, t) => acc + Math.min(Math.max(0, t.score), Math.max(1, t.maxScore)), 0);
        } else {
          maxScore = Math.max(1, maxScore);
          score = Math.min(maxScore, Math.max(0, score));
        }

        const scorePct = Math.round((score / maxScore) * 1000) / 10;
        const grade10 = scaleHomeworkToTen(score, maxScore);
        const date = isoDateFrom(sub.submittedAt || bundle.exportedAt);

        // Build topic/objective gaps from tasks (preferred) or bundle.gaps
        const gapBuckets = new Map<string, { topic: string; objectiveCode: string | null; earned: number; max: number }>();
        if (sub.tasks.length > 0) {
          for (const t of sub.tasks) {
            const label = t.objectiveCode
              ? `${t.objectiveCode}${t.criterion ? ` — ${t.criterion}` : ""}`
              : (t.topic || workTopic);
            const cur = gapBuckets.get(label) ?? {
              topic: label,
              objectiveCode: t.objectiveCode ?? null,
              earned: 0,
              max: 0,
            };
            cur.earned += Math.min(Math.max(0, t.score), Math.max(1, t.maxScore));
            cur.max += Math.max(1, t.maxScore);
            gapBuckets.set(label, cur);
          }
        } else {
          for (const g of sub.gaps) {
            const earned = Math.min(Math.max(0, g.earned), Math.max(1, g.max));
            const max = Math.max(1, g.max);
            gapBuckets.set(g.topic, {
              topic: g.topic,
              objectiveCode: g.objectiveCode ?? null,
              earned,
              max,
            });
          }
        }

        const gaps = [...gapBuckets.values()]
          .map((g) => {
            const pct = g.max > 0 ? Math.round((g.earned / g.max) * 100) : 0;
            const level: "gap" | "attention" | "ok" =
              pct < MASTERY.gap ? "gap" : pct < MASTERY.attention ? "attention" : "ok";
            return { ...g, pct, level };
          })
          .sort((a, b) => a.pct - b.pct);

        const assignmentId = opts.overrideAssignmentId || work.assignmentId || null;
        const assignmentCode = work.assignmentCode || null;

        rows.push({
          studentName,
          className,
          subject,
          workTitle: work.title,
          topic: workTopic,
          kind: work.kind,
          date,
          score,
          maxScore,
          scorePct,
          grade10,
          gaps,
          perTask: sub.tasks.map((t) => ({
            correct: t.correct,
            score: Math.min(Math.max(0, t.score), Math.max(1, t.maxScore)),
            omitted: Boolean(t.omitted),
          })),
          assignmentId,
          assignmentCode,
          workId: work.workId,
        });

        // 1. Overall work record for performance analytics
        const mainRec = normalizeRecord({
          ownerId: opts.ownerId,
          schoolId: opts.schoolId ?? null,
          className,
          subject,
          studentName,
          topic: workTopic,
          section: work.title !== workTopic ? work.title : null,
          kind: work.kind,
          scorePct,
          rawScore: score,
          maxScore,
          date,
          source: "offline",
          sourceRef: `offline:${work.workId}`,
        });
        if (mainRec) performanceRecords.push(mainRec);

        // 2. Per-objective / sub-topic records so gap engine pinpoints exact gaps
        for (const g of gaps) {
          if (g.topic.trim().toLowerCase() === workTopic.trim().toLowerCase()) continue;
          const subRec = normalizeRecord({
            ownerId: opts.ownerId,
            schoolId: opts.schoolId ?? null,
            className,
            subject,
            studentName,
            topic: g.topic,
            section: work.title,
            kind: work.kind,
            scorePct: g.pct,
            rawScore: g.earned,
            maxScore: g.max,
            date,
            source: "offline",
            sourceRef: `offline:${work.workId}:${g.objectiveCode ?? g.topic.slice(0, 40)}`,
          });
          if (subRec) performanceRecords.push(subRec);
        }
      }
    }
  }

  return { rows, performanceRecords, errors };
}
