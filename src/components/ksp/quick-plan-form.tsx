"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUiLocale } from "@/components/i18n/use-ui-locale";

export interface QuickPlanSubject {
  /** Название из каталога ГОСО (по-русски): его ждёт /api/lessons. */
  name: string;
  label: string;
  min: number;
  max: number;
}

const GRADES = Array.from({ length: 11 }, (_, i) => i + 1);

/**
 * Главный путь создания КСП: предмет, класс, тема и язык — остальное составляет ИИ
 * тем же генератором, что и «Урок за один шаг» на главной.
 */
export function QuickPlanForm({
  subjects,
  initial,
}: {
  subjects: QuickPlanSubject[];
  initial?: { subject?: string; grade?: number; topic?: string };
}) {
  const router = useRouter();
  const { t } = useUiLocale();
  const q = t.lessonPlan.quick;
  const [grade, setGrade] = useState(initial?.grade ?? 5);
  const [subject, setSubject] = useState(initial?.subject ?? "");
  const [topic, setTopic] = useState(initial?.topic ?? "");
  const [language, setLanguage] = useState<"ru" | "kz">("ru");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const available = subjects.filter((s) => grade >= s.min && grade <= s.max);
  const chosen = available.some((s) => s.name === subject) ? subject : available[0]?.name ?? "";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!topic.trim()) {
      setError(q.topicEmpty);
      return;
    }
    if (!chosen) {
      setError(q.noSubjects);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/lessons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grade, subject: chosen, topic: topic.trim(), language }),
      });
      const data = (await res.json().catch(() => ({}))) as { planId?: string; error?: string };
      if (!res.ok || !data.planId) throw new Error(data.error ?? q.error);
      router.push(`/plans/${data.planId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : q.error);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5 rounded-3xl border border-border bg-surface p-5 shadow-card md:p-7" aria-busy={busy}>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_7rem_9rem]">
        <div className="space-y-1.5">
          <Label htmlFor="quick-subject">{q.subject}</Label>
          <Select value={chosen} onValueChange={setSubject} disabled={busy || available.length === 0}>
            <SelectTrigger id="quick-subject"><SelectValue placeholder={q.noSubjects} /></SelectTrigger>
            <SelectContent>
              {available.map((s) => <SelectItem key={s.name} value={s.name}>{s.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="quick-grade">{q.grade}</Label>
          <Select value={String(grade)} onValueChange={(v) => setGrade(Number(v))} disabled={busy}>
            <SelectTrigger id="quick-grade"><SelectValue /></SelectTrigger>
            <SelectContent>
              {GRADES.map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="quick-language">{q.language}</Label>
          <Select value={language} onValueChange={(v) => setLanguage(v as "ru" | "kz")} disabled={busy}>
            <SelectTrigger id="quick-language"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ru">{t.planEditor.meta.langRu}</SelectItem>
              <SelectItem value="kz">{t.planEditor.meta.langKz}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="quick-topic">{q.topic}</Label>
        <Input
          id="quick-topic"
          value={topic}
          onChange={(e) => { setTopic(e.target.value); setError(""); }}
          placeholder={q.topicPh}
          maxLength={300}
          disabled={busy}
          aria-invalid={Boolean(error) && !topic.trim()}
          className="h-12 text-base"
        />
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <Button type="submit" size="lg" disabled={busy} className="w-full sm:w-auto">
          {busy ? <Loader2 className="animate-spin" /> : <Sparkles />}
          {busy ? q.creating : q.create}
        </Button>
        {busy ? (
          <p role="status" className="text-sm text-muted-foreground">{q.timing}</p>
        ) : (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span>{q.or}</span>
            <Link href="/plans/new?mode=manual" className="font-semibold text-ink underline decoration-border-strong underline-offset-4 hover:text-primary">{q.manual}</Link>
            <span aria-hidden="true">·</span>
            <Link href="/templates" className="font-semibold text-ink underline decoration-border-strong underline-offset-4 hover:text-primary">{q.fromTemplate}</Link>
          </p>
        )}
      </div>
    </form>
  );
}
