"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  X,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setActiveAgentTask } from "@/components/agents/agent-dock";
import { copyText } from "@/lib/clipboard";
import {
  buildBilimClassSyncPlan,
  formatGenderShort,
  formatSubgroupLabel,
} from "@/lib/bilimclass-sync";
import type { JournalEntryView, JournalStudentView } from "@/lib/journal";

interface BilimclassSyncModalProps {
  open: boolean;
  onClose: () => void;
  className: string;
  subgroup?: string | null;
  subgroupLabel?: string | null;
  subject: string;
  availableDates: string[];
  initialDate: string;
  students: JournalStudentView[];
  entries: JournalEntryView[];
  schoolId?: string | null;
  locale?: "ru" | "kk";
  onMarkedSynced?: () => Promise<void> | void;
}

const BILIM_JOURNAL_URL = "https://www.bilimclass.kz/2026/control/journal/groups";

export function BilimclassSyncModal({
  open,
  onClose,
  className,
  subgroup,
  subgroupLabel,
  subject,
  availableDates,
  initialDate,
  students,
  entries,
  schoolId,
  locale = "ru",
  onMarkedSynced,
}: BilimclassSyncModalProps) {
  const router = useRouter();
  const isKk = locale === "kk";
  const lang: "ru" | "kz" = isKk ? "kz" : "ru";

  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [markConducted, setMarkConducted] = useState(true);
  const [lessonTopic, setLessonTopic] = useState("");
  const [homework, setHomework] = useState("");
  const [batchIndex, setBatchIndex] = useState(0);
  const [launching, setLaunching] = useState(false);
  const [markingSynced, setMarkingSynced] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const effectiveDate = selectedDate || initialDate || availableDates[availableDates.length - 1] || "";

  const dayEntries = useMemo(
    () => entries.filter((e) => e.date === effectiveDate && (!subject || e.subject === subject)),
    [entries, effectiveDate, subject],
  );

  const plan = useMemo(
    () =>
      buildBilimClassSyncPlan({
        className: className || (students[0]?.className ?? "Класс"),
        subgroup,
        subgroupLabel,
        subject: subject || "Общий предмет",
        date: effectiveDate,
        students,
        entries: dayEntries,
        markLessonConducted: markConducted,
        lessonTopic,
        homework,
        lang,
      }),
    [className, subgroup, subgroupLabel, subject, effectiveDate, students, dayEntries, markConducted, lessonTopic, homework, lang],
  );

  const activeBatch = plan.batches[Math.min(batchIndex, Math.max(0, plan.batches.length - 1))] ?? plan.batches[0];

  async function markSyncedOnServer(studentIds?: string[]) {
    if (!effectiveDate) return;
    await fetch("/api/journal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "mark-bilimclass-synced",
        className: className || undefined,
        subject: subject || "Общий предмет",
        date: effectiveDate,
        studentIds,
      }),
    }).catch(() => {});
    await onMarkedSynced?.();
  }

  async function handleLaunchAgent() {
    if (!activeBatch || launching) return;
    setLaunching(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch("/api/agents/task", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: activeBatch.prompt,
          schoolId: schoolId ?? null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { taskId?: string; error?: string };
      if (!res.ok || !data.taskId) {
        throw new Error(
          data.error ||
            (isKk
              ? "BilimClass көмекшісін іске қосу мүмкін болмады"
              : "Не удалось запустить помощника BilimClass"),
        );
      }

      // Помечаем записи выбранного пакета (или дня, если пакет один) как отправленные на дублирование.
      const ids =
        plan.batches.length === 1
          ? students.map((s) => s.id)
          : activeBatch.rows.map((r) => r.studentId);
      await markSyncedOnServer(ids);

      const title = `BilimClass: ${plan.className}${plan.subgroupLabel ? ` (${plan.subgroupLabel})` : ""} · ${plan.dateDdMm}`;
      setActiveAgentTask(data.taskId, title, activeBatch.prompt);
      onClose();
      router.push("/school?os=browser");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка запуска");
      setLaunching(false);
    }
  }

  async function handleCopy() {
    setError(null);
    try {
      await copyText(plan.clipboardText);
      setCopied(true);
      setInfo(
        isKk
          ? "Кесте буферге көшірілді — BilimClass журналына көшіріп қоя аласыз."
          : "Сводка с кодами BilimClass (П / Н / Б и 1–10) скопирована в буфер обмена.",
      );
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError(isKk ? "Көшіру мүмкін болмады" : "Не удалось скопировать в буфер обмена");
    }
  }

  async function handleMarkSyncedManually() {
    if (markingSynced) return;
    setMarkingSynced(true);
    setError(null);
    try {
      await markSyncedOnServer(students.map((s) => s.id));
      setInfo(
        isKk
          ? `${plan.dateDdMmYyyy} күнінің белгілері BilimClass-қа көшірілді деп белгіленді.`
          : `Отметки за ${plan.dateDdMmYyyy} помечены как продублированные в BilimClass.`,
      );
    } finally {
      setMarkingSynced(false);
    }
  }

  const exportQuery = new URLSearchParams();
  exportQuery.set("format", "bilimclass-csv");
  if (className) exportQuery.set("className", className);
  if (subgroup) exportQuery.set("subgroup", subgroup);
  if (subject) exportQuery.set("subject", subject);
  if (effectiveDate) exportQuery.set("date", effectiveDate);
  if (isKk) exportQuery.set("lang", "kz");

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="rounded-2xl border border-border bg-surface p-0 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Globe className="size-5 text-primary" />
              {isKk ? "BilimClass журналына көшіру" : "Дублирование в журнал BilimClass"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {plan.className}
              {plan.subgroupLabel ? ` · ${plan.subgroupLabel}` : ""} · {plan.subject} ·{" "}
              {isKk
                ? "Коды: 1–10 балл, П (себепті), Н (себепсіз), Б (ауырған)"
                : "Коды BilimClass: 1–10 (ФО), П (уваж.), Н (неуваж.), Б (болел), пусто — присутствовал"}
            </DialogDescription>
          </DialogHeader>
          <button
            type="button"
            onClick={onClose}
            aria-label={isKk ? "Жабу" : "Закрыть"}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-sm">
          {/* Выбор даты и опции проведения урока */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-muted-foreground">
                {isKk ? "Сабақ күні" : "Дата урока"}
              </label>
              <div className="mt-1 flex items-center gap-2">
                {availableDates.length > 0 && (
                  <select
                    value={availableDates.includes(effectiveDate) ? effectiveDate : ""}
                    onChange={(e) => {
                      if (e.target.value) {
                        setSelectedDate(e.target.value);
                        setBatchIndex(0);
                      }
                    }}
                    className="h-9 flex-1 rounded-lg border border-border bg-background px-2.5 text-sm"
                  >
                    {!availableDates.includes(effectiveDate) && (
                      <option value="">{effectiveDate || "—"}</option>
                    )}
                    {availableDates.map((d) => (
                      <option key={d} value={d}>
                        {d.slice(8, 10)}.{d.slice(5, 7)}.{d.slice(0, 4)}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => {
                    setSelectedDate(e.target.value);
                    setBatchIndex(0);
                  }}
                  className="h-9 rounded-lg border border-border bg-background px-2.5 text-sm"
                />
              </div>
            </div>

            <div className="flex items-end">
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={markConducted}
                  onChange={(e) => setMarkConducted(e.target.checked)}
                  className="size-4 accent-primary"
                />
                <span>
                  {isKk
                    ? "BilimClass-та «Сабақты өткізу» белгісін қою"
                    : "Отметить урок как «Проведён» в BilimClass"}
                </span>
              </label>
            </div>
          </div>

          <details className="rounded-xl border border-border/80 bg-muted/25 px-3 py-2 text-xs">
            <summary className="cursor-pointer font-medium text-muted-foreground">
              {isKk
                ? "Қосымша: сабақ тақырыбы мен үй тапсырмасын көрсету"
                : "Дополнительно: указать тему урока и домашнее задание"}
            </summary>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] text-muted-foreground">
                  {isKk ? "Сабақ тақырыбы" : "Тема урока"}
                </label>
                <Input
                  value={lessonTopic}
                  onChange={(e) => setLessonTopic(e.target.value)}
                  placeholder={isKk ? "Мысалы: Квадрат теңдеулер" : "Напр.: Линейные уравнения"}
                  className="mt-1 h-8 text-xs"
                  maxLength={220}
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground">
                  {isKk ? "Үй тапсырмасы" : "Домашнее задание"}
                </label>
                <Input
                  value={homework}
                  onChange={(e) => setHomework(e.target.value)}
                  placeholder={isKk ? "§5, №12-15" : "§5, упр. 12–15"}
                  className="mt-1 h-8 text-xs"
                  maxLength={220}
                />
              </div>
            </div>
          </details>

          {/* Сводка класса / подгруппы */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <div className="rounded-xl border border-border bg-muted/30 p-2.5">
              <div className="text-[11px] text-muted-foreground">{isKk ? "Тізімде" : "В списке"}</div>
              <div className="text-base font-bold">{plan.summary.total}</div>
              {plan.summary.boys + plan.summary.girls > 0 && (
                <div className="text-[10px] text-muted-foreground">
                  {isKk ? `Ұл ${plan.summary.boys} · Қыз ${plan.summary.girls}` : `М ${plan.summary.boys} · Ж ${plan.summary.girls}`}
                </div>
              )}
            </div>
            <div className="rounded-xl border border-border bg-emerald-500/5 p-2.5">
              <div className="text-[11px] text-muted-foreground">{isKk ? "Қатысқан" : "Присутствуют"}</div>
              <div className="text-base font-bold text-emerald-700 dark:text-emerald-300">{plan.summary.present}</div>
              {plan.summary.unmarked > 0 && (
                <div className="text-[10px] text-amber-600">
                  {isKk ? `Белгісіз: ${plan.summary.unmarked}` : `Не отмечено: ${plan.summary.unmarked}`}
                </div>
              )}
            </div>
            <div className="rounded-xl border border-border bg-rose-500/5 p-2.5">
              <div className="text-[11px] text-muted-foreground">{isKk ? "Қатыспаған" : "Отсутствуют"}</div>
              <div className="text-base font-bold text-rose-700 dark:text-rose-300">{plan.summary.absentTotal}</div>
              <div className="text-[10px] text-muted-foreground">
                П:{plan.summary.excused} · Н:{plan.summary.unexcused} · Б:{plan.summary.sick}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-blue-500/5 p-2.5">
              <div className="text-[11px] text-muted-foreground">{isKk ? "ҚБ бағалары" : "Оценок ФО"}</div>
              <div className="text-base font-bold text-blue-700 dark:text-blue-300">{plan.summary.gradedCount}</div>
              <div className="text-[10px] text-muted-foreground">
                {isKk ? "Орт." : "Ср."}: {plan.summary.avgScore ?? "—"}
              </div>
            </div>
            <div className="rounded-xl border border-primary/25 bg-primary/5 p-2.5">
              <div className="text-[11px] text-muted-foreground">{isKk ? "BilimClass-қа" : "В BilimClass"}</div>
              <div className="text-base font-bold text-primary">{plan.summary.actionsCount}</div>
              <div className="text-[10px] text-muted-foreground">
                {isKk ? "ұяшық енгізу" : "ячеек к записи"}
              </div>
            </div>
          </div>

          {plan.batches.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
              <span className="font-semibold">
                {isKk
                  ? `Үлкен тізім ${plan.batches.length} пакетке бөлінді:`
                  : `Большой список разбит на ${plan.batches.length} пакета для надёжного переноса:`}
              </span>
              {plan.batches.map((b) => (
                <button
                  key={b.index}
                  type="button"
                  onClick={() => setBatchIndex(b.index)}
                  className={`rounded-md px-2 py-0.5 font-semibold ${
                    batchIndex === b.index
                      ? "bg-primary text-primary-foreground"
                      : "bg-surface text-foreground hover:bg-muted"
                  }`}
                >
                  {isKk ? `Пакет ${b.index + 1}` : `Пакет ${b.index + 1}`} ({b.rows.length})
                </button>
              ))}
            </div>
          )}

          {/* Таблица предпросмотра маппинга в BilimClass */}
          <div className="max-h-64 overflow-y-auto rounded-xl border border-border">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-muted/90 backdrop-blur-sm">
                <tr className="border-b border-border">
                  <th className="w-8 p-2 text-center">#</th>
                  <th className="p-2">{isKk ? "Оқушы" : "ФИО ученика"}</th>
                  <th className="w-12 p-2 text-center">{isKk ? "Жын." : "Пол"}</th>
                  <th className="w-24 p-2">{isKk ? "Топша" : "Подгруппа"}</th>
                  <th className="w-20 p-2 text-center">{isKk ? "Журналда" : "В журнале"}</th>
                  <th className="w-28 p-2 text-center">BilimClass ({plan.dateDdMm})</th>
                </tr>
              </thead>
              <tbody>
                {plan.rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-muted-foreground">
                      {isKk
                        ? "Таңдалған сыныпта оқушылар жоқ."
                        : "В выбранном классе или подгруппе пока нет учеников."}
                    </td>
                  </tr>
                ) : (
                  plan.rows.map((row, idx) => (
                    <tr key={row.studentId} className="border-b border-border/60 last:border-0">
                      <td className="p-2 text-center text-muted-foreground">{idx + 1}</td>
                      <td className="p-2 font-medium">
                        <span className="inline-flex items-center gap-1.5">
                          {row.fullName}
                          {row.synced && (
                            <CheckCircle2
                              className="size-3.5 text-emerald-600"
                              aria-label={isKk ? "Көшірілген" : "Уже продублировано"}
                            />
                          )}
                        </span>
                      </td>
                      <td className="p-2 text-center text-muted-foreground">
                        {formatGenderShort(row.gender, lang)}
                      </td>
                      <td className="p-2 text-muted-foreground">
                        {formatSubgroupLabel(row.subgroup, lang) || "—"}
                      </td>
                      <td className="p-2 text-center font-semibold">
                        {row.localCode || <span className="text-muted-foreground/50">·</span>}
                      </td>
                      <td className="p-2 text-center">
                        {row.kind === "grade" ? (
                          <span className="inline-block rounded-md bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-700 dark:text-emerald-300">
                            {row.bilimCode}
                          </span>
                        ) : row.kind === "absence" ? (
                          <span className="inline-block rounded-md bg-rose-500/15 px-2 py-0.5 font-bold text-rose-700 dark:text-rose-300">
                            {row.bilimCode}
                          </span>
                        ) : row.kind === "present" ? (
                          <span className="text-[11px] text-emerald-700 dark:text-emerald-300">
                            {isKk ? "қатысты (бос)" : "присут. (пусто)"}
                          </span>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}
          {info && (
            <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {info}
            </p>
          )}

          {/* Действия переноса */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => void handleCopy()}>
                {copied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
                {copied
                  ? isKk ? "Көшірілді" : "Скопировано"
                  : isKk ? "Кестені көшіру" : "Скопировать сводку"}
              </Button>
              <Button asChild size="sm" variant="outline">
                <a href={`/api/journal/export?${exportQuery.toString()}`}>
                  <Download className="size-4" />
                  CSV BilimClass
                </a>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={markingSynced || plan.rows.length === 0}
                onClick={() => void handleMarkSyncedManually()}
              >
                {markingSynced ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                {isKk ? "Көшірілді деп белгілеу" : "Отметить продублированным"}
              </Button>
              <Button asChild size="sm" variant="ghost">
                <a href={BILIM_JOURNAL_URL} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="size-4" />
                  BilimClass
                </a>
              </Button>
            </div>

            <Button
              type="button"
              size="sm"
              disabled={launching || (plan.summary.actionsCount === 0 && !markConducted)}
              onClick={() => void handleLaunchAgent()}
            >
              {launching ? <Loader2 className="size-4 animate-spin" /> : <Globe className="size-4" />}
              {plan.batches.length > 1
                ? isKk
                  ? `Пакет ${batchIndex + 1}-ді BilimClass-қа жіберу`
                  : `Перенести пакет ${batchIndex + 1} в BilimClass`
                : isKk
                  ? "BilimClass-қа авто-толтыру"
                  : "Продублировать в BilimClass (авто)"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
