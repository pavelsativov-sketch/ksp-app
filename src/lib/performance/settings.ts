/**
 * Настройки анализа учителя: пороги «пробел» / «внимание» и чувствительность
 * к снижению. Меняют только подсветку и группировку в аналитике, не оценки.
 */
import { z } from "zod";
import { COL, getDb } from "@/lib/mongo";
import { DEFAULT_THRESHOLDS, MASTERY, type Thresholds } from "./types";

export const DECLINE_SENSITIVITY = ["low", "normal", "high"] as const;
export type DeclineSensitivity = (typeof DECLINE_SENSITIVITY)[number];

/** Чем выше чувствительность, тем меньший спад уже отмечается как снижение. */
const DECLINE_RULES: Record<DeclineSensitivity, Pick<Thresholds, "declineSlopePerWeek" | "declineTotalDrop">> = {
  low: { declineSlopePerWeek: -3, declineTotalDrop: -15 },
  normal: { declineSlopePerWeek: DEFAULT_THRESHOLDS.declineSlopePerWeek, declineTotalDrop: DEFAULT_THRESHOLDS.declineTotalDrop },
  high: { declineSlopePerWeek: -1, declineTotalDrop: -5 },
};

export const performanceSettingsSchema = z
  .object({
    gap: z.number().int().min(30).max(60),
    attention: z.number().int().max(85),
    decline: z.enum(DECLINE_SENSITIVITY),
  })
  .strict()
  .refine((s) => s.attention >= s.gap + 5, { message: "attention must be at least gap + 5", path: ["attention"] });

export type PerformanceSettings = z.infer<typeof performanceSettingsSchema>;

export const DEFAULT_SETTINGS: PerformanceSettings = { gap: MASTERY.gap, attention: MASTERY.attention, decline: "normal" };

export function thresholdsOf(s: PerformanceSettings): Thresholds {
  return { gap: s.gap, attention: s.attention, strong: Math.max(MASTERY.strong, s.attention), ...DECLINE_RULES[s.decline] };
}

interface SettingsDoc extends PerformanceSettings {
  _id: string;
  updated_at: Date;
}

async function col() {
  return (await getDb()).collection<SettingsDoc>(COL.performanceSettings);
}

/** Настройки владельца; при отсутствии или ошибке базы — значения по умолчанию. */
export async function getPerformanceSettings(ownerId: string): Promise<PerformanceSettings> {
  try {
    const doc = await (await col()).findOne({ _id: ownerId });
    if (!doc) return DEFAULT_SETTINGS;
    const parsed = performanceSettingsSchema.safeParse({ gap: doc.gap, attention: doc.attention, decline: doc.decline });
    return parsed.success ? parsed.data : DEFAULT_SETTINGS;
  } catch (error) {
    console.error("[performance] settings load failed:", error instanceof Error ? error.message : error);
    return DEFAULT_SETTINGS;
  }
}

export async function getThresholds(ownerId: string): Promise<Thresholds> {
  return thresholdsOf(await getPerformanceSettings(ownerId));
}

export async function savePerformanceSettings(ownerId: string, settings: PerformanceSettings): Promise<void> {
  await (await col()).updateOne(
    { _id: ownerId },
    { $set: { gap: settings.gap, attention: settings.attention, decline: settings.decline, updated_at: new Date() } },
    { upsert: true },
  );
}
