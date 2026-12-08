"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  BookOpen,
  CalendarCheck,
  Download,
  FileUp,
  GraduationCap,
  Loader2,
  Plus,
  RefreshCw,
  School,
  Split,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { addClassAction } from "@/app/actions/classes";
import { extractRowsFromOfficeFile, parseStudentsFromRows } from "@/lib/office-table-import";
import {
  formatGenderShort,
  formatSubgroupLabel,
  inferStudentGender,
  type StudentGender,
} from "@/lib/bilimclass-sync";
import type { SubgroupMode } from "@/lib/classes";
import type { TeacherJournalAnalytics } from "@/lib/journal";

function PersonalModeBanner() {
  const { locale } = useUiLocale();
  const isKk = locale === "kk";
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 text-xs">
      <div className="flex items-center gap-2">
        <School className="size-4 shrink-0 text-primary" />
        <span>
          <strong>{isKk ? "Мұғалімнің жеке журналы мен сыныптары" : "Личный журнал и классы учителя"}</strong>
          {isKk
            ? " — деректер Электрондық журналмен және үй тапсырмаларымен синхрондалған."
            : " — данные синхронизированы с Электронным журналом и домашними заданиями."}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/gradebook" className="font-semibold text-primary underline">
          {isKk ? "Электрондық журналды ашу" : "Открыть Электронный журнал"}
        </Link>
        <span className="text-muted-foreground">·</span>
        <Link href="/school/create" className="text-muted-foreground hover:text-foreground underline">
          {isKk ? "Ұйымды қосу (меңгеруші/директор үшін)" : "Подключить организацию (для завуча/директора)"}
        </Link>
      </div>
    </div>
  );
}

export function PersonalSchoolDashboard({ data }: { data: TeacherJournalAnalytics }) {
  const { locale } = useUiLocale();
  const isKk = locale === "kk";
  const avgQuality =
    data.subjects.length > 0
      ? Math.round(
          data.subjects.reduce((s, item) => s + item.qualityPercent, 0) / data.subjects.length,
        )
      : null;

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 md:px-6">
      <header className="mb-4">
        <p className="editorial-kicker">{isKk ? "Педагог кабинеті" : "Кабинет педагога"}</p>
        <h1 className="editorial-display mt-1 text-3xl">{isKk ? "Сыныптар, журнал және КТЖ шолуы" : "Обзор классов, журнала и КТП"}</h1>
      </header>
      <PersonalModeBanner />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <CardDescription className="flex items-center gap-1.5">
            <Users className="size-4 text-primary" /> {isKk ? "Базадағы оқушылар" : "Учеников в базе"}
          </CardDescription>
          <CardTitle className="mt-1 text-2xl">{data.students.length}</CardTitle>
        </Card>
        <Card className="p-4">
          <CardDescription className="flex items-center gap-1.5">
            <School className="size-4 text-primary" /> {isKk ? "Сыныптар" : "Классов"}
          </CardDescription>
          <CardTitle className="mt-1 text-2xl">{data.classes.length}</CardTitle>
        </Card>
        <Card className="p-4">
          <CardDescription className="flex items-center gap-1.5">
            <GraduationCap className="size-4 text-primary" /> {isKk ? "Білім сапасы (≥7 б.)" : "Качество знаний (≥7 б.)"}
          </CardDescription>
          <CardTitle className="mt-1 text-2xl">
            {avgQuality === null ? "—" : `${avgQuality}%`}
          </CardTitle>
        </Card>
        <Card className="p-4">
          <CardDescription className="flex items-center gap-1.5">
            <BookOpen className="size-4 text-primary" /> {isKk ? "ҚМЖ / КТЖ жоспарлары" : "Планы КСП / КТП"}
          </CardDescription>
          <CardTitle className="mt-1 text-2xl">
            {data.plansCount} / {data.ktpCount}
          </CardTitle>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{isKk ? "Журнал бойынша қатысу" : "Посещаемость по журналу"}</CardTitle>
            <CardDescription>{isKk ? "УП — себепті, НП — себепсіз, Б — ауырып қалу" : "УП — уважительная, НП — неуважительная, Б — по болезни"}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {data.attendance.total === 0 ? (
              <p className="text-muted-foreground">
                {isKk ? "Белгілер әлі жоқ. 1–10 балл немесе сабақтан қалу белгілерін қою үшін " : "Отметок пока нет. Перейдите в "}
                <Link href="/gradebook" className="font-semibold text-primary underline">
                  {isKk ? "Электрондық журналға" : "Электронный журнал"}
                </Link>
                {isKk ? " өтіңіз." : ", чтобы выставить баллы (1–10) или пропуски (УП / НП / Б)."}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg bg-muted p-2.5">
                  <div className="text-xs text-muted-foreground">{isKk ? "Сабақта" : "На уроке"}</div>
                  <div className="text-lg font-bold text-emerald-600">{data.attendance.present}</div>
                </div>
                <div className="rounded-lg bg-muted p-2.5">
                  <div className="text-xs text-muted-foreground">УП</div>
                  <div className="text-lg font-bold">{data.attendance.excused}</div>
                </div>
                <div className="rounded-lg bg-muted p-2.5">
                  <div className="text-xs text-muted-foreground">НП</div>
                  <div className="text-lg font-bold text-destructive">{data.attendance.unexcused}</div>
                </div>
                <div className="rounded-lg bg-muted p-2.5">
                  <div className="text-xs text-muted-foreground">{isKk ? "Ауырған (Б)" : "По болезни (Б)"}</div>
                  <div className="text-lg font-bold">{data.attendance.sick}</div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{isKk ? "Жылдам өту" : "Быстрые переходы"}</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2 text-sm">
            {(isKk
              ? [
                  ["/gradebook", "Электрондық журнал (10 б.)"],
                  ["/school/students", "Оқушылар тізімі"],
                  ["/school/classes", "Менің сыныптарым"],
                  ["/school/attendance", "Қатысу жиынтығы"],
                  ["/school/sor-soch", "БЖБ және ТЖБ генераторы"],
                  ["/school/ent-modo", "ҰБТ және ББЖМ тренажері"],
                  ["/school/characteristics", "Мінездемелер"],
                  ["/school/iom", "ЖББ бағыттары"],
                  ["/school/reports", "Жиынтық есеп"],
                ]
              : [
                  ["/gradebook", "Электронный журнал (10 б.)"],
                  ["/school/students", "Список учеников"],
                  ["/school/classes", "Мои классы"],
                  ["/school/attendance", "Сводка посещаемости"],
                  ["/school/sor-soch", "Генератор СОР и СОЧ"],
                  ["/school/ent-modo", "Тренажёр ЕНТ и МОДО"],
                  ["/school/characteristics", "Характеристики"],
                  ["/school/iom", "Маршруты ИОМ"],
                  ["/school/reports", "Сводный отчёт"],
                ]
            ).map(([href, label]) => (
              <Link
                key={href}
                href={href!}
                className="rounded-lg border border-border px-3 py-2 font-medium hover:bg-muted"
              >
                {label}
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export function PersonalStudentsView({
  initialData,
  initialClassFilter = "",
}: {
  initialData: TeacherJournalAnalytics;
  initialClassFilter?: string;
}) {
  const router = useRouter();
  const { locale } = useUiLocale();
  const isKk = locale === "kk";
  const lang: "ru" | "kz" = isKk ? "kz" : "ru";
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [classFilter, setClassFilter] = useState(initialClassFilter);
  const [subgroupFilter, setSubgroupFilter] = useState("");
  const [genderFilter, setGenderFilter] = useState<"" | "M" | "F">("");
  const [className, setClassName] = useState(initialClassFilter || initialData.classes[0]?.className || "7А");
  const [defaultGenderMode, setDefaultGenderMode] = useState<"auto" | "" | "M" | "F">("auto");
  const [defaultSubgroup, setDefaultSubgroup] = useState("");
  const [namesText, setNamesText] = useState("");
  const [busy, setBusy] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const visible = initialData.students.filter((s) => {
    if (classFilter && s.className !== classFilter) return false;
    if (subgroupFilter && (s.subgroup ?? "") !== subgroupFilter) return false;
    if (genderFilter && s.gender !== genderFilter) return false;
    return true;
  });

  const boysVisible = visible.filter((s) => s.gender === "M").length;
  const girlsVisible = visible.filter((s) => s.gender === "F").length;

  const availableSubgroups = Array.from(
    new Set(
      initialData.students
        .filter((s) => !classFilter || s.className === classFilter)
        .map((s) => s.subgroup)
        .filter((sg): sg is string => Boolean(sg)),
    ),
  );

  async function submitBatchedStudents(
    grouped: Map<string, Array<{ fullName: string; gender?: StudentGender; subgroup?: string | null }>>,
  ) {
    let totalAdded = 0;
    for (const [cls, list] of grouped.entries()) {
      for (let offset = 0; offset < list.length; offset += 80) {
        const chunk = list.slice(offset, offset + 80);
        const res = await fetch("/api/journal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "add-students", className: cls, students: chunk }),
        });
        const json = (await res.json().catch(() => null)) as { added?: number; error?: string } | null;
        if (!res.ok) throw new Error(json?.error || "Не удалось добавить учеников");
        totalAdded += json?.added ?? chunk.length;
      }
    }
    return totalAdded;
  }

  async function addStudents(e: React.FormEvent) {
    e.preventDefault();
    const names = namesText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length >= 2);
    if (names.length === 0 || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const items = names.map((fullName) => ({
        fullName,
        gender:
          defaultGenderMode === "auto"
            ? inferStudentGender(fullName)
            : defaultGenderMode === "M" || defaultGenderMode === "F"
              ? defaultGenderMode
              : null,
        subgroup: defaultSubgroup || null,
      }));
      const grouped = new Map([[className.trim() || "7А", items]]);
      const added = await submitBatchedStudents(grouped);
      setNamesText("");
      setNotice(isKk ? `Қосылған оқушылар: ${added}` : `Добавлено учеников: ${added}`);
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Ошибка сохранения");
    } finally {
      setBusy(false);
    }
  }

  async function handleRosterFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const rows = await extractRowsFromOfficeFile(file, file.name);
      const parsed = parseStudentsFromRows(rows, className.trim() || "7А");
      if (parsed.length === 0) {
        throw new Error(
          isKk
            ? "Файлдан оқушылардың АТЖ табылмады"
            : "В файле не найдено ФИО учеников",
        );
      }
      const grouped = new Map<string, Array<{ fullName: string; gender?: StudentGender; subgroup?: string | null }>>();
      for (const item of parsed) {
        const list = grouped.get(item.className) ?? [];
        list.push({
          fullName: item.fullName,
          gender: item.gender ?? inferStudentGender(item.fullName),
          subgroup: item.subgroup ?? (defaultSubgroup || null),
        });
        grouped.set(item.className, list);
      }
      const added = await submitBatchedStudents(grouped);
      setNotice(
        isKk
          ? `«${file.name}» файлынан импортталды: ${added} (танылды: ${parsed.length})`
          : `Из файла «${file.name}» добавлено новых учеников: ${added} (распознано: ${parsed.length})`,
      );
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Ошибка импорта файла");
    } finally {
      setBusy(false);
    }
  }

  async function updateStudentMeta(
    studentId: string,
    patch: { gender?: StudentGender; subgroup?: string | null },
  ) {
    setUpdatingId(studentId);
    try {
      await fetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update-student", studentId, ...patch }),
      });
      router.refresh();
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleSplitSubgroups(mode: "alphabetical" | "gender" | "balanced") {
    if (!classFilter || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "split-subgroups", className: classFilter, mode }),
      });
      const data = (await res.json().catch(() => ({}))) as { updated?: number; error?: string };
      if (!res.ok) throw new Error(data.error || "Не удалось разделить на подгруппы");
      setNotice(
        isKk
          ? `«${classFilter}» сыныбы топшаларға бөлінді (${data.updated ?? 0} оқ.)`
          : `Класс «${classFilter}» разделён на подгруппы (${data.updated ?? 0} уч.)`,
      );
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Ошибка деления на подгруппы");
    } finally {
      setBusy(false);
    }
  }

  async function syncHomework() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync-roster" }),
      });
      const json = (await res.json().catch(() => null)) as { added?: number; error?: string } | null;
      if (!res.ok) throw new Error(json?.error || "Не удалось синхронизировать");
      setNotice(
        isKk
          ? `ҮТ-мен синхрондау аяқталды (жаңа оқушылар: ${json?.added ?? 0})`
          : `Синхронизация с ДЗ завершена (новых учеников: ${json?.added ?? 0})`,
      );
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Ошибка синхронизации");
    } finally {
      setBusy(false);
    }
  }

  async function removeStudent(studentId: string, fullName: string) {
    if (!window.confirm(`Удалить ученика «${fullName}» и его записи из личного журнала?`)) return;
    setBusy(true);
    try {
      await fetch("/api/journal", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId }),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 md:px-6">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="editorial-kicker">{isKk ? "Контингент" : "Контингент"}</p>
          <h1 className="editorial-display mt-1 text-3xl">
            {isKk ? "Оқушылар" : "Ученики"} ({initialData.students.length})
          </h1>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void syncHomework()} disabled={busy}>
          <RefreshCw className={`size-4 ${busy ? "animate-spin" : ""}`} />
          {isKk ? "ҮТ-дан АТЖ тарту" : "Подтянуть ФИО из ДЗ"}
        </Button>
      </header>
      <PersonalModeBanner />

      <Card className="mb-6">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            {isKk ? "Оқушыларды қосу (бір-бірден немесе тізіммен)" : "Добавить учеников (по одному или списком)"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={addStudents} className="space-y-3 text-sm">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  {isKk ? "Сынып" : "Класс"}
                </label>
                <Input
                  list="personal-classes-list"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="Например: 7А"
                  required
                />
                <datalist id="personal-classes-list">
                  {initialData.classes.map((c) => (
                    <option key={c.className} value={c.className} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  {isKk ? "Жынысы (әдепкі)" : "Пол (по умолчанию)"}
                </label>
                <select
                  value={defaultGenderMode}
                  onChange={(e) => setDefaultGenderMode(e.target.value as "auto" | "" | "M" | "F")}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                >
                  <option value="auto">{isKk ? "АТЖ бойынша авто" : "Авто по ФИО"}</option>
                  <option value="">{isKk ? "Көрсетпеу" : "Не указывать"}</option>
                  <option value="M">{isKk ? "Ұлдар (М)" : "Мальчики (М)"}</option>
                  <option value="F">{isKk ? "Қыздар (Ж)" : "Девочки (Ж)"}</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  {isKk ? "Топша" : "Подгруппа"}
                </label>
                <select
                  value={defaultSubgroup}
                  onChange={(e) => setDefaultSubgroup(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                >
                  <option value="">{isKk ? "Топшасыз" : "Без подгруппы"}</option>
                  <option value="1">{isKk ? "1-топша" : "1 подгруппа"}</option>
                  <option value="2">{isKk ? "2-топша" : "2 подгруппа"}</option>
                  <option value="boys">{isKk ? "Ұлдар" : "Мальчики"}</option>
                  <option value="girls">{isKk ? "Қыздар" : "Девочки"}</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                {isKk
                  ? "Оқушылардың АТЖ (әр жолда біреуден)"
                  : "ФИО учеников (каждое с новой строки)"}
              </label>
              <Textarea
                rows={3}
                value={namesText}
                onChange={(e) => setNamesText(e.target.value)}
                placeholder={"Алимов Санжар\nБекова Аружан"}
                required
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.docx,.csv,.tsv,.txt"
                className="hidden"
                onChange={(e) => void handleRosterFile(e)}
              />
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}
                {isKk ? "Сыныпқа қосу" : "Добавить в класс"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
              >
                <FileUp className="size-4" />
                {isKk ? "Файлдан импорт (.xlsx, .docx, .csv)" : "Импорт из файла (.xlsx, .docx, .csv)"}
              </Button>
              {notice && <span className="text-xs text-muted-foreground">{notice}</span>}
            </div>
          </form>
        </CardContent>
      </Card>

      {initialData.classes.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => { setClassFilter(""); setSubgroupFilter(""); }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              classFilter === "" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
            }`}
          >
            {isKk ? "Барлық сыныптар" : "Все классы"} ({initialData.students.length})
          </button>
          {initialData.classes.map((c) => (
            <button
              key={c.className}
              type="button"
              onClick={() => { setClassFilter(c.className); setSubgroupFilter(""); setClassName(c.className); }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                classFilter === c.className
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {c.className} ({c.studentsCount})
            </button>
          ))}
        </div>
      )}

      {/* Фильтры по полу, подгруппам и авто-деление класса на подгруппы */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-foreground">
            {isKk ? "Көрсетілген:" : "Показано:"} {visible.length}
          </span>
          <span className="text-muted-foreground">
            ({isKk ? `Ұл: ${boysVisible} · Қыз: ${girlsVisible}` : `Мальчики: ${boysVisible} · Девочки: ${girlsVisible}`})
          </span>
          <div className="flex items-center gap-1">
            {(["", "M", "F"] as const).map((g) => (
              <button
                key={g || "all"}
                type="button"
                onClick={() => setGenderFilter(g)}
                className={`rounded-md px-2 py-0.5 font-medium ${
                  genderFilter === g ? "bg-primary text-primary-foreground" : "bg-surface text-muted-foreground hover:bg-muted"
                }`}
              >
                {g === "" ? (isKk ? "Бәрі" : "Все") : g === "M" ? (isKk ? "Ұлдар" : "Мальчики") : (isKk ? "Қыздар" : "Девочки")}
              </button>
            ))}
          </div>
          {availableSubgroups.length > 0 && (
            <select
              value={subgroupFilter}
              onChange={(e) => setSubgroupFilter(e.target.value)}
              className="h-7 rounded-md border border-border bg-surface px-2 text-xs"
            >
              <option value="">{isKk ? "Барлық топшалар" : "Все подгруппы"}</option>
              {availableSubgroups.map((sg) => (
                <option key={sg} value={sg}>
                  {formatSubgroupLabel(sg, lang)}
                </option>
              ))}
            </select>
          )}
        </div>

        {classFilter && visible.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Split className="size-3.5" /> {isKk ? "Топшаға бөлу:" : "Разделить:"}
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSplitSubgroups("alphabetical")}
              className="rounded-md border border-border bg-surface px-2 py-0.5 font-medium hover:bg-muted"
            >
              {isKk ? "1 / 2 (әліпби)" : "1 / 2 (по алфавиту)"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSplitSubgroups("balanced")}
              className="rounded-md border border-border bg-surface px-2 py-0.5 font-medium hover:bg-muted"
            >
              {isKk ? "1 / 2 (тең М+Қ)" : "1 / 2 (поровну М+Д)"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSplitSubgroups("gender")}
              className="rounded-md border border-border bg-surface px-2 py-0.5 font-medium hover:bg-muted"
            >
              {isKk ? "Ұлдар / Қыздар" : "Мальчики / Девочки"}
            </button>
          </div>
        )}
      </div>

      {visible.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            В базе пока нет учеников. Добавьте список класса выше или нажмите «Подтянуть ФИО из ДЗ».
          </CardContent>
        </Card>
      ) : (
        <div className="divide-y divide-border rounded-xl border border-border bg-surface">
          {visible.map((st, idx) => (
            <div key={st.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">{idx + 1}.</span>
                <span className="font-medium">{st.fullName}</span>
                <span className="rounded bg-muted px-2 py-0.5 text-xs">{st.className}</span>
                <button
                  type="button"
                  disabled={updatingId === st.id}
                  onClick={() =>
                    void updateStudentMeta(st.id, {
                      gender: st.gender === "M" ? "F" : st.gender === "F" ? null : "M",
                    })
                  }
                  title={isKk ? "Жынысын ауыстыру (Ұл / Қыз)" : "Переключить пол (М / Ж)"}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                    st.gender === "M"
                      ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                      : st.gender === "F"
                        ? "bg-pink-500/15 text-pink-700 dark:text-pink-300"
                        : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                >
                  {formatGenderShort(st.gender ?? null, lang)}
                </button>
                <select
                  aria-label={`${isKk ? "Топша" : "Подгруппа"}: ${st.fullName}`}
                  disabled={updatingId === st.id}
                  value={st.subgroup ?? ""}
                  onChange={(e) =>
                    void updateStudentMeta(st.id, { subgroup: e.target.value || null })
                  }
                  className="h-6 rounded-md border border-border bg-background px-1.5 text-[11px] text-muted-foreground"
                >
                  <option value="">{isKk ? "Топшасыз" : "без п/гр"}</option>
                  <option value="1">{isKk ? "1-топша" : "1 п/гр"}</option>
                  <option value="2">{isKk ? "2-топша" : "2 п/гр"}</option>
                  <option value="boys">{isKk ? "Ұлдар" : "Мальчики"}</option>
                  <option value="girls">{isKk ? "Қыздар" : "Девочки"}</option>
                </select>
              </div>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span>
                  Ср. балл: <strong className="text-foreground">{st.averageScore ?? "—"}</strong>/10
                </span>
                <span>
                  Пропуски: УП {st.excusedCount} · НП {st.unexcusedCount} · Б {st.sickCount}
                </span>
                <button
                  type="button"
                  onClick={() => void removeStudent(st.id, st.fullName)}
                  aria-label={`Удалить ${st.fullName}`}
                  className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

export function PersonalClassesView({ data }: { data: TeacherJournalAnalytics }) {
  const router = useRouter();
  const { locale } = useUiLocale();
  const isKk = locale === "kk";
  const lang: "ru" | "kz" = isKk ? "kz" : "ru";
  const [name, setName] = useState("");
  const [grade, setGrade] = useState("");
  const [studentsCount, setStudentsCount] = useState("");
  const [boysCount, setBoysCount] = useState("");
  const [girlsCount, setGirlsCount] = useState("");
  const [subgroupMode, setSubgroupMode] = useState<SubgroupMode>("none");
  const [notice, setNotice] = useState<{ error?: string; info?: string }>({});
  const [pending, startTransition] = useTransition();

  function handleAddClass(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setNotice({});
    const formData = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await addClassAction({}, formData);
      setNotice(res);
      if (!res.error) {
        setName("");
        setGrade("");
        setStudentsCount("");
        setBoysCount("");
        setGirlsCount("");
        setSubgroupMode("none");
      }
      router.refresh();
    });
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 md:px-6">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="editorial-kicker">{isKk ? "Оқу жүктемесі" : "Учебная нагрузка"}</p>
          <h1 className="editorial-display mt-1 text-3xl">{isKk ? "Менің сыныптарым" : "Мои классы"}</h1>
        </div>
        <Button asChild size="sm" variant="outline">
          <Link href="/profile">{isKk ? "Профильде баптау" : "Расширенная настройка в профиле"}</Link>
        </Button>
      </header>
      <PersonalModeBanner />

      {/* Быстрое добавление класса с составом и подгруппами */}
      <Card className="mb-6">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            {isKk ? "Сынып қосу (оқушы саны, ұл/қыз, топшалар)" : "Добавить класс (количество учеников, мальчики/девочки, подгруппы)"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleAddClass} className="space-y-3 text-sm">
            <div className="grid gap-2.5 sm:grid-cols-6">
              <Input
                name="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isKk ? "Мыс. 7А" : "Напр. 7А"}
                required
                disabled={pending}
                className="h-9"
              />
              <select
                name="grade"
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                disabled={pending}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              >
                <option value="">{isKk ? "Сынып / топ" : "Параллель"}</option>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((g) => (
                  <option key={g} value={g}>{g} {isKk ? "сынып" : "кл."}</option>
                ))}
              </select>
              <Input
                name="studentsCount"
                type="number"
                min={0}
                max={60}
                value={studentsCount}
                onChange={(e) => setStudentsCount(e.target.value)}
                placeholder={isKk ? "Барлығы" : "Всего уч."}
                disabled={pending}
                className="h-9"
              />
              <Input
                name="boysCount"
                type="number"
                min={0}
                max={60}
                value={boysCount}
                onChange={(e) => {
                  const v = e.target.value;
                  setBoysCount(v);
                  if (v !== "" && girlsCount !== "") setStudentsCount(String(Number(v) + Number(girlsCount)));
                }}
                placeholder={isKk ? "Ұлдар" : "Мальчики"}
                disabled={pending}
                className="h-9"
              />
              <Input
                name="girlsCount"
                type="number"
                min={0}
                max={60}
                value={girlsCount}
                onChange={(e) => {
                  const v = e.target.value;
                  setGirlsCount(v);
                  if (boysCount !== "" && v !== "") setStudentsCount(String(Number(boysCount) + Number(v)));
                }}
                placeholder={isKk ? "Қыздар" : "Девочки"}
                disabled={pending}
                className="h-9"
              />
              <select
                name="subgroupMode"
                value={subgroupMode}
                onChange={(e) => setSubgroupMode(e.target.value as SubgroupMode)}
                disabled={pending}
                className="h-9 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="none">{isKk ? "Топшасыз" : "Без подгрупп"}</option>
                <option value="numbered">{isKk ? "2 топша (1 / 2)" : "2 подгруппы (1 / 2)"}</option>
                <option value="gender">{isKk ? "Ұлдар / Қыздар" : "Мальчики / Девочки"}</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" size="sm" disabled={pending || !name.trim()}>
                {pending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                {isKk ? "Сынып қосу" : "Добавить класс"}
              </Button>
              {notice.error && <span className="text-xs text-destructive">{notice.error}</span>}
              {notice.info && <span className="text-xs text-emerald-700 dark:text-emerald-300">{notice.info}</span>}
            </div>
          </form>
        </CardContent>
      </Card>

      {data.classes.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Добавьте первый класс выше, загрузите список в разделе{" "}
            <Link href="/school/students" className="font-semibold text-primary underline">
              Ученики
            </Link>{" "}
            либо откройте{" "}
            <Link href="/gradebook" className="font-semibold text-primary underline">
              Электронный журнал
            </Link>
            .
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.classes.map((cls) => {
            const plannedTotal = cls.plannedStudentsCount ?? null;
            const rosterBoys = cls.boysCount ?? 0;
            const rosterGirls = cls.girlsCount ?? 0;
            const plannedBoys = cls.plannedBoysCount ?? null;
            const plannedGirls = cls.plannedGirlsCount ?? null;
            const subgroups = cls.subgroups ?? [];
            const rosterSubgroupCounts = cls.rosterSubgroupCounts ?? {};

            const totalDisplay =
              cls.studentsCount > 0
                ? plannedTotal && plannedTotal !== cls.studentsCount
                  ? `${cls.studentsCount} из ${plannedTotal} уч.`
                  : `${cls.studentsCount} уч.`
                : plannedTotal !== null
                  ? `${plannedTotal} уч. (по плану)`
                  : "0 уч.";
            const boys = rosterBoys > 0 || rosterGirls > 0 ? rosterBoys : plannedBoys;
            const girls = rosterBoys > 0 || rosterGirls > 0 ? rosterGirls : plannedGirls;

            return (
              <Card key={cls.className}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-xl">{cls.className}</CardTitle>
                  <CardDescription className="flex flex-wrap items-center gap-1.5">
                    <Users className="size-3.5" /> {totalDisplay}
                    {(boys !== null || girls !== null) && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[11px]">
                        {isKk ? `Ұл ${boys ?? "—"} · Қыз ${girls ?? "—"}` : `М ${boys ?? "—"} · Д ${girls ?? "—"}`}
                      </span>
                    )}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-muted-foreground">
                  {subgroups.length > 0 && (
                    <div className="flex flex-wrap gap-1 pb-1">
                      {subgroups.map((sg) => {
                        const actualCount = rosterSubgroupCounts[sg.id];
                        const countBadge =
                          actualCount !== undefined
                            ? actualCount
                            : sg.count !== null && sg.count !== undefined
                              ? sg.count
                              : null;
                        return (
                          <Link
                            key={sg.id}
                            href={`/gradebook?class=${encodeURIComponent(cls.className)}&subgroup=${encodeURIComponent(sg.id)}`}
                            className="rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-foreground hover:border-primary/40 hover:text-primary"
                          >
                            {sg.name || formatSubgroupLabel(sg.id, lang)}
                            {countBadge !== null ? ` (${countBadge})` : ""}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Средний балл (ФО 10 б.):</span>
                    <strong className="text-foreground">{cls.avgScore ?? "—"}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Качество знаний (≥7 б.):</span>
                    <strong className="text-foreground">
                      {cls.qualityPercent === null ? "—" : `${cls.qualityPercent}%`}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Посещаемость:</span>
                    <strong className="text-foreground">
                      {cls.attendanceRate === null ? "—" : `${Math.round(cls.attendanceRate * 100)}%`}
                    </strong>
                  </div>
                  <div className="flex gap-3 pt-2">
                    <Link
                      href={`/school/students?class=${encodeURIComponent(cls.className)}`}
                      className="font-semibold text-primary underline"
                    >
                      Состав класса
                    </Link>
                    <Link
                      href={`/gradebook?class=${encodeURIComponent(cls.className)}`}
                      className="font-semibold text-primary underline"
                    >
                      Журнал →
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </main>
  );
}

export function PersonalAttendanceView({ data }: { data: TeacherJournalAnalytics }) {
  const att = data.attendance;
  const pct = att.rate === null ? null : Math.round(att.rate * 100);

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 md:px-6">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="editorial-kicker">Аналитика</p>
          <h1 className="editorial-display mt-1 text-3xl">Посещаемость по журналу</h1>
        </div>
        <Button asChild size="sm">
          <Link href="/gradebook">
            <CalendarCheck className="size-4" /> Отметить УП / НП / Б в журнале
          </Link>
        </Button>
      </header>
      <PersonalModeBanner />

      {att.total === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            В электронном журнале пока нет отметок посещаемости или оценок. Выставьте баллы (1–10) или пропуски (УП, НП, Б) в{" "}
            <Link href="/gradebook" className="font-semibold text-primary underline">
              Электронном журнале
            </Link>
            .
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Card className="p-4">
              <CardDescription>Всего отметок</CardDescription>
              <CardTitle className="text-2xl">{att.total}</CardTitle>
            </Card>
            <Card className="p-4">
              <CardDescription>Присутствовали</CardDescription>
              <CardTitle className="text-2xl text-emerald-600">{att.present}</CardTitle>
            </Card>
            <Card className="p-4">
              <CardDescription>Уважительная (УП)</CardDescription>
              <CardTitle className="text-2xl">{att.excused}</CardTitle>
            </Card>
            <Card className="p-4">
              <CardDescription>Неуважительная (НП)</CardDescription>
              <CardTitle className="text-2xl text-destructive">{att.unexcused}</CardTitle>
            </Card>
            <Card className="p-4">
              <CardDescription>По болезни (Б)</CardDescription>
              <CardTitle className="text-2xl">{att.sick}</CardTitle>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Общая посещаемость уроков</CardTitle>
            </CardHeader>
            <CardContent className="flex items-center gap-4">
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-primary/15">
                <div className="h-full rounded-full bg-primary" style={{ width: `${pct ?? 0}%` }} />
              </div>
              <span className="text-xl font-bold">{pct ?? 0}%</span>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">По классам</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {data.classes
                .filter((c) => c.attendanceRate !== null)
                .map((c) => {
                  const ratePct = Math.round((c.attendanceRate ?? 0) * 100);
                  return (
                    <div key={c.className} className="flex items-center gap-3 text-sm">
                      <span className="w-16 shrink-0 font-semibold">{c.className}</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-primary/10">
                        <div
                          className={`h-full rounded-full ${ratePct < 85 ? "bg-red-400" : "bg-emerald-500"}`}
                          style={{ width: `${ratePct}%` }}
                        />
                      </div>
                      <span className="w-12 shrink-0 text-right text-xs tabular-nums">{ratePct}%</span>
                    </div>
                  );
                })}
            </CardContent>
          </Card>
        </div>
      )}
    </main>
  );
}

export function PersonalReportsView({ data }: { data: TeacherJournalAnalytics }) {
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 md:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div>
          <p className="editorial-kicker">Отчётность педагога</p>
          <h1 className="editorial-display mt-1 text-3xl">Сводный отчёт по успеваемости и посещаемости</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/journal/export?format=docx"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold hover:bg-muted"
          >
            <Download className="size-4" /> Скачать журнал (.docx)
          </a>
          <a
            href="/api/journal/export?format=csv"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold hover:bg-muted"
          >
            <Download className="size-4" /> Экспорт CSV
          </a>
        </div>
      </header>
      <PersonalModeBanner />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Качество знаний по предметам (шкала 10 баллов)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {data.subjects.length === 0 ? (
              <p className="text-muted-foreground">Оценок в электронном журнале пока нет.</p>
            ) : (
              data.subjects.map((sub) => (
                <div key={sub.subject} className="space-y-1">
                  <div className="flex justify-between">
                    <span className="font-medium">{sub.subject}</span>
                    <span className="text-xs text-muted-foreground">
                      Ср. балл {sub.avgScore}/10 · Качество {sub.qualityPercent}% ({sub.entriesCount} оц.)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-primary/10">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${sub.qualityPercent}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Сводка по классам</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {data.classes.length === 0 ? (
              <p className="text-muted-foreground">Классы пока не добавлены.</p>
            ) : (
              data.classes.map((cls) => (
                <div
                  key={cls.className}
                  className="flex items-center justify-between rounded-lg border border-border px-3 py-2"
                >
                  <span className="font-semibold">
                    {cls.className} ({cls.studentsCount} уч.)
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Ср. {cls.avgScore ?? "—"} · Качество {cls.qualityPercent === null ? "—" : `${cls.qualityPercent}%`} · Посещ.{" "}
                    {cls.attendanceRate === null ? "—" : `${Math.round(cls.attendanceRate * 100)}%`}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
