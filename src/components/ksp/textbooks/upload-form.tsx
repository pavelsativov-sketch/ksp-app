"use client";

import { useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import type { SubjectRow } from "@/lib/types/ksp";
import { NONE } from "./types";
import { textbooksCopy } from "./copy";

/** Загрузка своего PDF учебника: после успеха родитель перечитывает список. */
export function TextbookUploadForm({ subjects, onUploaded }: { subjects: SubjectRow[]; onUploaded: () => void }) {
  const { locale } = useUiLocale();
  const c = textbooksCopy(locale);
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [title, setTitle] = useState("");
  const [grade, setGrade] = useState<number | "">("");
  const [subjectId, setSubjectId] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!file) return setError(c.pickPdf);
    if (!title.trim()) return setError(c.needTitle);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", title.trim());
      if (grade !== "") fd.append("grade", String(grade));
      if (subjectId) fd.append("subjectId", subjectId);
      const res = await fetch("/api/textbooks/upload", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setFile(null);
      setFileKey((k) => k + 1);
      setTitle("");
      setGrade("");
      setSubjectId("");
      onUploaded();
    } catch (err) {
      setError(err instanceof Error ? err.message : c.uploadError);
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{c.uploadTitle}</CardTitle>
        <CardDescription>{c.uploadLead}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={upload} className="space-y-3">
          <div>
            <Label htmlFor="textbook-file">{c.file}</Label>
            <Input key={fileKey} id="textbook-file" type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <Label htmlFor="textbook-title">{c.title}</Label>
              <Input id="textbook-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={c.titlePh} maxLength={300} />
            </div>
            <div>
              <Label htmlFor="textbook-grade">{c.grade}</Label>
              <Input id="textbook-grade" type="number" min={1} max={11} value={grade} onChange={(e) => setGrade(e.target.value === "" ? "" : Number(e.target.value))} />
            </div>
            <div>
              <Label>{c.subject}</Label>
              <Select value={subjectId || NONE} onValueChange={(v) => setSubjectId(v === NONE ? "" : v)}>
                <SelectTrigger aria-label={c.subject}><SelectValue placeholder="—" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>—</SelectItem>
                  {subjects.map((s) => <SelectItem key={s.id} value={s.id}>{locale === "kk" && s.name_kz ? s.name_kz : s.name_ru}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          {error && <p role="alert" className="rounded-xl border border-border bg-danger-soft p-3 text-sm text-danger">{error}</p>}
          <Button type="submit" disabled={uploading}>
            {uploading ? <><Loader2 className="animate-spin" />{c.uploading}</> : <><Upload />{c.upload}</>}
          </Button>
          <p className="text-xs text-muted-foreground">{c.uploadHint}</p>
        </form>
      </CardContent>
    </Card>
  );
}
