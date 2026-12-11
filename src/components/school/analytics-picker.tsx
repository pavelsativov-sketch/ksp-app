"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { BarChart3, Loader2 } from "lucide-react";
import {
  analyticsClassesAction,
  analyticsStudentsAction,
  iomPrefillAction,
  sorWorksAction,
} from "@/app/school/analytics-actions";
import { currentSchoolQuarter, schoolQuarterRange, type SchoolQuarter } from "@/lib/school/period";
import type { SorWork } from "@/lib/school/analytics-prefill";

type ClassFacet = { className: string; subjects: string[] };
const select = "mt-1 h-9 w-full min-w-0 rounded-lg border border-border bg-background px-2.5 text-sm";

/** Классы и предметы учителя из аналитики; общий для обоих пикеров. */
function useClassFacets(isKk: boolean) {
  const [classes, setClasses] = useState<ClassFacet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void analyticsClassesAction().then((res) => {
      if (!alive) return;
      if ("error" in res) setError(res.error);
      else setClasses(res.classes);
    }).catch(() => alive && setError(isKk ? "Талдау деректерін жүктеу мүмкін болмады." : "Не удалось загрузить данные аналитики."));
    return () => { alive = false; };
  }, [isKk]);
  return { classes, error };
}

function Shell({ isKk, title, children }: { isKk: boolean; title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/5 p-3 text-xs">
      <p className="flex items-center gap-1.5 font-semibold text-primary">
        <BarChart3 aria-hidden="true" className="size-3.5" /> {title}
      </p>
      {children}
      <p className="text-[11px] text-muted-foreground">
        {isKk ? "ЖИ-ге оқушылардың аты-жөні жіберілмейді: тек баллдар мен тақырыптар." : "Имена учеников к ИИ не отправляются: только баллы и темы."}
      </p>
    </div>
  );
}

function ClassSubject({ isKk, classes, className, subject, onClass, onSubject }: {
  isKk: boolean; classes: ClassFacet[]; className: string; subject: string;
  onClass: (v: string) => void; onSubject: (v: string) => void;
}) {
  const subjects = classes.find((c) => c.className === className)?.subjects ?? [];
  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="min-w-0 font-semibold text-muted-foreground">
        {isKk ? "Сынып" : "Класс"}
        <select className={select} value={className} onChange={(e) => onClass(e.target.value)}>
          <option value="">—</option>
          {classes.map((c) => <option key={c.className} value={c.className}>{c.className}</option>)}
        </select>
      </label>
      <label className="min-w-0 font-semibold text-muted-foreground">
        {isKk ? "Пән" : "Предмет"}
        <select className={select} value={subject} onChange={(e) => onSubject(e.target.value)} disabled={!className}>
          <option value="">—</option>
          {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
    </div>
  );
}

function EmptyAnalytics({ isKk }: { isKk: boolean }) {
  return (
    <p className="text-muted-foreground">
      {isKk ? "Талдауда әзірге нәтиже жоқ. " : "В аналитике пока нет результатов. "}
      <Link href="/analytics" className="font-semibold text-primary underline">{isKk ? "Нәтижелерді жүктеу" : "Загрузить результаты"}</Link>
      {isKk ? " немесе төменде қолмен толтырыңыз." : " или заполните вручную ниже."}
    </p>
  );
}

/** ИОМ: класс → ученик → пробелы из аналитики (слабые темы, корни, динамика). */
export function AnalyticsStudentPicker({ isKk, onApply }: {
  isKk: boolean;
  onApply: (v: { studentName: string; className: string; subject: string; gaps: string; track: "gaps" | "gifted" }) => void;
}) {
  const { classes, error } = useClassFacets(isKk);
  const [className, setClassName] = useState("");
  const [subject, setSubject] = useState("");
  const [students, setStudents] = useState<{ key: string; name: string; overall: number | null }[]>([]);
  const [studentKey, setStudentKey] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function pickSubject(value: string) {
    setSubject(value);
    setStudents([]);
    setStudentKey("");
    if (!value) return;
    start(async () => {
      const res = await analyticsStudentsAction(className, value);
      if ("error" in res) setNotice(res.error);
      else setStudents(res.students);
    });
  }

  function apply() {
    const student = students.find((s) => s.key === studentKey);
    if (!student) return;
    start(async () => {
      const res = await iomPrefillAction(className, subject, student.key);
      if ("error" in res) { setNotice(res.error); return; }
      onApply({ studentName: student.name, className, subject, gaps: res.gaps, track: res.track });
      setNotice(isKk ? "Пробелдер талдаудан толтырылды — тексеріп, қажет болса түзетіңіз." : "Пробелы заполнены из аналитики — проверьте и при необходимости поправьте.");
    });
  }

  return (
    <Shell isKk={isKk} title={isKk ? "Талдаудан оқушыны алу" : "Взять ученика из аналитики"}>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {!error && classes === null && <p className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> {isKk ? "Жүктелуде…" : "Загрузка…"}</p>}
      {classes?.length === 0 && <EmptyAnalytics isKk={isKk} />}
      {classes && classes.length > 0 && (
        <>
          <ClassSubject isKk={isKk} classes={classes} className={className} subject={subject}
            onClass={(v) => { setClassName(v); pickSubject(""); }} onSubject={pickSubject} />
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 font-semibold text-muted-foreground">
              {isKk ? "Оқушы" : "Ученик"}
              <select className={select} value={studentKey} onChange={(e) => setStudentKey(e.target.value)} disabled={!students.length}>
                <option value="">—</option>
                {students.map((s) => (
                  <option key={s.key} value={s.key}>{s.name}{s.overall === null ? "" : ` · ${s.overall}%`}</option>
                ))}
              </select>
            </label>
            <button type="button" onClick={apply} disabled={!studentKey || pending}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 font-semibold text-primary-foreground disabled:opacity-50">
              {pending && <Loader2 className="size-3.5 animate-spin" />} {isKk ? "Толтыру" : "Заполнить"}
            </button>
          </div>
        </>
      )}
      {notice && <p role="status" className="text-muted-foreground">{notice}</p>}
    </Shell>
  );
}

/** Анализ СОР/СОЧ: класс + предмет + четверть → работа из аналитики → баллы без ручного ввода. */
export function AnalyticsSorPicker({ isKk, onApply }: {
  isKk: boolean;
  onApply: (v: { className: string; subject: string; quarter: SchoolQuarter; work: SorWork }) => void;
}) {
  const { classes, error } = useClassFacets(isKk);
  const [className, setClassName] = useState("");
  const [subject, setSubject] = useState("");
  const [quarter, setQuarter] = useState<SchoolQuarter>(() => currentSchoolQuarter());
  const [works, setWorks] = useState<SorWork[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function load(nextClass: string, nextSubject: string, nextQuarter: SchoolQuarter) {
    setWorks(null);
    if (!nextClass || !nextSubject) return;
    const { from, to } = schoolQuarterRange(nextQuarter);
    start(async () => {
      const res = await sorWorksAction(nextClass, nextSubject, from, to);
      if ("error" in res) setNotice(res.error);
      else setWorks(res.works);
    });
  }

  const kindLabel = (w: SorWork) =>
    w.kind === "all" ? (isKk ? "Кезеңдегі орташа нәтиже" : "Средний результат за период") : w.kind === "soch" ? (isKk ? "ТЖБ" : "СОЧ") : (isKk ? "БЖБ" : "СОР");

  return (
    <Shell isKk={isKk} title={isKk ? "Нәтижелерді талдаудан алу" : "Взять результаты из аналитики"}>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {!error && classes === null && <p className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> {isKk ? "Жүктелуде…" : "Загрузка…"}</p>}
      {classes?.length === 0 && <EmptyAnalytics isKk={isKk} />}
      {classes && classes.length > 0 && (
        <>
          <ClassSubject isKk={isKk} classes={classes} className={className} subject={subject}
            onClass={(v) => { setClassName(v); setSubject(""); setWorks(null); }}
            onSubject={(v) => { setSubject(v); load(className, v, quarter); }} />
          <label className="block font-semibold text-muted-foreground">
            {isKk ? "Тоқсан" : "Четверть"}
            <select className={select} value={quarter} onChange={(e) => { const q = Number(e.target.value) as SchoolQuarter; setQuarter(q); load(className, subject, q); }}>
              {[1, 2, 3, 4].map((q) => <option key={q} value={q}>{isKk ? `${q}-тоқсан` : `${q} четверть`}</option>)}
            </select>
          </label>
          {pending && <p className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> {isKk ? "Жүктелуде…" : "Загрузка…"}</p>}
          {works?.length === 0 && <p className="text-muted-foreground">{isKk ? "Бұл тоқсанда нәтиже жоқ." : "За эту четверть результатов нет."}</p>}
          {works && works.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {works.map((w) => (
                <button key={w.id} type="button"
                  onClick={() => { onApply({ className, subject, quarter, work: w }); setNotice(isKk ? `${w.scores.length} оқушының балы жүктелді.` : `Подставлены баллы ${w.scores.length} учеников.`); }}
                  className="max-w-full rounded-lg border border-border bg-background px-2.5 py-1 text-left transition-colors hover:border-primary hover:bg-primary/5">
                  <span className="font-semibold">{kindLabel(w)}</span>
                  {w.topic && <span> · {w.topic}</span>}
                  <span className="text-muted-foreground"> · {w.date} · {w.scores.length} {isKk ? "оқушы" : "уч."}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {notice && <p role="status" className="text-muted-foreground">{notice}</p>}
    </Shell>
  );
}
