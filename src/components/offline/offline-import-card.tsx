"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  FileJson,
  Loader2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUiLocale } from "@/components/i18n/use-ui-locale";

interface PreviewGap {
  topic: string;
  objectiveCode: string | null;
  earned: number;
  max: number;
  pct: number;
  level: "gap" | "attention" | "ok";
}

interface PreviewRow {
  studentName: string;
  className: string;
  subject: string;
  workTitle: string;
  date: string;
  score: number;
  maxScore: number;
  scorePct: number;
  grade10: number;
  gaps: PreviewGap[];
}

interface OfflineImportResponse {
  totalStudents: number;
  totalPerformanceRecords: number;
  classes: string[];
  subjects: string[];
  detectedGapsCount: number;
  errors: Array<{ file: string; message: string }>;
  preview?: PreviewRow[];
  studentsProcessed?: number;
  performanceSaved?: number;
  performanceUpdated?: number;
  journalStudentsAdded?: number;
  journalGradesWritten?: number;
  assignmentAttemptsSaved?: number;
  error?: string;
}

export interface OfflineImportCardProps {
  assignmentId?: string;
  defaultClassName?: string;
  defaultSubject?: string;
  onImported?: () => void;
  compact?: boolean;
}

/**
 * Загрузка файлов результатов офлайн-работ (.json) или скопированного кода результата:
 * автоматически заполняет оценки (1–10 ФО) в журнале, выявленные пробелы в аналитике
 * и таблицу результатов выдачи.
 */
export function OfflineImportCard({
  assignmentId,
  defaultClassName = "",
  defaultSubject = "",
  onImported,
  compact = false,
}: OfflineImportCardProps) {
  const { locale } = useUiLocale();
  const isKk = locale === "kk";
  const router = useRouter();

  const [files, setFiles] = useState<File[]>([]);
  const [pastedJson, setPastedJson] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [className, setClassName] = useState(defaultClassName);
  const [subject, setSubject] = useState(defaultSubject);
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  const [summary, setSummary] = useState<OfflineImportResponse | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const hasInput = files.length > 0 || pastedJson.trim().length > 0;

  function onPickFiles(list: FileList | null) {
    if (!list) return;
    setFiles(Array.from(list));
    setSummary(null);
    setStatus(null);
  }

  async function submit(dryRun: boolean) {
    if (!hasInput) return;
    setBusy(dryRun ? "check" : "save");
    setStatus(null);
    const form = new FormData();
    for (const f of files) form.append("files", f);
    if (pastedJson.trim()) form.set("pastedJson", pastedJson.trim());
    if (className.trim()) form.set("className", className.trim());
    if (subject.trim()) form.set("subject", subject.trim());
    if (assignmentId) form.set("assignmentId", assignmentId);
    form.set("dryRun", String(dryRun));

    try {
      const res = await fetch("/api/offline/import", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as OfflineImportResponse;
      if (Array.isArray(data.errors)) setSummary(data);
      if (!res.ok) {
        setStatus({
          ok: false,
          text: data.error || (isKk ? "Файлды оқу мүмкін болмады" : "Не удалось обработать файлы"),
        });
        return;
      }
      if (!dryRun) {
        setStatus({
          ok: true,
          text: isKk
            ? `Жүктелді: ${data.studentsProcessed ?? data.totalStudents} оқушы · Журналға баға: ${data.journalGradesWritten ?? 0} · Аналитика/олқылық жазбасы: ${(data.performanceSaved ?? 0) + (data.performanceUpdated ?? 0)}.`
            : `Загружено учеников: ${data.studentsProcessed ?? data.totalStudents} · Оценок в журнал: ${data.journalGradesWritten ?? 0} · Записей в аналитику и пробелы: ${(data.performanceSaved ?? 0) + (data.performanceUpdated ?? 0)}.`,
        });
        setFiles([]);
        setPastedJson("");
        setSummary(null);
        onImported?.();
        router.refresh();
      }
    } catch {
      setStatus({ ok: false, text: isKk ? "Желі қолжетімсіз" : "Сеть недоступна" });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader className={compact ? "pb-3" : undefined}>
        <CardTitle className="flex items-center gap-2 text-base">
          <FileJson className="size-4 text-primary" />
          {isKk
            ? "Офлайн HTML нәтижелерін жүктеу (.json)"
            : "Загрузка результатов офлайн-работ (.json)"}
        </CardTitle>
        <CardDescription>
          {isKk
            ? "Оқушылар офлайн HTML файлынан сақтаған бір немесе бірнеше .json файлдарын жүктеңіз — журналдағы бағалар (1–10) мен білім олқылықтары автоматты түрде толтырылады."
            : "Выберите один или сразу несколько файлов .json от учеников (или сводный файл с классного ПК) — оценки (1–10 ФО) и пробелы по темам/целям ГОСО заполнятся автоматически."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            onPickFiles(e.dataTransfer.files);
          }}
          className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border-strong bg-primary-soft/40 px-4 py-6 text-center text-sm transition-colors hover:border-primary"
        >
          <Upload className="size-6 text-primary" />
          <span className="font-semibold text-foreground">
            {files.length === 0
              ? isKk
                ? "Бір немесе бірнеше .json файлды сүйреңіз не таңдаңыз"
                : "Перетащите файлы .json сюда или нажмите для выбора"
              : isKk
                ? `Таңдалған файлдар: ${files.length} (${files.map((f) => f.name).slice(0, 3).join(", ")}${files.length > 3 ? "…" : ""})`
                : `Выбрано файлов: ${files.length} (${files.map((f) => f.name).slice(0, 3).join(", ")}${files.length > 3 ? "…" : ""})`}
          </span>
          <span className="text-xs text-muted-foreground">
            .json · {isKk ? "60 файлға дейін бірден жүктеуге болады" : "можно выбрать сразу весь класс (до 60 файлов)"}
          </span>
          <input
            type="file"
            accept=".json,application/json,.txt"
            multiple
            className="sr-only"
            onChange={(e) => onPickFiles(e.target.files)}
          />
        </label>

        <div>
          <button
            type="button"
            onClick={() => setShowPaste((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
          >
            <ClipboardPaste className="size-3.5" />
            {showPaste
              ? isKk ? "Код өрісін жасыру" : "Скрыть поле вставки кода"
              : isKk ? "Немесе WhatsApp/Telegram-нан кодты қою" : "Или вставить код результата из WhatsApp / Telegram"}
          </button>
          {showPaste && (
            <textarea
              rows={3}
              value={pastedJson}
              onChange={(e) => {
                setPastedJson(e.target.value);
                setSummary(null);
              }}
              placeholder='{"format":"mekty-offline-result","schemaVersion":1,...}'
              className="mt-2 w-full rounded-xl border border-border bg-background p-2.5 font-mono text-xs text-foreground"
            />
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="offline-class-override" className="text-xs">
              {isKk ? "Сынып (міндетті емес — файлдан алынады)" : "Класс (если нужно уточнить)"}
            </Label>
            <Input
              id="offline-class-override"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              placeholder="8А"
              maxLength={40}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="offline-subject-override" className="text-xs">
              {isKk ? "Пән (міндетті емес — файлдан алынады)" : "Предмет (если нужно уточнить)"}
            </Label>
            <Input
              id="offline-subject-override"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={isKk ? "Алгебра" : "Алгебра"}
              maxLength={120}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={!hasInput || busy !== null}
            onClick={() => void submit(true)}
          >
            {busy === "check" ? <Loader2 className="animate-spin" /> : <FileJson />}
            {isKk ? "Тексеру және қарау" : "Проверить и показать"}
          </Button>
          <Button
            type="button"
            disabled={!hasInput || busy !== null}
            onClick={() => void submit(false)}
          >
            {busy === "save" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
            {summary?.totalStudents
              ? isKk
                ? `${summary.totalStudents} оқушыны жүктеу`
                : `Загрузить оценки и пробелы (${summary.totalStudents})`
              : isKk
                ? "Бағалар мен олқылықтарды жүктеу"
                : "Загрузить оценки и пробелы"}
          </Button>
        </div>

        {status && (
          <div
            role="status"
            className={`rounded-xl border px-3.5 py-2.5 text-sm ${
              status.ok
                ? "border-success/40 bg-success-soft text-success"
                : "border-danger/40 bg-danger-soft text-danger"
            }`}
          >
            <p className="font-medium">{status.text}</p>
            {status.ok && (
              <div className="mt-2 flex flex-wrap gap-3 text-xs font-semibold">
                <Link href="/analytics" className="underline">
                  {isKk ? "Үлгерім мен олқылықтарды ашу →" : "Открыть аналитику пробелов →"}
                </Link>
                <Link href="/gradebook" className="underline">
                  {isKk ? "Электрондық журналды ашу →" : "Открыть журнал оценок →"}
                </Link>
              </div>
            )}
          </div>
        )}

        {summary && (
          <div className="space-y-3">
            <p className="text-sm font-medium text-foreground">
              {isKk
                ? `Табылды: ${summary.totalStudents} оқушы · Анықталған олқылық тақырыптары: ${summary.detectedGapsCount}`
                : `Распознано учеников: ${summary.totalStudents} · Тем с пробелами (<50%): ${summary.detectedGapsCount}`}
            </p>
            {summary.errors.length > 0 && (
              <div className="rounded-xl border border-danger/40 bg-danger-soft p-3 text-xs text-danger">
                <p className="mb-1 flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="size-3.5" />
                  {isKk ? "Қатесі бар файлдар:" : "Ошибки чтения:"}
                </p>
                <ul className="space-y-0.5">
                  {summary.errors.slice(0, 8).map((err, i) => (
                    <li key={i}>
                      <strong>{err.file}:</strong> {err.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {summary.preview && summary.preview.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="bg-primary-soft text-foreground">
                    <tr>
                      <th className="px-3 py-2 font-semibold">{isKk ? "Оқушы (ТАӘ)" : "Ученик (ФИО)"}</th>
                      <th className="px-3 py-2 font-semibold">{isKk ? "Сынып" : "Класс"}</th>
                      <th className="px-3 py-2 font-semibold">{isKk ? "Балл" : "Баллы"}</th>
                      <th className="px-3 py-2 font-semibold">{isKk ? "Баға (ФО)" : "Оценка (1–10)"}</th>
                      <th className="px-3 py-2 font-semibold">{isKk ? "Олқылықтар" : "Выявленные пробелы"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.preview.map((row, i) => {
                      const weak = row.gaps.filter((g) => g.level !== "ok");
                      return (
                        <tr key={`${row.studentName}-${i}`} className="border-t border-border">
                          <td className="px-3 py-2 font-semibold text-foreground">{row.studentName}</td>
                          <td className="px-3 py-2 text-muted-foreground">{row.className}</td>
                          <td className="px-3 py-2 tabular-nums font-medium">
                            {row.score}/{row.maxScore} ({row.scorePct}%)
                          </td>
                          <td className="px-3 py-2 tabular-nums font-bold text-primary">{row.grade10}</td>
                          <td className="px-3 py-2">
                            {weak.length === 0 ? (
                              <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success">
                                {isKk ? "Олқылық жоқ" : "Без пробелов"}
                              </span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {weak.slice(0, 3).map((g, gi) => (
                                  <span
                                    key={gi}
                                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                      g.level === "gap"
                                        ? "bg-danger-soft text-danger"
                                        : "bg-warning-soft text-warning"
                                    }`}
                                  >
                                    {g.topic.slice(0, 36)} ({g.pct}%)
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
