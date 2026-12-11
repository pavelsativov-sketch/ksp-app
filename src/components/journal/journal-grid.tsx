"use client";

import Link from "next/link";
import { CheckCircle2, Globe, Loader2, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatGenderShort, type StudentGender } from "@/lib/bilimclass-sync";
import type { JournalClassMeta, JournalEntryView, JournalStudentView } from "@/lib/journal";
import { JournalCellEditor, type CellPatch } from "./journal-cell-editor";
import type { JournalCopy } from "./journal-copy";
import { cellKey, type DateSyncStatus } from "./use-journal-view";

const ddMm = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}`;

function cellBadge(L: JournalCopy, entry: JournalEntryView | undefined): { text: string; className: string } {
  if (entry?.score !== null && entry?.score !== undefined) {
    return {
      text: String(entry.score),
      className:
        entry.score >= 8
          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold"
          : entry.score >= 5
            ? "bg-blue-500/15 text-blue-700 dark:text-blue-300 font-bold"
            : "bg-rose-500/15 text-rose-700 dark:text-rose-300 font-bold",
    };
  }
  if (entry?.attendance === "present") {
    return { text: L.codeMap.present, className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold" };
  }
  if (entry?.attendance) {
    return {
      text: L.codeMap[entry.attendance],
      className:
        entry.attendance === "excused"
          ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold"
          : entry.attendance === "sick"
            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold"
            : "bg-red-500/20 text-red-700 dark:text-red-300 font-semibold",
    };
  }
  return { text: "·", className: "text-muted-foreground/40 hover:bg-primary/10" };
}

export interface JournalGridProps {
  L: JournalCopy;
  locale: "ru" | "kk";
  lang: "ru" | "kz";
  students: JournalStudentView[];
  dates: string[];
  activeDate: string;
  dateSyncStatus: Map<string, DateSyncStatus>;
  entryMap: Map<string, JournalEntryView>;
  activeCell: { studentId: string; date: string } | null;
  savingCell: string | null;
  updatingStudentId: string | null;
  loading: boolean;
  onSelectDate: (date: string) => void;
  onOpenBilim: (date: string) => void;
  onToggleCell: (cell: { studentId: string; date: string } | null) => void;
  onCellAction: (studentId: string, date: string, patch: CellPatch) => void;
  onQuickUpdate: (studentId: string, patch: { gender?: StudentGender; subgroup?: string | null }) => void;
  onDelete: (student: JournalStudentView) => void;
}

/** Таблица журнала: прокручивается внутри своего контейнера, ФИО закреплено слева. */
export function JournalGrid(props: JournalGridProps) {
  const { L, students, dates, loading } = props;
  return (
    <div
      aria-busy={loading}
      className={`max-w-full overflow-x-auto overscroll-x-contain rounded-xl border border-border transition-opacity ${loading ? "opacity-70" : ""}`}
    >
      <table className="w-full min-w-[820px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/60 text-xs">
            <th scope="col" className="w-10 p-2.5 text-center">#</th>
            <th scope="col" className="sticky left-0 z-20 min-w-[220px] bg-muted p-2.5 sm:min-w-[260px]">{L.colStudent}</th>
            <th scope="col" className="w-20 p-2.5">{L.colClass}</th>
            {dates.map((d) => (
              <DateHeader key={d} {...props} date={d} />
            ))}
            <th scope="col" className="w-20 p-2.5 text-center">{L.colAvg}</th>
            <th scope="col" className="w-20 p-2.5 text-center">{L.colQuality}</th>
            <th scope="col" className="w-36 p-2.5 text-center">{L.colAbsences}</th>
            <th scope="col" className="w-10 p-2 text-center"><span className="sr-only">{L.actionsCol}</span></th>
          </tr>
        </thead>
        <tbody>
          {students.map((st, idx) => (
            <StudentRow key={st.id} {...props} student={st} index={idx} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DateHeader({ L, locale, date, activeDate, dateSyncStatus, onSelectDate, onOpenBilim }: JournalGridProps & { date: string }) {
  const syncSt = dateSyncStatus.get(date);
  const isSelectedDate = date === activeDate;
  const kk = locale === "kk";
  return (
    <th
      scope="col"
      className={`min-w-[74px] border-x border-border/60 p-1.5 text-center tabular-nums ${isSelectedDate ? "bg-primary/10" : ""}`}
    >
      <div className="flex flex-col items-center gap-0.5">
        <button
          type="button"
          onClick={() => onSelectDate(date)}
          aria-pressed={isSelectedDate}
          className={`rounded px-1.5 py-0.5 font-semibold transition-colors ${isSelectedDate ? "text-primary" : "hover:text-primary"}`}
          title={kk ? "Осы күнді белгілеу үшін таңдау" : "Выбрать эту дату для быстрой переклички"}
        >
          {ddMm(date)}
        </button>
        <button
          type="button"
          onClick={() => onOpenBilim(date)}
          title={
            syncSt === "synced"
              ? kk
                ? "BilimClass-қа көшірілген (қайта ашу)"
                : "Продублировано в BilimClass (открыть)"
              : kk
                ? "Осы күнді BilimClass-қа көшіру"
                : "Продублировать эту дату в BilimClass"
          }
          className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-medium transition-colors ${
            syncSt === "synced"
              ? "text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300"
              : syncSt === "pending"
                ? "text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
                : "text-muted-foreground/60 hover:bg-muted"
          }`}
        >
          {syncSt === "synced" ? <CheckCircle2 className="size-3" /> : <Globe className="size-3" />} BC
        </button>
      </div>
    </th>
  );
}

function StudentRow(props: JournalGridProps & { student: JournalStudentView; index: number }) {
  const { L, locale, lang, student: st, index, dates, activeDate, entryMap, activeCell, savingCell, updatingStudentId } = props;
  const kk = locale === "kk";
  return (
    <tr className="group border-b border-border last:border-0 hover:bg-muted/25">
      <td className="p-2.5 text-center text-xs text-muted-foreground">{index + 1}</td>
      <th scope="row" className="sticky left-0 z-10 bg-surface p-2.5 text-left font-medium group-hover:bg-muted">
        <div className="flex flex-wrap items-center gap-1.5">
          <Link href={`/gradebook/${encodeURIComponent(st.fullName)}`} className="hover:text-primary hover:underline">
            {st.fullName}
          </Link>
          <button
            type="button"
            disabled={updatingStudentId === st.id}
            onClick={() =>
              props.onQuickUpdate(st.id, { gender: st.gender === "M" ? "F" : st.gender === "F" ? null : "M" })
            }
            title={kk ? "Жынысын ауыстыру (Ұл / Қыз)" : "Переключить пол (М / Ж)"}
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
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
            aria-label={`${L.subgroupFilter}: ${st.fullName}`}
            disabled={updatingStudentId === st.id}
            value={st.subgroup ?? ""}
            onChange={(e) => props.onQuickUpdate(st.id, { subgroup: e.target.value || null })}
            className="h-5 rounded border border-border/70 bg-background px-1 text-[10px] text-muted-foreground"
          >
            <option value="">—</option>
            <option value="1">{L.subgroupShort1}</option>
            <option value="2">{L.subgroupShort2}</option>
            <option value="boys">{L.boys}</option>
            <option value="girls">{L.girls}</option>
          </select>
          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
            {st.source === "homework" ? L.sourceHw : st.source === "school" ? L.sourceSchool : L.sourceManual}
          </span>
        </div>
      </th>
      <td className="p-2.5 text-xs text-muted-foreground">{st.className}</td>

      {dates.map((date) => {
        const key = cellKey(st.id, date);
        const entry = entryMap.get(key);
        const isEditing = activeCell?.studentId === st.id && activeCell?.date === date;
        const badge = cellBadge(L, entry);
        return (
          <td
            key={date}
            className={`relative border-x border-border/50 p-1 text-center ${date === activeDate ? "bg-primary/[0.03]" : ""}`}
          >
            <button
              type="button"
              onClick={() => props.onToggleCell(isEditing ? null : { studentId: st.id, date })}
              aria-expanded={isEditing}
              aria-label={`${st.fullName} — ${ddMm(date)}: ${badge.text}`}
              title={entry?.note || `${st.fullName} — ${date}${entry?.bilimclassSyncedAt ? ` · ${L.syncedHint}` : ""}`}
              className={`relative mx-auto flex h-8 w-11 items-center justify-center rounded-lg text-xs transition-colors ${badge.className}`}
            >
              {savingCell === key ? <Loader2 className="size-3.5 animate-spin" /> : badge.text}
              {entry?.bilimclassSyncedAt && (
                <span aria-hidden="true" className="absolute right-0.5 top-0.5 size-1.5 rounded-full bg-emerald-500" />
              )}
            </button>

            {isEditing && (
              <JournalCellEditor
                L={L}
                entry={entry}
                onPick={(patch) => props.onCellAction(st.id, date, patch)}
                onClose={() => props.onToggleCell(null)}
              />
            )}
          </td>
        );
      })}

      <td className="p-2.5 text-center font-bold tabular-nums">{st.averageScore !== null ? st.averageScore : "—"}</td>
      <td className="p-2.5 text-center tabular-nums text-xs">{st.qualityPercent !== null ? `${st.qualityPercent}%` : "—"}</td>
      <td className="p-2.5 text-center tabular-nums text-xs text-muted-foreground">
        <span title={L.presentBtn} className="text-emerald-600 dark:text-emerald-400">{st.presentCount ?? 0}</span>
        {" / "}
        <span title={L.excused} className="text-sky-600 dark:text-sky-400">{st.excusedCount}</span>
        {" / "}
        <span title={L.unexcused} className="text-red-600 dark:text-red-400">{st.unexcusedCount}</span>
        {" / "}
        <span title={L.sick} className="text-amber-600 dark:text-amber-400">{st.sickCount}</span>
      </td>
      <td className="p-2 text-center">
        <button
          type="button"
          onClick={() => props.onDelete(st)}
          title={L.removeStudentTitle}
          aria-label={`${L.removeStudentTitle}: ${st.fullName}`}
          className="rounded p-1 text-muted-foreground/50 hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 className="size-3.5" />
        </button>
      </td>
    </tr>
  );
}

/** Пустой журнал или пустой результат фильтров. */
export function JournalEmptyState({
  L,
  locale,
  selectedClass,
  classMeta,
  hasFilters,
  onAddStudents,
  onClearFilters,
}: {
  L: JournalCopy;
  locale: "ru" | "kk";
  selectedClass: string;
  classMeta: JournalClassMeta | null;
  hasFilters: boolean;
  onAddStudents: () => void;
  onClearFilters: () => void;
}) {
  const kk = locale === "kk";
  return (
    <div className="rounded-xl border border-dashed border-border px-4 py-12 text-center">
      <UserPlus className="mx-auto mb-3 size-8 text-muted-foreground/50" aria-hidden="true" />
      <p className="font-semibold">
        {selectedClass
          ? kk
            ? `«${selectedClass}» сыныбында оқушылар тізімі әлі толтырылмаған`
            : `В классе «${selectedClass}» список учеников пока не заполнен`
          : L.emptyTitle}
      </p>
      <p className="mx-auto mt-1 max-w-lg text-xs text-muted-foreground">
        {classMeta?.plannedStudentsCount
          ? kk
            ? `Жоспар бойынша ${classMeta.plannedStudentsCount} оқушы. Оқушылардың АТЖ тізімін қосыңыз немесе Excel/Word файлынан жүктеңіз.`
            : `По плану в классе ${classMeta.plannedStudentsCount} уч.${classMeta.plannedBoysCount !== null || classMeta.plannedGirlsCount !== null ? ` (М: ${classMeta.plannedBoysCount ?? "—"}, Д: ${classMeta.plannedGirlsCount ?? "—"})` : ""}. Добавьте ФИО учеников списком или загрузите из Excel/Word.`
          : L.emptyHint}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Button type="button" size="sm" onClick={onAddStudents}>
          <UserPlus className="size-4" /> {L.addStudents}
        </Button>
        {hasFilters && (
          <Button type="button" size="sm" variant="outline" onClick={onClearFilters}>
            {kk ? "Сүзгіні тазарту" : "Сбросить фильтры"}
          </Button>
        )}
      </div>
    </div>
  );
}
