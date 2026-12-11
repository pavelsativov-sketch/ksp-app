"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CheckCircle2,
  Copy,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Plug,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { OfflineImportCard } from "@/components/offline/offline-import-card";
import { setActiveAgentTask } from "@/components/agents/agent-dock";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export interface ImportPanelProps {
  onImported?: () => void;
  compact?: boolean;
}

type Tr = (ru: string, kk: string) => string;

interface PreviewRow {
  className: string;
  subject: string;
  studentName: string;
  topic: string;
  kind: string;
  date: string;
  scorePct: number | null;
  attendance: string | null;
}

interface ImportSummary {
  layout: "long" | "wide";
  total: number;
  students: number;
  classes: string[];
  errors: { row: number; message: string }[];
  preview?: PreviewRow[];
  saved?: number;
  updated?: number;
}

interface ApiKeyInfo {
  id: string;
  label: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

const KIND_LABEL: Record<string, [string, string]> = {
  current: ["текущая", "ағымдағы"],
  sor: ["СОР", "БЖБ"],
  soch: ["СОЧ", "ТЖБ"],
  test: ["тест", "тест"],
  homework: ["ДЗ", "ҮЖ"],
  attendance: ["посещ.", "қатысу"],
};

const API_EXAMPLE = `curl -X POST https://<домен>/api/v1/performance/results \\
  -H "Authorization: Bearer mk_perf_…" -H "Content-Type: application/json" \\
  -d '{"className":"7А","subject":"Математика","records":[
    {"studentName":"Иванов Иван","topic":"Проценты","kind":"СОР",
     "date":"2026-10-02","score":14,"maxScore":20}]}'`;

async function readJson<T>(res: Response): Promise<Partial<T> & { error?: string }> {
  return (await res.json().catch(() => ({}))) as Partial<T> & { error?: string };
}

function Status({ text, ok }: { text: string | null; ok?: boolean }) {
  if (!text) return null;
  return (
    <p role="status" className={`text-sm ${ok ? "text-emerald-700" : "text-danger"}`}>
      {text}
    </p>
  );
}

function Field(props: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={props.id} className="text-xs">
        {props.label}
      </Label>
      <Input
        id={props.id}
        value={props.value}
        maxLength={120}
        placeholder={props.placeholder}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </div>
  );
}

/** Загрузка данных в «Умную аналитику»: Excel/CSV, демо, BilimClass через агента, API журнала. */
export function ImportPanel({ onImported, compact }: ImportPanelProps) {
  const { locale } = useUiLocale();
  const kk = locale === "kk";
  const tr = useCallback<Tr>((ru, kz) => (kk ? kz : ru), [kk]);
  const router = useRouter();
  const done = useCallback(() => {
    onImported?.();
    router.refresh();
  }, [onImported, router]);

  return (
    <Tabs defaultValue={compact ? "demo" : "excel"} className="w-full">
      <TabsList>
        <TabsTrigger value="journal">
          <RefreshCw className="mr-1.5 size-4" /> {tr("Журнал Mekty", "Mekty журналы")}
        </TabsTrigger>
        <TabsTrigger value="excel">
          <FileSpreadsheet className="mr-1.5 size-4" /> Excel / CSV
        </TabsTrigger>
        <TabsTrigger value="offline">
          <FileJson className="mr-1.5 size-4" /> {tr("Офлайн HTML (.json)", "Офлайн HTML (.json)")}
        </TabsTrigger>
        <TabsTrigger value="demo">
          <Sparkles className="mr-1.5 size-4" /> {tr("Демо-данные", "Демо-деректер")}
        </TabsTrigger>
        <TabsTrigger value="bilimclass">
          <BookOpen className="mr-1.5 size-4" /> BilimClass
        </TabsTrigger>
        <TabsTrigger value="api">
          <Plug className="mr-1.5 size-4" /> {tr("API журнала", "Журнал API")}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="journal">
        <JournalSyncCard tr={tr} onDone={done} />
      </TabsContent>
      <TabsContent value="excel">
        <ExcelImport tr={tr} kk={kk} onDone={done} />
      </TabsContent>
      <TabsContent value="offline">
        <OfflineImportCard onImported={done} />
      </TabsContent>
      <TabsContent value="demo">
        <DemoCard tr={tr} onDone={done} />
      </TabsContent>
      <TabsContent value="bilimclass">
        <BilimClassCard tr={tr} />
      </TabsContent>
      <TabsContent value="api">
        <ApiKeysCard tr={tr} />
      </TabsContent>
    </Tabs>
  );
}

function ExcelImport({ tr, kk, onDone }: { tr: Tr; kk: boolean; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [className, setClassName] = useState("");
  const [subject, setSubject] = useState("");
  const [topic, setTopic] = useState("");
  const [consent, setConsent] = useState(false);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  async function send(dryRun: boolean) {
    if (!file) return;
    setBusy(dryRun ? "check" : "save");
    setMessage(null);
    const form = new FormData();
    form.set("file", file);
    form.set("className", className);
    form.set("subject", subject);
    form.set("topic", topic);
    form.set("dryRun", String(dryRun));
    form.set("consent", String(consent));
    try {
      const res = await fetch("/api/performance/import", { method: "POST", body: form });
      const data = await readJson<ImportSummary>(res);
      if (Array.isArray(data.errors)) setSummary(data as ImportSummary);
      if (!res.ok) {
        setMessage({ text: data.error ?? tr("Не удалось загрузить файл", "Файлды жүктеу мүмкін болмады"), ok: false });
        return;
      }
      if (!dryRun) {
        setMessage({
          text: tr(
            `Загружено ${data.total} записей (новых ${data.saved ?? 0}, обновлено ${data.updated ?? 0}).`,
            `${data.total} жазба жүктелді (жаңа ${data.saved ?? 0}, жаңартылды ${data.updated ?? 0}).`,
          ),
          ok: true,
        });
        setFile(null);
        setSummary(null);
        onDone();
      }
    } catch {
      setMessage({ text: tr("Сеть недоступна", "Желі қолжетімсіз"), ok: false });
    } finally {
      setBusy(null);
    }
  }

  function pick(f: File | undefined) {
    setFile(f ?? null);
    setSummary(null);
    setMessage(null);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{tr("Журнал из Excel или CSV", "Excel немесе CSV журналы")}</CardTitle>
        <CardDescription>
          {tr(
            "Шаблон Mekty (одна строка — одна оценка) или выгрузка электронного журнала: строки — ученики, столбцы — даты, в клетках 1–10 или Н/Б/П/ОП.",
            "Mekty үлгісі (бір жол — бір баға) немесе электрондық журнал: жолдар — оқушылар, бағандар — күндер, ұяшықта 1–10 немесе Н/Б/П/ОП.",
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <a href="/api/performance/template?format=xlsx" download>
              <Download /> {tr("Шаблон .xlsx", "Үлгі .xlsx")}
            </a>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <a href="/api/performance/template?format=csv" download>
              <Download /> {tr("Шаблон .csv", "Үлгі .csv")}
            </a>
          </Button>
        </div>

        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pick(e.dataTransfer.files[0]);
          }}
          className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border-strong bg-primary-soft/40 px-4 py-8 text-center text-sm hover:border-primary focus-within:border-primary"
        >
          <Upload className="size-6 text-primary" />
          <span className="font-semibold">
            {file ? file.name : tr("Перетащите файл сюда или выберите", "Файлды осында сүйреңіз немесе таңдаңыз")}
          </span>
          <span className="text-xs text-muted-foreground">.xlsx, .csv, .tsv · {tr("до 5 МБ", "5 МБ дейін")}</span>
          <input type="file" accept=".xlsx,.csv,.tsv,.txt" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
        </label>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field id="imp-class" label={tr("Класс (для журнала)", "Сынып (журнал үшін)")} value={className} onChange={setClassName} placeholder="7А" />
          <Field id="imp-subject" label={tr("Предмет", "Пән")} value={subject} onChange={setSubject} placeholder="Математика" />
          <Field id="imp-topic" label={tr("Тема, если нет строки тем", "Тақырып жолы болмаса")} value={topic} onChange={setTopic} placeholder={tr("Проценты", "Пайыздар")} />
        </div>
        <p className="text-xs text-muted-foreground">
          {tr(
            "Для шаблона Mekty эти поля нужны, только если в файле нет столбцов «Класс» или «Предмет».",
            "Mekty үлгісі үшін бұл өрістер файлда «Сынып» не «Пән» бағаны болмаса ғана керек.",
          )}
        </p>

        <label className="flex items-start gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-primary"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            required
          />
          <span>
            {tr(
              "Я имею право загружать эти данные учеников и использую их только для обучения",
              "Мен осы оқушылардың деректерін жүктеуге құқылымын және оларды тек оқыту үшін пайдаланамын",
            )}
          </span>
        </label>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!file || busy !== null} onClick={() => send(true)}>
            {busy === "check" ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />}
            {tr("Проверить", "Тексеру")}
          </Button>
          <Button disabled={!file || busy !== null || !summary?.total || !consent} onClick={() => send(false)}>
            {busy === "save" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
            {summary?.total ? tr(`Загрузить ${summary.total} записей`, `${summary.total} жазбаны жүктеу`) : tr("Загрузить", "Жүктеу")}
          </Button>
        </div>
        <Status text={message?.text ?? null} ok={message?.ok} />
        {summary && <PreviewTable summary={summary} tr={tr} kk={kk} />}
      </CardContent>
    </Card>
  );
}

function PreviewTable({ summary, tr, kk }: { summary: ImportSummary; tr: Tr; kk: boolean }) {
  const headers = [tr("Ученик", "Оқушы"), tr("Класс", "Сынып"), tr("Предмет", "Пән"), tr("Тема", "Тақырып"), tr("Вид", "Түрі"), tr("Дата", "Күні"), "%"];
  return (
    <div className="space-y-3">
      <p className="text-sm">
        {tr(`Распознано ${summary.total} записей, учеников: ${summary.students}`, `${summary.total} жазба танылды, оқушылар: ${summary.students}`)}
        {summary.classes.length ? ` · ${summary.classes.slice(0, 6).join(", ")}` : ""}
        {summary.layout === "wide" ? ` · ${tr("формат журнала", "журнал пішімі")}` : ""}
      </p>
      {summary.errors.length > 0 && (
        <div className="rounded-lg border border-danger/40 bg-danger-soft p-3 text-xs">
          <p className="mb-1 font-semibold text-danger">
            {tr(`Строк с ошибками: ${summary.errors.length}`, `Қатесі бар жолдар: ${summary.errors.length}`)}
          </p>
          <ul className="space-y-0.5">
            {summary.errors.slice(0, 10).map((e, i) => (
              <li key={i}>
                {tr("Строка", "Жол")} {e.row}: {e.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      {summary.preview && summary.preview.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-xs">
            <thead className="bg-primary-soft text-left">
              <tr>
                {headers.map((h) => (
                  <th key={h} scope="col" className="px-2 py-1.5 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {summary.preview.map((r, i) => (
                <tr key={i} className="border-t border-border">
                  <td className="px-2 py-1">{r.studentName}</td>
                  <td className="px-2 py-1">{r.className}</td>
                  <td className="px-2 py-1">{r.subject}</td>
                  <td className="px-2 py-1">{r.topic}</td>
                  <td className="px-2 py-1">{KIND_LABEL[r.kind]?.[kk ? 1 : 0] ?? r.kind}</td>
                  <td className="px-2 py-1 tabular-nums">{r.date}</td>
                  <td className="px-2 py-1 tabular-nums">{r.scorePct ?? r.attendance ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function JournalSyncCard({ tr, onDone }: { tr: Tr; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  async function run() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/performance/sync-journal", { method: "POST" });
      const data = await readJson<{ journal: number; schoolGrades: number; attendance: number; total: number }>(res);
      if (!res.ok) {
        setMessage({ text: data.error ?? tr("Ошибка", "Қате"), ok: false });
        return;
      }
      setMessage({
        text: data.total
          ? tr(
              `Подтянуто записей: ${data.total} (журнал — ${data.journal}, школьные оценки — ${data.schoolGrades}, пропуски — ${data.attendance}).`,
              `Жүктелген жазбалар: ${data.total} (журнал — ${data.journal}, мектеп бағалары — ${data.schoolGrades}, қалдырулар — ${data.attendance}).`,
            )
          : tr("В журнале Mekty пока нет ваших оценок.", "Mekty журналында әзірге сіздің бағаларыңыз жоқ."),
        ok: true,
      });
      onDone();
    } catch {
      setMessage({ text: tr("Сеть недоступна", "Желі қолжетімсіз"), ok: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{tr("Единая база: журнал Mekty", "Бірыңғай база: Mekty журналы")}</CardTitle>
        <CardDescription>
          {tr(
            "Оценки и пропуски, которые вы уже ставите в электронном журнале Mekty и школьном журнале, попадают в аналитику без повторного ввода. Тема урока берётся из КТП по дате, иначе из примечания.",
            "Mekty электрондық журналы мен мектеп журналында қойған бағалар мен қалдырулар аналитикаға қайта енгізусіз түседі. Сабақ тақырыбы КТЖ-дан күні бойынша, болмаса ескертпеден алынады.",
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button disabled={busy} onClick={run}>
          {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          {tr("Подтянуть из журнала Mekty", "Mekty журналынан алу")}
        </Button>
        <Status text={message?.text ?? null} ok={message?.ok} />
      </CardContent>
    </Card>
  );
}

function DemoCard({ tr, onDone }: { tr: Tr; onDone: () => void }) {
  const [busy, setBusy] = useState<"load" | "remove" | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  async function run(method: "POST" | "DELETE") {
    setBusy(method === "POST" ? "load" : "remove");
    setMessage(null);
    try {
      const res = await fetch("/api/performance/demo", { method });
      const data = await readJson<{ total: number; deleted: number }>(res);
      if (!res.ok) {
        setMessage({ text: data.error ?? tr("Ошибка", "Қате"), ok: false });
        return;
      }
      setMessage({
        text:
          method === "POST"
            ? tr(`Демо загружено: ${data.total} записей по 7А и 7Б.`, `Демо жүктелді: 7А және 7Б бойынша ${data.total} жазба.`)
            : tr(`Удалено демо-записей: ${data.deleted}.`, `Жойылған демо-жазбалар: ${data.deleted}.`),
        ok: true,
      });
      onDone();
    } catch {
      setMessage({ text: tr("Сеть недоступна", "Желі қолжетімсіз"), ok: false });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{tr("Демо-журнал 7А и 7Б", "7А және 7Б демо-журналы")}</CardTitle>
        <CardDescription>
          {tr(
            "Синтетические обезличенные данные за 10 недель: математика, физика, казахский язык — текущие оценки, СОР, СОЧ и посещаемость. Ваши данные не затрагиваются.",
            "10 аптадағы жасанды, иесіз деректер: математика, физика, қазақ тілі — ағымдағы бағалар, БЖБ, ТЖБ және қатысу. Сіздің деректеріңізге әсер етпейді.",
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy !== null} onClick={() => run("POST")}>
            {busy === "load" ? <Loader2 className="animate-spin" /> : <Database />}
            {tr("Загрузить демо", "Демоны жүктеу")}
          </Button>
          <Button variant="destructive" disabled={busy !== null} onClick={() => run("DELETE")}>
            {busy === "remove" ? <Loader2 className="animate-spin" /> : <Trash2 />}
            {tr("Удалить демо", "Демоны жою")}
          </Button>
        </div>
        <Status text={message?.text ?? null} ok={message?.ok} />
      </CardContent>
    </Card>
  );
}

function bilimClassGoal(cls: string, subj: string, q: string): string {
  return [
    `Выгрузи оценки ${cls} по предмету «${subj}» за ${q} четверть из журнала BilimClass и темы уроков из КТП в аналитику Mekty.`,
    `1) Открой дэшборд учителя https://www.bilimclass.kz/2026/frontoffice/dashboard, найди класс ${cls} и предмет «${subj}», открой сводный журнал (оценки и проведение) за ${q} четверть.`,
    `2) Прочитай по каждому ученику все оценки по датам, СОР/СОЧ (балл и максимум) и отметки Н/Б/П/ОП. Прокручивай таблицу вправо и вниз, пока не прочитаешь все столбцы.`,
    `3) Открой КТП этого предмета и класса и сопоставь каждую дату урока с темой.`,
    `4) Сохрани данные инструментом savePerformanceRows: className «${cls}», subject «${subj}», в строках studentName, date, score, maxScore (для СОР/СОЧ), kind (текущая/СОР/СОЧ), topic, attendance. Большой журнал — порциями.`,
    `Только читай: ничего не меняй и не сохраняй в BilimClass. Не выдумывай оценки — передавай лишь то, что видно на экране. Если нужен вход — попроси меня войти.`,
  ].join("\n");
}

function BilimClassCard({ tr }: { tr: Tr }) {
  const router = useRouter();
  const [className, setClassName] = useState("");
  const [subject, setSubject] = useState("");
  const [quarter, setQuarter] = useState("2");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function launch() {
    const cls = className.trim();
    const subj = subject.trim();
    if (!cls || !subj) {
      setError(tr("Укажите класс и предмет", "Сынып пен пәнді көрсетіңіз"));
      return;
    }
    const prompt = bilimClassGoal(cls, subj, /^[1-4]$/.test(quarter.trim()) ? quarter.trim() : "1");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/agents/task", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      if (res.status === 401) {
        router.push("/login?next=/analytics/import");
        return;
      }
      const data = await readJson<{ taskId: string }>(res);
      if (!res.ok || !data.taskId) {
        setError(data.error ?? tr("Не удалось запустить агента", "Агентті іске қосу мүмкін болмады"));
        return;
      }
      setActiveAgentTask(data.taskId, `BilimClass → ${tr("аналитика", "талдау")}: ${cls}`, prompt);
      router.push("/school?os=browser");
    } catch {
      setError(tr("Сеть недоступна", "Желі қолжетімсіз"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{tr("Забрать из BilimClass", "BilimClass-тан алу")}</CardTitle>
        <CardDescription>
          {tr(
            "Агент откроет журнал и КТП в рабочем браузере, прочитает оценки и темы уроков и сохранит их в аналитику. В BilimClass он ничего не меняет. Если BilimClass недоступен — выгрузите журнал в Excel и загрузите во вкладке «Excel / CSV».",
            "Агент жұмыс браузерінде журнал мен КТЖ-ны ашып, бағалар мен сабақ тақырыптарын оқиды да, талдауға сақтайды. BilimClass-та ештеңе өзгертпейді. BilimClass қолжетімсіз болса — журналды Excel-ге түсіріп, «Excel / CSV» қойындысында жүктеңіз.",
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field id="bc-class" label={tr("Класс", "Сынып")} value={className} onChange={setClassName} placeholder="7А" />
          <Field id="bc-subject" label={tr("Предмет", "Пән")} value={subject} onChange={setSubject} placeholder="Математика" />
          <Field id="bc-quarter" label={tr("Четверть (1–4)", "Тоқсан (1–4)")} value={quarter} onChange={setQuarter} placeholder="2" />
        </div>
        <Button disabled={busy} onClick={launch}>
          {busy ? <Loader2 className="animate-spin" /> : <BookOpen />}
          {tr("Забрать из BilimClass", "BilimClass-тан алу")}
        </Button>
        <Status text={error} />
      </CardContent>
    </Card>
  );
}

function ApiKeysCard({ tr }: { tr: Tr }) {
  const [keys, setKeys] = useState<ApiKeyInfo[] | null>(null);
  const [label, setLabel] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/performance/api-keys", { cache: "no-store" });
      const data = await readJson<{ keys: ApiKeyInfo[] }>(res);
      return res.ok ? { keys: data.keys ?? [] } : { error: data.error ?? tr("Не удалось получить ключи", "Кілттерді алу мүмкін болмады") };
    } catch {
      return { error: tr("Сеть недоступна", "Желі қолжетімсіз") };
    }
  }, [tr]);
  const apply = useCallback((r: { keys?: ApiKeyInfo[]; error?: string }) => {
    if (r.keys) setKeys(r.keys);
    if (r.error) setError(r.error);
  }, []);

  useEffect(() => {
    let alive = true;
    void load().then((r) => alive && apply(r));
    return () => {
      alive = false;
    };
  }, [load, apply]);

  async function mutate(method: "POST" | "DELETE", body: unknown) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/performance/api-keys", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await readJson<{ key: string }>(res);
      if (!res.ok) {
        setError(data.error ?? tr("Ошибка", "Қате"));
        return;
      }
      if (method === "POST") {
        setFresh(data.key ?? null);
        setLabel("");
      }
      apply(await load());
    } catch {
      setError(tr("Сеть недоступна", "Желі қолжетімсіз"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{tr("API для электронного журнала", "Электрондық журналға арналған API")}</CardTitle>
        <CardDescription>
          {tr(
            "Электронный журнал или школьная система присылает оценки напрямую: POST /api/v1/performance/results, ключ — в заголовке Authorization: Bearer. Описание: docs/performance-api.md.",
            "Электрондық журнал не мектеп жүйесі бағаларды тікелей жібереді: POST /api/v1/performance/results, кілт — Authorization: Bearer тақырыбында. Сипаттама: docs/performance-api.md.",
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <Field id="key-label" label={tr("Название ключа", "Кілт атауы")} value={label} onChange={setLabel} placeholder="Kundelik / BilimClass" />
          </div>
          <Button disabled={busy} onClick={() => mutate("POST", { label })}>
            {busy ? <Loader2 className="animate-spin" /> : <KeyRound />}
            {tr("Создать ключ", "Кілт жасау")}
          </Button>
        </div>
        {fresh && (
          <div className="space-y-1 rounded-lg border border-primary/40 bg-primary-soft p-3 text-sm">
            <p className="font-semibold">
              {tr("Скопируйте ключ сейчас — он больше не будет показан:", "Кілтті қазір көшіріңіз — ол қайта көрсетілмейді:")}
            </p>
            <div className="flex items-center gap-2">
              <code className="break-all text-xs">{fresh}</code>
              <Button variant="ghost" size="icon" aria-label={tr("Копировать", "Көшіру")} onClick={() => void navigator.clipboard?.writeText(fresh)}>
                <Copy />
              </Button>
            </div>
          </div>
        )}
        <Status text={error} />
        {keys && keys.length === 0 && <p className="text-sm text-muted-foreground">{tr("Ключей пока нет.", "Әзірге кілт жоқ.")}</p>}
        {keys && keys.length > 1 && (
          <Button
            variant="destructive"
            size="sm"
            disabled={busy}
            onClick={() => {
              if (window.confirm(tr("Отозвать все API-ключи? Журналы, которые ими пользуются, перестанут присылать оценки.", "Барлық API-кілттерді кері шақыру керек пе? Оларды қолданатын журналдар бағаларды жібере алмайды.")))
                void mutate("DELETE", { all: true });
            }}
          >
            <Trash2 /> {tr("Отозвать все API-ключи", "Барлық API-кілттерді кері шақыру")}
          </Button>
        )}
        {keys && keys.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {keys.map((k) => (
              <li key={k.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <div>
                  <p className="font-semibold">{k.label}</p>
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {k.prefix}… · {tr("создан", "жасалды")} {k.createdAt.slice(0, 10)}
                    {k.lastUsedAt ? ` · ${tr("использован", "қолданылды")} ${k.lastUsedAt.slice(0, 10)}` : ""}
                  </p>
                </div>
                <Button variant="destructive" size="sm" disabled={busy} onClick={() => mutate("DELETE", { id: k.id })}>
                  <Trash2 /> {tr("Отозвать", "Кері шақыру")}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <details className="text-xs">
          <summary className="cursor-pointer font-semibold text-primary">{tr("Пример запроса", "Сұраныс үлгісі")}</summary>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-primary-soft p-3">{API_EXAMPLE}</pre>
        </details>
      </CardContent>
    </Card>
  );
}
