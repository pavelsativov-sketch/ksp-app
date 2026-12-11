"use client";

import { useMemo, useSyncExternalStore } from "react";
import { formatSubgroupLabel } from "@/lib/bilimclass-sync";
import type { JournalEntryView, JournalState } from "@/lib/journal";

export type DateSyncStatus = "synced" | "pending" | "empty";

export interface RollCallStats {
  total: number;
  boys: number;
  girls: number;
  present: number;
  absent: number;
  excused: number;
  unexcused: number;
  sick: number;
  graded: number;
  unmarked: number;
  markedCount: number;
  syncedCount: number;
}

/** Гидрационно-безопасная клиентская дата без синхронного setState в useEffect. */
export function useClientToday(): string {
  return useSyncExternalStore(
    () => () => {},
    () => new Date().toISOString().slice(0, 10),
    () => "",
  );
}

/** Ключ ячейки журнала: ученик × дата. */
export const cellKey = (studentId: string, date: string) => `${studentId}:${date}`;

/** Производные данные журнала для выбранных класса, подгруппы, пола, предмета и дат. */
export function useJournalView({
  state,
  selectedClass,
  selectedSubgroup,
  selectedGender,
  selectedSubject,
  extraDates,
  selectedRollCallDate,
  clientToday,
  lang,
}: {
  state: JournalState;
  selectedClass: string;
  selectedSubgroup: string;
  selectedGender: "" | "M" | "F";
  selectedSubject: string;
  extraDates: string[];
  selectedRollCallDate: string | null;
  clientToday: string;
  lang: "ru" | "kz";
}) {
  // Все отображаемые даты (из записей + сегодняшняя дата при пустом журнале + добавленные учителем)
  const visibleDates = useMemo(() => {
    const fallback = state.dates.length === 0 && clientToday ? [clientToday] : [];
    const set = new Set<string>([...state.dates, ...fallback, ...extraDates]);
    return Array.from(set).sort();
  }, [state.dates, extraDates, clientToday]);

  const activeRollCallDate = useMemo(() => {
    if (selectedRollCallDate && visibleDates.includes(selectedRollCallDate)) {
      return selectedRollCallDate;
    }
    return visibleDates[visibleDates.length - 1] ?? clientToday;
  }, [selectedRollCallDate, visibleDates, clientToday]);

  const entryMap = useMemo(() => {
    const map = new Map<string, JournalEntryView>();
    for (const e of state.entries) {
      if (!selectedSubject || e.subject === selectedSubject) {
        map.set(cellKey(e.studentId, e.date), e);
      }
    }
    return map;
  }, [state.entries, selectedSubject]);

  const activeClassMeta = selectedClass ? state.classMeta?.[selectedClass] ?? null : null;

  const availableSubgroups = useMemo(() => {
    const map = new Map<string, string>();
    if (activeClassMeta) {
      for (const sg of activeClassMeta.subgroups) {
        map.set(sg.id, sg.name);
      }
    }
    for (const s of state.students) {
      if (selectedClass && s.className !== selectedClass) continue;
      if (s.subgroup && !map.has(s.subgroup)) {
        map.set(s.subgroup, formatSubgroupLabel(s.subgroup, lang) || s.subgroup);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [activeClassMeta, state.students, selectedClass, lang]);

  const classStudents = useMemo(() => {
    if (!selectedClass) return state.students;
    return state.students.filter((s) => s.className === selectedClass);
  }, [state.students, selectedClass]);

  const visibleStudents = useMemo(() => {
    return classStudents.filter((s) => {
      if (selectedSubgroup && s.subgroup !== selectedSubgroup) return false;
      if (selectedGender && s.gender !== selectedGender) return false;
      return true;
    });
  }, [classStudents, selectedSubgroup, selectedGender]);

  // Сводка по видимым ученикам и активной дате переклички
  const rollCallStats = useMemo<RollCallStats>(() => {
    let boys = 0;
    let girls = 0;
    let present = 0;
    let excused = 0;
    let unexcused = 0;
    let sick = 0;
    let graded = 0;
    let unmarked = 0;
    let syncedCount = 0;
    let markedCount = 0;

    for (const st of visibleStudents) {
      if (st.gender === "M") boys += 1;
      else if (st.gender === "F") girls += 1;
      const entry = activeRollCallDate ? entryMap.get(cellKey(st.id, activeRollCallDate)) : undefined;
      if (!entry || (entry.score === null && entry.attendance === null)) {
        unmarked += 1;
        continue;
      }
      markedCount += 1;
      if (entry.bilimclassSyncedAt) syncedCount += 1;
      if (entry.score !== null) {
        present += 1;
        graded += 1;
      } else if (entry.attendance === "present") {
        present += 1;
      } else if (entry.attendance === "excused") {
        excused += 1;
      } else if (entry.attendance === "unexcused") {
        unexcused += 1;
      } else if (entry.attendance === "sick") {
        sick += 1;
      }
    }
    return {
      total: visibleStudents.length,
      boys,
      girls,
      present,
      absent: excused + unexcused + sick,
      excused,
      unexcused,
      sick,
      graded,
      unmarked,
      markedCount,
      syncedCount,
    };
  }, [visibleStudents, entryMap, activeRollCallDate]);

  // Статус синхронизации с BilimClass по каждой колонке-дате
  const dateSyncStatus = useMemo(() => {
    const status = new Map<string, DateSyncStatus>();
    for (const d of visibleDates) {
      let marked = 0;
      let synced = 0;
      for (const st of visibleStudents) {
        const e = entryMap.get(cellKey(st.id, d));
        if (e && (e.score !== null || e.attendance !== null)) {
          marked += 1;
          if (e.bilimclassSyncedAt) synced += 1;
        }
      }
      if (marked === 0) status.set(d, "empty");
      else if (synced === marked) status.set(d, "synced");
      else status.set(d, "pending");
    }
    return status;
  }, [visibleDates, visibleStudents, entryMap]);

  const activeSubgroupLabel = useMemo(() => {
    if (!selectedSubgroup) return null;
    const found = availableSubgroups.find((sg) => sg.id === selectedSubgroup);
    return found?.name ?? (formatSubgroupLabel(selectedSubgroup, lang) || selectedSubgroup);
  }, [selectedSubgroup, availableSubgroups, lang]);

  return {
    visibleDates,
    activeRollCallDate,
    entryMap,
    activeClassMeta,
    availableSubgroups,
    classStudents,
    visibleStudents,
    rollCallStats,
    dateSyncStatus,
    activeSubgroupLabel,
  };
}
