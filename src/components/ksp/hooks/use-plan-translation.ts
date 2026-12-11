"use client";

import { useState } from "react";
import type { KspContent, Language } from "@/lib/types/ksp";

export interface PlanTranslationInput {
  targetLanguage: Language;
  grade: number;
  subject: string;
  title: string;
  section: string;
  content: KspContent;
}

export interface TranslatedPlan {
  title?: string;
  section?: string;
  content: KspContent;
}

/** Зеркальный перевод КСП ↔ ҚМЖ с сохранением кодов целей ГОСО. Применение решает форма. */
export function usePlanTranslation(fallbackError: string) {
  const [translating, setTranslating] = useState(false);

  async function translate(input: PlanTranslationInput): Promise<{ data?: TranslatedPlan; error?: string }> {
    setTranslating(true);
    try {
      const res = await fetch("/api/ai/translate-ksp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; title?: string; section?: string; content?: KspContent };
      if (!res.ok || !data.content) return { error: data.error ?? fallbackError };
      return { data: { title: data.title, section: data.section, content: data.content } };
    } catch (e) {
      return { error: e instanceof Error ? e.message : fallbackError };
    } finally {
      setTranslating(false);
    }
  }

  return { translating, translate };
}
