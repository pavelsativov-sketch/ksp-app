"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, CheckCircle2, Clock, ExternalLink, Loader2, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import type { Textbook } from "./types";
import { textbooksCopy, type TextbooksCopy } from "./copy";

const POLL_MS = 3000;

type ListData = { textbooks?: Textbook[]; currentUserId?: string | null };

async function fetchTextbooks(): Promise<ListData | null> {
  try {
    const res = await fetch("/api/textbooks");
    return res.ok ? ((await res.json()) as ListData) : null;
  } catch {
    return null;
  }
}

/**
 * Подключённые и загруженные учебники: статус индексации, смысловой поиск пакетами,
 * удаление своих. `version` меняется, когда родитель знает о новом учебнике.
 */
export function TextbookList({ version }: { version: number }) {
  const { locale } = useUiLocale();
  const c = textbooksCopy(locale);
  const [items, setItems] = useState<Textbook[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [embeddingId, setEmbeddingId] = useState<string | null>(null);
  const activeEmbedding = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => () => { activeEmbedding.current = null; }, []);

  function apply(data: ListData | null) {
    if (data) {
      setItems(data.textbooks ?? []);
      setCurrentUserId(data.currentUserId ?? null);
    }
    setFailed(data === null);
    setLoading(false);
  }

  async function refresh() {
    apply(await fetchTextbooks());
  }

  // Первый показ и новый учебник у родителя (version).
  useEffect(() => {
    let cancelled = false;
    void fetchTextbooks().then((data) => { if (!cancelled) apply(data); });
    return () => { cancelled = true; };
  }, [version]);

  // Опрос статуса, пока есть учебники в очереди индексации или эмбеддингов: каждый ответ — новый items и новый шаг.
  const pending = items.some((t) => t.status === "pending" || t.status === "indexing" || t.embedding?.status === "processing");
  useEffect(() => {
    if (!pending) return;
    const id = setTimeout(() => void fetchTextbooks().then(apply), POLL_MS);
    return () => clearTimeout(id);
  }, [items, pending]);

  async function resumeEmbeddings(id: string) {
    if (activeEmbedding.current) return;
    activeEmbedding.current = id;
    setEmbeddingId(id);
    setError(null);
    try {
      while (activeEmbedding.current === id) {
        const res = await fetch(`/api/textbooks/${id}/embeddings`, { method: "POST" });
        const data = (await res.json().catch(() => ({}))) as { embedding?: Textbook["embedding"]; error?: string };
        if (data.embedding) setItems((prev) => prev.map((t) => (t.id === id ? { ...t, embedding: data.embedding } : t)));
        if (!res.ok) throw new Error(data.embedding?.error ?? data.error ?? c.batchError);
        if (!data.embedding || data.embedding.status !== "pending") break;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : c.indexError);
    } finally {
      activeEmbedding.current = null;
      setEmbeddingId(null);
    }
  }

  async function remove(id: string) {
    if (!window.confirm(c.confirmRemove)) return;
    const res = await fetch(`/api/textbooks/${id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) await refresh();
    else setError(c.removeError);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{c.listTitle}</CardTitle>
        <CardDescription>{c.listLead}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {(error || failed) && <p role="alert" className="rounded-xl border border-border bg-danger-soft p-3 text-sm text-danger">{error ?? c.listError}</p>}
        {loading ? (
          <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> {c.loading}</div>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{c.listEmpty}</p>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((t) => {
              // owner_id приходит только для своих и системных учебников, у чужих — null.
              const isMine = t.owner_id !== null && t.owner_id === currentUserId;
              return (
                <TextbookRow
                  key={t.id}
                  t={t}
                  c={c}
                  isMine={isMine}
                  canAdvance={isMine || t.owner_id === "system:armanpv"}
                  embeddingId={embeddingId}
                  onResume={() => void resumeEmbeddings(t.id)}
                  onPause={() => { activeEmbedding.current = null; }}
                  onRemove={() => void remove(t.id)}
                />
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function TextbookRow({ t, c, isMine, canAdvance, embeddingId, onResume, onPause, onRemove }: {
  t: Textbook; c: TextbooksCopy; isMine: boolean; canAdvance: boolean; embeddingId: string | null;
  onResume: () => void; onPause: () => void; onRemove: () => void;
}) {
  const emb = t.embedding;
  const embLabel = emb?.status === "ready" ? c.embReady : emb?.status === "error" ? c.embError : emb?.status === "processing" ? c.embProcessing : c.embPending;
  return (
    <li className="flex items-center gap-3 py-3">
      <BookOpen aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate font-medium">{t.title}</span>
          {t.armanpv_id && <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800">Арман-ПВ</span>}
          {t.source_url && (
            <a href={t.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-violet-700 hover:underline"><ExternalLink aria-hidden="true" className="h-3 w-3" />PDF</a>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          {t.grade && <span>{c.gradeN(t.grade)}</span>}
          {t.page_count && <span>{c.pages(t.page_count)}</span>}
          {t.chunk_count > 0 && <span>{c.chunks(t.chunk_count)}</span>}
          <StatusBadge status={t.status} error={t.status_error} c={c} />
        </div>
        {t.status === "ready" && emb && (
          <div className="mt-2 space-y-2 text-xs" aria-live="polite">
            <p>{c.semantic}: {embLabel}{c.embProgress(emb.completed, emb.total)}</p>
            {emb.status !== "ready" && <p className="text-warning">{c.embFallback} {emb.error}</p>}
            {canAdvance && emb.status !== "ready" && (embeddingId === t.id ? (
              <Button type="button" size="sm" variant="outline" onClick={onPause}>{c.pause}</Button>
            ) : (
              <Button type="button" size="sm" variant="outline" disabled={embeddingId !== null || emb.status === "processing"} onClick={onResume}>
                {emb.status === "error" ? c.retryIndex : c.resumeIndex}
              </Button>
            ))}
          </div>
        )}
      </div>
      {isMine && (
        <Button variant="ghost" size="sm" onClick={onRemove} title={c.remove} aria-label={`${c.remove}: ${t.title}`} disabled={embeddingId === t.id || emb?.status === "processing"}>
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </li>
  );
}

function StatusBadge({ status, error, c }: { status: Textbook["status"]; error?: string | null; c: TextbooksCopy }) {
  if (status === "ready") return <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 aria-hidden="true" className="h-3 w-3" /> {c.statusReady}</span>;
  if (status === "error") {
    return (
      <span className="inline-flex items-center gap-1 text-danger" title={error ?? ""}>
        <TriangleAlert aria-hidden="true" className="h-3 w-3" /> {c.statusError}{error ? `: ${error.slice(0, 80)}` : ""}
      </span>
    );
  }
  return <span className="inline-flex items-center gap-1 text-warning"><Clock aria-hidden="true" className="h-3 w-3" /> {status === "indexing" ? c.statusIndexing : c.statusPending}</span>;
}
