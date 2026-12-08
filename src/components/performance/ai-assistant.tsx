"use client";

import { useState, type FormEvent } from "react";
import { Bot, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import type { AskResult } from "@/lib/performance/ask";

export interface PerformanceAssistantProps { className?: string; subject?: string }

const COPY = {
  ru: {
    title: "ИИ-ассистент по успеваемости",
    lead: "Отвечает только по вашим данным и показывает факты, на которых основан ответ.",
    placeholder: "Спросите о классе, теме или учениках…",
    examples: (cls?: string, subj?: string) => [
      `Какие темы вызвали наибольшие трудности у ${cls || "7А"}${subj ? ` (${subj})` : " по математике"}?`,
      "Кому нужна помощь в первую очередь?",
      "Что предложить для повышения результатов?",
    ],
    based: "На основе данных",
    error: "Не удалось получить ответ.",
  },
  kk: {
    title: "Үлгерім бойынша ИИ-көмекші",
    lead: "Тек сіздің деректеріңіз бойынша жауап береді және жауап негізделген фактілерді көрсетеді.",
    placeholder: "Сынып, тақырып немесе оқушылар туралы сұраңыз…",
    examples: (cls?: string, subj?: string) => [
      `${cls || "7А"} сыныбында ${subj || "математика"} бойынша қай тақырыптар қиын болды?`,
      "Кімге бірінші кезекте көмек қажет?",
      "Нәтижені арттыру үшін не ұсынуға болады?",
    ],
    based: "Деректерге негізделген",
    error: "Жауап алу мүмкін болмады.",
  },
};

interface Turn { question: string; result?: AskResult; error?: string }

export function PerformanceAssistant({ className, subject }: PerformanceAssistantProps) {
  const { locale } = useUiLocale();
  const c = COPY[locale];
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);

  async function ask(q: string) {
    const text = q.trim();
    if (!text || busy) return;
    setBusy(true);
    setQuestion("");
    setTurns((prev) => [...prev, { question: text }]);
    let turn: Turn;
    try {
      const res = await fetch("/api/performance/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text, className, subject, locale }),
      });
      const data = await res.json().catch(() => null);
      turn = res.ok && data ? { question: text, result: data as AskResult } : { question: text, error: data?.error || c.error };
    } catch {
      turn = { question: text, error: c.error };
    }
    setTurns((prev) => [...prev.slice(0, -1), turn]);
    setBusy(false);
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void ask(question);
  };

  return (
    <section className="space-y-3 rounded-xl border border-border p-4">
      <div className="flex items-center gap-2">
        <Bot className="h-5 w-5 text-primary" />
        <h3 className="font-semibold">{c.title}</h3>
      </div>
      <p className="text-sm text-muted-foreground">{c.lead}</p>

      <div className="flex flex-wrap gap-2">
        {c.examples(className, subject).map((ex) => (
          <button key={ex} type="button" disabled={busy} onClick={() => void ask(ex)}
            className="rounded-full border border-border px-3 py-1 text-left text-xs hover:border-primary hover:text-primary disabled:opacity-50">
            {ex}
          </button>
        ))}
      </div>

      <div className="space-y-3" aria-live="polite">
        {turns.map((t, i) => (
          <div key={i} className="space-y-2">
            <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-primary-soft px-3 py-2 text-sm">{t.question}</p>
            {!t.result && !t.error ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : null}
            {t.error ? <p className="text-sm text-danger">{t.error}</p> : null}
            {t.result ? (
              <div className="max-w-[95%] rounded-lg border border-border px-3 py-2 text-sm">
                <p className="whitespace-pre-line">{t.result.answer}</p>
                {t.result.basedOn.length ? (
                  <div className="mt-2">
                    <p className="text-xs text-muted-foreground">{c.based}:</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {t.result.basedOn.map((f) => (
                        <span key={f.id} className="rounded-md bg-muted px-2 py-0.5 text-xs" title={f.id}>{f.text}</span>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ))}
      </div>

      <form onSubmit={submit} className="flex gap-2">
        <Input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={c.placeholder} maxLength={500} aria-label={c.placeholder} />
        <Button type="submit" size="icon" disabled={busy || !question.trim()} aria-label="Send">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </Button>
      </form>
    </section>
  );
}
