"use client";

import { useMemo, useState, useTransition } from "react";
import { ChevronDown, ChevronUp, MessageCircle, Reply, Send, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TimeAgo } from "@/components/ksp/time-ago";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import type { PublicComment, PublicReview } from "@/lib/comments";

/**
 * «Отзывы»: комментарии и оценки звёздами в одном блоке. Данные хранятся как раньше
 * (comments и plan_reviews): со звёздами уходит отзыв, без звёзд — комментарий.
 */
interface Props {
  planId: string;
  initialComments: PublicComment[];
  initialReviews: PublicReview[];
  /** Ставить звёзды можно только чужому плану; писать — всем вошедшим. */
  canReview: boolean;
}

type Entry =
  | { type: "comment"; id: string; name: string; text: string; at: string; comment: PublicComment }
  | { type: "review"; id: string; name: string; text: string; at: string; rating: number };

const COPY = {
  ru: {
    title: "Отзывы", user: "Пользователь", placeholder: "Что получилось на уроке, что стоит поправить…", rate: "Оценка (необязательно)",
    send: "Отправить", sending: "Отправка…", reply: "Ответить", replyPh: "Напишите ответ…", cancel: "Отмена", remove: "Удалить",
    empty: "Пока нет отзывов. Расскажите, как прошёл урок по этому плану.", error: "Ошибка", ratings: (n: number) => `${n} оценок`,
    star: (n: number) => `${n} из 5`, clear: "Без оценки", confirmDelete: "Удалить комментарий?",
  },
  kk: {
    title: "Пікірлер", user: "Пайдаланушы", placeholder: "Сабақта не шықты, нені түзеткен жөн…", rate: "Баға (міндетті емес)",
    send: "Жіберу", sending: "Жіберілуде…", reply: "Жауап беру", replyPh: "Жауап жазыңыз…", cancel: "Болдырмау", remove: "Жою",
    empty: "Әзірге пікір жоқ. Осы жоспар бойынша сабақ қалай өткенін айтыңыз.", error: "Қате", ratings: (n: number) => `${n} баға`,
    star: (n: number) => `5-тен ${n}`, clear: "Бағасыз", confirmDelete: "Пікір жойылсын ба?",
  },
};

const AVATAR_COLORS = ["bg-violet-500", "bg-green-500", "bg-warning", "bg-pink-500", "bg-rose-500", "bg-primary"];

function Avatar({ name, small = false }: { name: string; small?: boolean }) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${small ? "size-7 text-xs" : "size-9 text-sm"} ${AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]}`}>
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

function Stars({ value, label }: { value: number; label: string }) {
  return (
    <span role="img" aria-label={label} className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden="true" className={`size-4 ${value >= n ? "fill-yellow-400 text-warning" : "text-muted-foreground"}`} />)}
    </span>
  );
}

function StarPicker({ value, onChange, legend, clear, star }: { value: number; onChange: (v: number) => void; legend: string; clear: string; star: (n: number) => string }) {
  return (
    <fieldset className="flex flex-wrap items-center gap-2">
      <legend className="sr-only">{legend}</legend>
      <span aria-hidden="true" className="text-xs font-semibold text-muted-foreground">{legend}</span>
      <span className="inline-flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-pressed={value === n} aria-label={star(n)} onClick={() => onChange(value === n ? 0 : n)} className="rounded p-0.5 focus-visible:outline-2 focus-visible:outline-primary">
            <Star aria-hidden="true" className={`size-5 ${value >= n ? "fill-yellow-400 text-warning" : "text-muted-foreground"}`} />
          </button>
        ))}
      </span>
      {value > 0 && <button type="button" onClick={() => onChange(0)} className="text-xs text-muted-foreground underline-offset-4 hover:underline">{clear}</button>}
    </fieldset>
  );
}

async function postJson<T>(url: string, body: unknown, fallback: string): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? fallback);
  return data;
}

export function PlanFeedback({ planId, initialComments, initialReviews, canReview }: Props) {
  const { locale } = useUiLocale();
  const c = COPY[locale === "kk" ? "kk" : "ru"];
  const [comments, setComments] = useState(initialComments);
  const [reviews, setReviews] = useState(initialReviews);
  const [text, setText] = useState("");
  const [rating, setRating] = useState(0);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const entries = useMemo<Entry[]>(() => [
    ...comments.filter((x) => !x.parent_id).map((x): Entry => ({ type: "comment", id: x.id, name: x.author?.name || c.user, text: x.text, at: x.created_at, comment: x })),
    ...reviews.map((r): Entry => ({ type: "review", id: r.id, name: r.reviewer?.name || c.user, text: r.feedback, at: r.created_at, rating: r.rating })),
  ].sort((a, b) => b.at.localeCompare(a.at)), [comments, reviews, c.user]);
  const total = entries.length;
  const average = reviews.length ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length) * 10) / 10 : 0;

  function run(task: () => Promise<void>) {
    setError(null);
    startTransition(async () => {
      try {
        await task();
      } catch (e) {
        setError(e instanceof Error ? e.message : c.error);
      }
    });
  }

  function submit() {
    const body = text.trim();
    if (!body) return;
    run(async () => {
      if (rating > 0) {
        const data = await postJson<{ review?: PublicReview }>("/api/reviews", { planId, rating, feedback: body }, c.error);
        if (data.review) setReviews((prev) => [data.review!, ...prev]);
      } else {
        const data = await postJson<{ comment?: PublicComment }>("/api/comments", { planId, text: body }, c.error);
        if (data.comment) setComments((prev) => [...prev, data.comment!]);
      }
      setText("");
      setRating(0);
    });
  }

  function submitReply(parentId: string) {
    const body = replyText.trim();
    if (!body) return;
    run(async () => {
      const data = await postJson<{ comment?: PublicComment }>("/api/comments", { planId, text: body, parentId }, c.error);
      if (data.comment) setComments((prev) => [...prev, data.comment!]);
      setReplyText("");
      setReplyTo(null);
    });
  }

  function remove(commentId: string) {
    if (!window.confirm(c.confirmDelete)) return;
    run(async () => {
      const res = await fetch(`/api/comments?commentId=${encodeURIComponent(commentId)}`, { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? c.error);
      setComments((prev) => prev.filter((x) => x.id !== commentId && x.parent_id !== commentId));
    });
  }

  return (
    <section className="no-print space-y-4" aria-labelledby="plan-feedback-title">
      <button type="button" onClick={() => setCollapsed((v) => !v)} aria-expanded={!collapsed} className="flex w-full items-center justify-between rounded-lg border border-border bg-surface px-4 py-3 text-left">
        <span className="flex flex-wrap items-center gap-2 font-bold">
          <MessageCircle aria-hidden="true" className="size-5" />
          <span id="plan-feedback-title">{c.title}</span>
          <span className="text-sm font-normal text-muted-foreground">({total})</span>
          {reviews.length > 0 && (
            <span className="flex items-center gap-1 text-sm font-normal text-muted-foreground">
              <Star aria-hidden="true" className="size-4 fill-yellow-400 text-warning" /> {average.toFixed(1)} · {c.ratings(reviews.length)}
            </span>
          )}
        </span>
        {collapsed ? <ChevronDown aria-hidden="true" className="size-4" /> : <ChevronUp aria-hidden="true" className="size-4" />}
      </button>

      {!collapsed && (
        <div className="space-y-4">
          <div className="space-y-2 rounded-lg border border-border bg-surface p-3">
            <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={c.placeholder} aria-label={c.title} maxLength={2000} rows={3} className="w-full rounded-md border border-border bg-background p-3 text-sm" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              {canReview ? <StarPicker value={rating} onChange={setRating} legend={c.rate} clear={c.clear} star={c.star} /> : <span />}
              <Button size="sm" onClick={submit} disabled={pending || !text.trim()}>
                <Send className="size-4" /> {pending ? c.sending : c.send}
              </Button>
            </div>
            {error && <p role="alert" className="text-xs text-danger">{error}</p>}
          </div>

          {total === 0 ? (
            <p className="text-sm text-muted-foreground">{c.empty}</p>
          ) : (
            <ul className="space-y-3">
              {entries.map((entry) => (
                <li key={`${entry.type}:${entry.id}`} className="space-y-2">
                  <article className="flex items-start gap-3 rounded-lg border border-border bg-surface p-3">
                    <Avatar name={entry.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold">{entry.name}</span>
                        {entry.type === "review" && <Stars value={entry.rating} label={c.star(entry.rating)} />}
                        <span className="text-xs text-muted-foreground"><TimeAgo iso={entry.at} locale={locale} /></span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-sm">{entry.text}</p>
                      {entry.type === "comment" && (
                        <div className="mt-2 flex items-center gap-3">
                          <button type="button" onClick={() => setReplyTo(entry.id)} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"><Reply aria-hidden="true" className="size-3" /> {c.reply}</button>
                          {/* Права на удаление проверяет сервер: клиент не знает, чей комментарий. */}
                          <button type="button" onClick={() => remove(entry.id)} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-danger"><Trash2 aria-hidden="true" className="size-3" /> {c.remove}</button>
                        </div>
                      )}
                    </div>
                  </article>
                  {entry.type === "comment" && comments.filter((x) => x.parent_id === entry.id).map((reply) => (
                    <article key={reply.id} className="ml-10 flex items-start gap-3 rounded-lg border border-border bg-surface p-3">
                      <Avatar name={reply.author?.name || c.user} small />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold">{reply.author?.name || c.user}</span>
                          <span className="text-xs text-muted-foreground"><TimeAgo iso={reply.created_at} locale={locale} /></span>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap text-sm">{reply.text}</p>
                        <button type="button" onClick={() => remove(reply.id)} className="mt-2 flex items-center gap-1 text-xs text-muted-foreground hover:text-danger"><Trash2 aria-hidden="true" className="size-3" /> {c.remove}</button>
                      </div>
                    </article>
                  ))}
                  {replyTo === entry.id && (
                    <div className="ml-10 space-y-2">
                      <textarea value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder={c.replyPh} aria-label={c.reply} maxLength={2000} rows={2} className="w-full rounded-md border border-border bg-background p-2 text-sm" />
                      <div className="flex items-center gap-2">
                        <Button size="sm" onClick={() => submitReply(entry.id)} disabled={pending || !replyText.trim()}><Reply className="size-4" /> {c.reply}</Button>
                        <Button size="sm" variant="ghost" onClick={() => { setReplyTo(null); setReplyText(""); }}>{c.cancel}</Button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
