"use client";

import { CalendarPlus, CheckCheck, Download, FileSpreadsheet, Globe, Loader2, Plus, RefreshCw, Split, UploadCloud, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardDescription, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { JournalClassMeta, JournalState } from "@/lib/journal";
import type { JournalCopy } from "./journal-copy";
import type { RollCallStats } from "./use-journal-view";

const SELECT_CLASS = "mt-1 h-9 w-full rounded-lg border border-border bg-background px-3 text-sm sm:w-auto";
const LABEL_CLASS = "block text-xs font-semibold text-muted-foreground";
const ddMm = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}`;

/** Заголовок журнала и основные действия (BilimClass, ученики, ДЗ, экспорт). */
export function JournalActions({
  L,
  locale,
  loading,
  hasStudents,
  hasAssignments,
  exportQuery,
  onBilim,
  onToggleAdd,
  onToggleImport,
  onSyncRoster,
}: {
  L: JournalCopy;
  locale: "ru" | "kk";
  loading: boolean;
  hasStudents: boolean;
  hasAssignments: boolean;
  exportQuery: string;
  onBilim: () => void;
  onToggleAdd: () => void;
  onToggleImport: () => void;
  onSyncRoster: () => void;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <CardTitle role="heading" aria-level={2} className="editorial-display text-2xl">
          {L.title}
        </CardTitle>
        <CardDescription className="mt-1 max-w-3xl text-xs leading-relaxed">{L.subtitle}</CardDescription>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          onClick={onBilim}
          disabled={!hasStudents}
          title={
            locale === "kk"
              ? "Қатысу белгілері мен бағаларды BilimClass журналына көшіру"
              : "Продублировать отметки посещаемости и оценки (1–10) в BilimClass"
          }
        >
          <Globe className="size-4" /> {L.bilimSync}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onToggleAdd}>
          <UserPlus className="size-4" /> {L.addStudents}
        </Button>
        {hasAssignments && (
          <Button type="button" size="sm" variant="outline" onClick={onToggleImport}>
            <UploadCloud className="size-4" /> {L.importHw}
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" onClick={onSyncRoster} disabled={loading}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          {L.syncHw}
        </Button>
        <Button asChild size="sm" variant="outline">
          <a href={`/api/journal/export?format=csv&${exportQuery}`}>
            <Download className="size-4" /> {L.exportCsv}
          </a>
        </Button>
        <Button asChild size="sm" variant="outline">
          <a href={`/api/journal/export?format=docx&${exportQuery}`}>
            <FileSpreadsheet className="size-4" /> {L.exportDocx}
          </a>
        </Button>
      </div>
    </div>
  );
}

/** Фильтры: класс, подгруппа, пол, предмет и добавление даты. */
export function JournalFilters({
  L,
  locale,
  state,
  selectedClass,
  onClassChange,
  subgroups,
  selectedSubgroup,
  onSubgroupChange,
  selectedGender,
  onGenderChange,
  selectedSubject,
  customSubject,
  onSubjectSelect,
  onSubjectType,
  onCustomSubjectStart,
  onCustomSubjectDone,
  newDate,
  onNewDateChange,
  onAddDate,
}: {
  L: JournalCopy;
  locale: "ru" | "kk";
  state: JournalState;
  selectedClass: string;
  onClassChange: (next: string) => void;
  subgroups: Array<{ id: string; name: string }>;
  selectedSubgroup: string;
  onSubgroupChange: (next: string) => void;
  selectedGender: "" | "M" | "F";
  onGenderChange: (next: "" | "M" | "F") => void;
  selectedSubject: string;
  customSubject: boolean;
  onSubjectSelect: (next: string) => void;
  onSubjectType: (next: string) => void;
  onCustomSubjectStart: () => void;
  onCustomSubjectDone: () => void;
  newDate: string;
  onNewDateChange: (next: string) => void;
  onAddDate: () => void;
}) {
  const addSubjectLabel = locale === "kk" ? "Жаңа пән қосу" : "Добавить новый предмет";
  return (
    <div className="grid grid-cols-2 items-end gap-3 pt-1 sm:flex sm:flex-wrap">
      <div className="min-w-0">
        <label htmlFor="journal-class" className={LABEL_CLASS}>{L.classFilter}</label>
        <select id="journal-class" value={selectedClass} onChange={(e) => onClassChange(e.target.value)} className={SELECT_CLASS}>
          <option value="">{L.allClasses}</option>
          {state.classes.map((cls) => {
            const meta = state.classMeta?.[cls];
            const totalLabel = meta
              ? meta.rosterCount > 0
                ? ` (${meta.rosterCount})`
                : meta.plannedStudentsCount !== null
                  ? ` (${meta.plannedStudentsCount})`
                  : ""
              : "";
            return (
              <option key={cls} value={cls}>
                {cls}
                {totalLabel}
              </option>
            );
          })}
        </select>
      </div>

      {subgroups.length > 0 && (
        <div className="min-w-0">
          <label htmlFor="journal-subgroup" className={LABEL_CLASS}>{L.subgroupFilter}</label>
          <select id="journal-subgroup" value={selectedSubgroup} onChange={(e) => onSubgroupChange(e.target.value)} className={SELECT_CLASS}>
            <option value="">{L.allSubgroups}</option>
            {subgroups.map((sg) => (
              <option key={sg.id} value={sg.id}>
                {sg.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="min-w-0">
        <span id="journal-gender-label" className={LABEL_CLASS}>{L.genderFilter}</span>
        <div
          role="group"
          aria-labelledby="journal-gender-label"
          className="mt-1 flex h-9 w-fit items-center rounded-lg border border-border bg-background p-0.5 text-xs"
        >
          {(["", "M", "F"] as const).map((g) => (
            <button
              key={g || "all"}
              type="button"
              onClick={() => onGenderChange(g)}
              aria-pressed={selectedGender === g}
              className={`h-full rounded-md px-2.5 font-medium transition-colors ${
                selectedGender === g ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {g === "" ? L.allGenders : g === "M" ? L.boys : L.girls}
            </button>
          ))}
        </div>
      </div>

      <div className="col-span-2 min-w-0 sm:col-span-1">
        <label htmlFor="journal-subject" className={LABEL_CLASS}>{L.subjectLabel}</label>
        {!customSubject ? (
          <div className="mt-1 flex items-center gap-1.5">
            <select
              id="journal-subject"
              value={selectedSubject}
              onChange={(e) => onSubjectSelect(e.target.value)}
              className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm sm:flex-none"
            >
              {state.subjects.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
            <Button type="button" size="sm" variant="ghost" onClick={onCustomSubjectStart} aria-label={addSubjectLabel} title={addSubjectLabel}>
              <Plus className="size-4" />
            </Button>
          </div>
        ) : (
          <div className="mt-1 flex items-center gap-1.5">
            <Input
              id="journal-subject"
              value={selectedSubject}
              onChange={(e) => onSubjectType(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") onCustomSubjectDone();
              }}
              placeholder={L.newSubjectPlaceholder}
              className="h-9 min-w-0 flex-1 text-sm sm:w-52 sm:flex-none"
            />
            <Button type="button" size="sm" onClick={onCustomSubjectDone}>
              OK
            </Button>
          </div>
        )}
      </div>

      <div className="col-span-2 flex items-end gap-1.5 sm:col-span-1">
        <div className="min-w-0 flex-1 sm:flex-none">
          <label htmlFor="journal-new-date" className={LABEL_CLASS}>{L.addDate}</label>
          <input
            id="journal-new-date"
            type="date"
            value={newDate}
            onChange={(e) => onNewDateChange(e.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm"
          />
        </div>
        <Button type="button" size="sm" variant="outline" aria-label={L.addDate} title={L.addDate} onClick={onAddDate}>
          <CalendarPlus className="size-4" />
        </Button>
      </div>
    </div>
  );
}

/** Сводка состава класса/подгруппы + быстрая перекличка на активную дату. */
export function JournalSummary({
  L,
  locale,
  loading,
  selectedClass,
  subgroupLabel,
  selectedSubgroup,
  selectedGender,
  classMeta,
  visibleCount,
  classCount,
  stats,
  activeDate,
  onSplit,
  onMarkAllPresent,
}: {
  L: JournalCopy;
  locale: "ru" | "kk";
  loading: boolean;
  selectedClass: string;
  subgroupLabel: string | null;
  selectedSubgroup: string;
  selectedGender: "" | "M" | "F";
  classMeta: JournalClassMeta | null;
  visibleCount: number;
  classCount: number;
  stats: RollCallStats;
  activeDate: string;
  onSplit: (mode: "alphabetical" | "gender" | "balanced") => void;
  onMarkAllPresent: () => void;
}) {
  const kk = locale === "kk";
  const splitBtn = "rounded-md border border-border bg-surface px-2 py-1 font-medium hover:bg-muted disabled:opacity-50";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/35 px-3.5 py-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-live="polite">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <Users className="size-3.5 text-primary" />
          {selectedClass || L.allClasses}
          {subgroupLabel ? ` · ${subgroupLabel}` : ""}:{" "}
          {visibleCount}
          {classMeta?.plannedStudentsCount &&
          !selectedSubgroup &&
          !selectedGender &&
          classMeta.plannedStudentsCount !== visibleCount
            ? ` / ${classMeta.plannedStudentsCount}`
            : ""}{" "}
          {kk ? "оқ." : "уч."}
        </span>
        {(stats.boys > 0 ||
          stats.girls > 0 ||
          (classMeta && (classMeta.plannedBoysCount !== null || classMeta.plannedGirlsCount !== null))) && (
          <span className="rounded-md bg-surface px-2 py-0.5 text-muted-foreground">
            {kk ? "Ұл" : "М"}:{" "}
            <strong className="text-foreground">
              {stats.boys + stats.girls > 0 ? stats.boys : (classMeta?.plannedBoysCount ?? "—")}
            </strong>{" "}
            · {kk ? "Қыз" : "Д"}:{" "}
            <strong className="text-foreground">
              {stats.boys + stats.girls > 0 ? stats.girls : (classMeta?.plannedGirlsCount ?? "—")}
            </strong>
          </span>
        )}
        {activeDate && visibleCount > 0 && (
          <span className="text-muted-foreground">
            {ddMm(activeDate)}:{" "}
            <strong className="text-emerald-700 dark:text-emerald-300">✓ {stats.present}</strong>
            {" · "}
            <strong className="text-rose-700 dark:text-rose-300">
              {kk ? "Жоқ" : "Отсут."}: {stats.absent}
            </strong>
            {" · "}
            <strong className="text-blue-700 dark:text-blue-300">
              {kk ? "Баға" : "Оценок"}: {stats.graded}
            </strong>
            {stats.unmarked > 0 && (
              <span className="ml-1 text-amber-600">
                ({kk ? "белгісіз" : "не отм."}: {stats.unmarked})
              </span>
            )}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {selectedClass && classCount > 1 && (
          <div className="flex flex-wrap items-center gap-1">
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Split className="size-3.5" /> {L.splitSubgroups}
            </span>
            <button type="button" disabled={loading} onClick={() => onSplit("alphabetical")} className={splitBtn}>
              1/2
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => onSplit("balanced")}
              className={splitBtn}
              title={kk ? "Ұлдар мен қыздарды 1/2 топшаға тең бөлу" : "Поровну мальчиков и девочек на 1 и 2 подгруппы"}
            >
              1/2 ({kk ? "тең" : "М+Д"})
            </button>
            <button type="button" disabled={loading} onClick={() => onSplit("gender")} className={splitBtn}>
              {kk ? "Ұл/Қыз" : "М/Д"}
            </button>
          </div>
        )}

        {activeDate && visibleCount > 0 && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loading || stats.unmarked === 0}
            onClick={onMarkAllPresent}
            className="h-7 px-2.5 text-xs"
          >
            <CheckCheck className="size-3.5" />
            {L.markAllPresent} ({ddMm(activeDate)})
          </Button>
        )}
      </div>
    </div>
  );
}
