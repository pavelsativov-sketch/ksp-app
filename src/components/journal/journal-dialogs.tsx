"use client";

import { useRef } from "react";
import { FileUp, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { HomeworkAssignmentOption } from "@/lib/journal";
import type { JournalCopy } from "./journal-copy";

export type NewGenderMode = "auto" | "" | "M" | "F";

const FIELD_LABEL = "text-xs font-medium text-muted-foreground";

function PanelHeader({ title, closeLabel, onClose, id }: { title: string; closeLabel: string; onClose: () => void; id: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h3 id={id} className="text-sm font-bold">{title}</h3>
      <Button type="button" size="sm" variant="ghost" aria-label={closeLabel} title={closeLabel} onClick={onClose}>
        <X className="size-4" />
      </Button>
    </div>
  );
}

/** Панель ручного ввода учеников (списком или из файла). */
export function AddStudentsPanel({
  L,
  locale,
  classes,
  loading,
  className,
  onClassNameChange,
  genderMode,
  onGenderModeChange,
  subgroup,
  onSubgroupChange,
  names,
  onNamesChange,
  onFile,
  onSave,
  onClose,
}: {
  L: JournalCopy;
  locale: "ru" | "kk";
  classes: string[];
  loading: boolean;
  className: string;
  onClassNameChange: (v: string) => void;
  genderMode: NewGenderMode;
  onGenderModeChange: (v: NewGenderMode) => void;
  subgroup: string;
  onSubgroupChange: (v: string) => void;
  names: string;
  onNamesChange: (v: string) => void;
  onFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSave: () => void;
  onClose: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const kk = locale === "kk";
  return (
    <section aria-labelledby="journal-add-title" className="space-y-3 rounded-xl border border-primary/30 bg-muted/40 p-4">
      <PanelHeader id="journal-add-title" title={L.modalAddTitle} closeLabel={L.cancel} onClose={onClose} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-2.5">
          <div>
            <label htmlFor="journal-add-class" className={FIELD_LABEL}>{L.modalClassLabel}</label>
            <Input
              id="journal-add-class"
              list="journal-classes-datalist"
              value={className}
              onChange={(e) => onClassNameChange(e.target.value)}
              placeholder="5А"
              className="mt-1"
            />
            <datalist id="journal-classes-datalist">
              {classes.map((cls) => (
                <option key={cls} value={cls} />
              ))}
            </datalist>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="journal-add-gender" className={FIELD_LABEL}>{L.genderFilter}</label>
              <select
                id="journal-add-gender"
                value={genderMode}
                onChange={(e) => onGenderModeChange(e.target.value as NewGenderMode)}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="auto">{kk ? "Авто (АТЖ)" : "Авто по ФИО"}</option>
                <option value="">{kk ? "Көрсетпеу" : "Не указывать"}</option>
                <option value="M">{L.boys}</option>
                <option value="F">{L.girls}</option>
              </select>
            </div>
            <div>
              <label htmlFor="journal-add-subgroup" className={FIELD_LABEL}>{L.subgroupFilter}</label>
              <select
                id="journal-add-subgroup"
                value={subgroup}
                onChange={(e) => onSubgroupChange(e.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="">{kk ? "Топшасыз" : "Без п/гр"}</option>
                <option value="1">{kk ? "1-топша" : "1 подгруппа"}</option>
                <option value="2">{kk ? "2-топша" : "2 подгруппа"}</option>
                <option value="boys">{L.boys}</option>
                <option value="girls">{L.girls}</option>
              </select>
            </div>
          </div>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="journal-add-names" className={FIELD_LABEL}>{L.modalNamesLabel}</label>
          <Textarea
            id="journal-add-names"
            rows={5}
            value={names}
            onChange={(e) => onNamesChange(e.target.value)}
            placeholder={L.modalNamesPlaceholder}
            className="mt-1 text-sm"
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <input ref={fileRef} type="file" accept=".xlsx,.docx,.csv,.tsv,.txt" className="hidden" onChange={onFile} />
          <Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => fileRef.current?.click()}>
            <FileUp className="size-4" />
            {kk ? "Файлдан жүктеу (.xlsx, .docx, .csv)" : "Загрузить из файла (.xlsx, .docx, .csv)"}
          </Button>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            {L.cancel}
          </Button>
          <Button type="button" size="sm" onClick={onSave} disabled={loading}>
            {loading && <Loader2 className="size-4 animate-spin" />}
            {L.saveStudents}
          </Button>
        </div>
      </div>
    </section>
  );
}

/** Панель переноса баллов выполненного ДЗ в журнал. */
export function ImportHomeworkPanel({
  L,
  assignments,
  loading,
  assignmentId,
  onAssignmentChange,
  date,
  onDateChange,
  onImport,
  onClose,
}: {
  L: JournalCopy;
  assignments: HomeworkAssignmentOption[];
  loading: boolean;
  assignmentId: string;
  onAssignmentChange: (id: string) => void;
  date: string;
  onDateChange: (v: string) => void;
  onImport: () => void;
  onClose: () => void;
}) {
  return (
    <section aria-labelledby="journal-import-title" className="space-y-3 rounded-xl border border-primary/30 bg-muted/40 p-4">
      <PanelHeader id="journal-import-title" title={L.importModalTitle} closeLabel={L.close} onClose={onClose} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label htmlFor="journal-import-assignment" className={FIELD_LABEL}>{L.selectAssignment}</label>
          <select
            id="journal-import-assignment"
            value={assignmentId}
            onChange={(e) => onAssignmentChange(e.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-3 text-sm"
          >
            {assignments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} ({a.className} · {a.subject} · {L.answersCount}: {a.attemptsCount})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="journal-import-date" className={FIELD_LABEL}>{L.importTargetDate}</label>
          <input
            id="journal-import-date"
            type="date"
            value={date}
            onChange={(e) => onDateChange(e.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm"
          />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          {L.cancel}
        </Button>
        <Button type="button" size="sm" onClick={onImport} disabled={loading}>
          {loading && <Loader2 className="size-4 animate-spin" />}
          {L.runImport}
        </Button>
      </div>
    </section>
  );
}
