"use client";

import { useEffect, useMemo, useState } from "react";
import { BookOpen, CheckCircle2, Download, ExternalLink, Loader2, RefreshCw, Search, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import type { SubjectRow } from "@/lib/types/ksp";
import { ALL, LANGUAGE_LABELS, type ArmanPvCatalogEntry, type Textbook } from "./types";
import { textbooksCopy, type TextbooksCopy } from "./copy";

type Kind = "all" | "textbook" | "guide";
type Message = { type: "ok" | "error"; text: string };

/** Каталог с сервера; liveGrade — перечитать страницу класса на armanpv.com. null — сбой. */
async function fetchCatalog(liveGrade?: number): Promise<ArmanPvCatalogEntry[] | null> {
  try {
    const res = await fetch(`/api/textbooks/armanpv${liveGrade ? `?grade=${liveGrade}&live=1` : ""}`);
    if (!res.ok) return null;
    return ((await res.json()) as { items?: ArmanPvCatalogEntry[] }).items ?? [];
  } catch {
    return null;
  }
}

/** Каталог «Арман-ПВ»: фильтры, синхронизация класса с сайтом и подключение учебника к КСП. */
export function ArmanPvCatalog({ subjects, onImported }: { subjects: SubjectRow[]; onImported: () => void }) {
  const { locale } = useUiLocale();
  const c = textbooksCopy(locale);
  const [catalog, setCatalog] = useState<ArmanPvCatalogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [grade, setGrade] = useState<string>("7");
  const [subject, setSubject] = useState<string>(ALL);
  const [lang, setLang] = useState<string>(ALL);
  const [kind, setKind] = useState<Kind>("textbook");
  const [search, setSearch] = useState("");
  const [importingId, setImportingId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  /** Перечитывает каталог; при live-синхронизации заменяет записи только этого класса. */
  async function load(liveGrade?: number): Promise<boolean> {
    const items = await fetchCatalog(liveGrade);
    if (items) setCatalog((prev) => (liveGrade ? [...prev.filter((p) => p.grade !== liveGrade), ...items] : items));
    return items !== null;
  }

  useEffect(() => {
    let cancelled = false;
    void fetchCatalog().then((items) => {
      if (cancelled) return;
      if (items) setCatalog(items);
      else setLoadFailed(true);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  async function importEntry(entry: ArmanPvCatalogEntry) {
    setImportingId(entry.id);
    setMessage(null);
    try {
      const res = await fetch("/api/textbooks/armanpv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ armanpvId: entry.id, subjectId: entry.subjectId || null }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; cached?: boolean; textbook?: Textbook };
      if (!res.ok || !data.textbook) throw new Error(data.error ?? c.httpError(res.status));
      const tb = data.textbook;
      setMessage({
        type: "ok",
        text: data.cached ? c.importCached(entry.title, entry.grade, tb.chunk_count) : c.importDone(entry.title, entry.grade, tb.page_count ?? "?", tb.chunk_count),
      });
      onImported();
      await load();
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : c.importError });
    } finally {
      setImportingId(null);
    }
  }

  async function syncGrade() {
    const g = Number(grade);
    if (!Number.isInteger(g) || g < 1 || g > 11) return;
    setSyncing(true);
    setMessage(null);
    const ok = await load(g);
    setMessage(ok ? { type: "ok", text: c.syncDone(g) } : { type: "error", text: c.syncError });
    setSyncing(false);
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const subjectName = subjects.find((s) => s.id === subject)?.name_ru.toLowerCase();
    return catalog.filter((item) => {
      if (grade !== ALL && item.grade !== Number(grade)) return false;
      if (lang !== ALL && item.language !== lang) return false;
      if (kind === "textbook" && item.isGuide) return false;
      if (kind === "guide" && !item.isGuide) return false;
      if (subject !== ALL && item.subjectId !== subject && (item.subjectNameRu ?? "").toLowerCase() !== subjectName) return false;
      return !q || `${item.title} ${item.description} ${item.subjectNameRu ?? ""}`.toLowerCase().includes(q);
    });
  }, [catalog, grade, lang, kind, subject, search, subjects]);

  const subjectLabel = (s: SubjectRow) => (locale === "kk" && s.name_kz ? s.name_kz : s.name_ru);

  return (
    <Card className="border-emerald-200/80 bg-gradient-to-b from-emerald-50/40 to-surface">
      <CardHeader>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Sparkles aria-hidden="true" className="h-5 w-5 text-emerald-700" />
              {c.catalogTitle}
            </CardTitle>
            <CardDescription className="mt-1">
              {c.catalogLeadA}{" "}
              <a href="https://www.armanpv.com/" target="_blank" rel="noopener noreferrer" className="font-medium text-emerald-800 underline underline-offset-2">armanpv.com</a>
              {c.catalogLeadB}
            </CardDescription>
          </div>
          {grade !== ALL && (
            <Button type="button" variant="outline" size="sm" disabled={syncing} onClick={() => void syncGrade()} title={c.syncTitle}>
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {c.sync(grade)}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <Label>{c.grade}</Label>
            <Select value={grade} onValueChange={setGrade}>
              <SelectTrigger aria-label={c.grade}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{c.allGrades}</SelectItem>
                {Array.from({ length: 11 }, (_, i) => i + 1).map((g) => <SelectItem key={g} value={String(g)}>{c.gradeN(g)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>{c.subject}</Label>
            <Select value={subject} onValueChange={setSubject}>
              <SelectTrigger aria-label={c.subject}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{c.allSubjects}</SelectItem>
                {subjects.map((s) => <SelectItem key={s.id} value={s.id}>{subjectLabel(s)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>{c.language}</Label>
            <Select value={lang} onValueChange={setLang}>
              <SelectTrigger aria-label={c.language}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{c.allLanguages}</SelectItem>
                {Object.entries(LANGUAGE_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>{c.kind}</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as Kind)}>
              <SelectTrigger aria-label={c.kind}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="textbook">{c.kindTextbook}</SelectItem>
                <SelectItem value="guide">{c.kindGuide}</SelectItem>
                <SelectItem value="all">{c.kindAll}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="armanpv-search">{c.search}</Label>
            <div className="relative">
              <Search aria-hidden="true" className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input id="armanpv-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={c.searchPh} className="pl-8" />
            </div>
          </div>
        </div>

        {message && (
          <div role={message.type === "error" ? "alert" : "status"} className={`rounded-xl border p-3 text-sm ${message.type === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-border bg-danger-soft text-danger"}`}>
            {message.text}
          </div>
        )}

        {loading ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{c.catalogLoading}</div>
        ) : loadFailed ? (
          <p role="alert" className="py-4 text-sm text-danger">{c.catalogLoadError}</p>
        ) : filtered.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">{c.catalogEmpty}</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {filtered.map((item) => (
              <CatalogCard key={item.id} item={item} c={c} importing={importingId === item.id} busy={importingId !== null} onImport={() => void importEntry(item)} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function CatalogCard({ item, c, importing, busy, onImport }: { item: ArmanPvCatalogEntry; c: TextbooksCopy; importing: boolean; busy: boolean; onImport: () => void }) {
  const [coverFailed, setCoverFailed] = useState(false);
  return (
    <div className="flex gap-3 rounded-xl border border-border bg-white/90 p-3 shadow-xs">
      {item.coverUrl && !coverFailed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.coverUrl} alt={item.title} className="h-24 w-18 shrink-0 rounded border border-border bg-muted object-cover" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setCoverFailed(true)} />
      ) : (
        <div className="flex h-24 w-18 shrink-0 items-center justify-center rounded border border-border bg-muted text-muted-foreground"><BookOpen aria-hidden="true" className="h-6 w-6" /></div>
      )}
      <div className="flex min-w-0 flex-1 flex-col justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-semibold text-foreground">{item.title}</span>
            <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground">{c.gradeShort(item.grade)}</span>
            <span className="rounded bg-emerald-100/80 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800">{LANGUAGE_LABELS[item.language]}</span>
            {item.isGuide && <span className="rounded bg-warning-soft px-1.5 py-0.5 text-[11px] text-warning">{c.guide}</span>}
          </div>
          {item.description && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.description}</p>}
        </div>
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <a href={item.pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-violet-700 hover:underline"><ExternalLink aria-hidden="true" className="h-3 w-3" />PDF</a>
            {item.epubUrl && <a href={item.epubUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-muted-foreground hover:underline">EPUB</a>}
          </div>
          {item.status === "ready" ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800"><CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />{c.connected(item.chunkCount)}</span>
          ) : (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onImport}>
              {importing ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />{c.importing}</> : <><Download className="h-3.5 w-3.5" />{c.connect}</>}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
