"use client";

import { Check, X } from "lucide-react";
import type { AttendanceStatus, JournalEntryView } from "@/lib/journal";
import type { JournalCopy } from "./journal-copy";

export type CellPatch = { score: number | null; attendance: AttendanceStatus | null };

const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

const ABSENCE_BUTTONS: Array<{ status: Exclude<AttendanceStatus, "present">; label: "excused" | "unexcused" | "sick"; className: string }> = [
  {
    status: "excused",
    label: "excused",
    className: "border-sky-500/30 bg-sky-500/10 text-sky-700 hover:bg-sky-500/20 dark:text-sky-300",
  },
  {
    status: "unexcused",
    label: "unexcused",
    className: "border-red-500/30 bg-red-500/10 text-red-700 hover:bg-red-500/20 dark:text-red-300",
  },
  {
    status: "sick",
    label: "sick",
    className: "border-amber-500/30 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300",
  },
];

/** Всплывающая панель ячейки: балл 1–10, посещаемость или очистка. */
export function JournalCellEditor({
  L,
  entry,
  onPick,
  onClose,
}: {
  L: JournalCopy;
  entry: JournalEntryView | undefined;
  onPick: (patch: CellPatch) => void;
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-label={L.cellScoreLabel}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className="absolute left-1/2 top-10 z-30 w-64 -translate-x-1/2 rounded-xl border border-border bg-surface p-3 text-left shadow-xl"
    >
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[11px] font-semibold text-muted-foreground">{L.cellScoreLabel}</span>
        <button
          type="button"
          aria-label={L.cancel}
          title={L.cancel}
          onClick={onClose}
          className="text-muted-foreground hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-5 gap-1">
        {SCORES.map((num) => (
          <button
            key={num}
            type="button"
            onClick={() => onPick({ score: num, attendance: null })}
            aria-pressed={entry?.score === num}
            className={`h-8 rounded-md border text-xs font-bold transition-colors ${
              entry?.score === num
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background hover:bg-muted"
            }`}
          >
            {num}
          </button>
        ))}
      </div>

      <p className="mb-1 mt-2.5 text-[11px] font-semibold text-muted-foreground">{L.cellAttendanceLabel}</p>
      <div className="grid gap-1">
        <button
          type="button"
          onClick={() => onPick({ score: null, attendance: "present" })}
          aria-pressed={entry?.attendance === "present"}
          className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-left text-xs font-medium transition-colors ${
            entry?.attendance === "present"
              ? "border-emerald-600 bg-emerald-500/20 text-emerald-800 dark:text-emerald-200"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
          }`}
        >
          <Check className="size-3.5" />
          {L.presentBtn}
        </button>
        {ABSENCE_BUTTONS.map((b) => (
          <button
            key={b.status}
            type="button"
            onClick={() => onPick({ score: null, attendance: b.status })}
            aria-pressed={entry?.attendance === b.status}
            className={`rounded-md border px-2.5 py-1 text-left text-xs font-medium ${b.className}`}
          >
            {L[b.label]}
          </button>
        ))}
      </div>

      {(entry?.score || entry?.attendance) && (
        <button
          type="button"
          onClick={() => onPick({ score: null, attendance: null })}
          className="mt-2 w-full rounded-md border border-border py-1 text-center text-[11px] text-muted-foreground hover:bg-muted"
        >
          {L.clearCell}
        </button>
      )}
    </div>
  );
}
