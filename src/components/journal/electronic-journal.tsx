"use client";

import { useCallback, useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { extractRowsFromOfficeFile, parseStudentsFromRows } from "@/lib/office-table-import";
import { inferStudentGender, type StudentGender } from "@/lib/bilimclass-sync";
import { BilimclassSyncModal } from "@/components/journal/bilimclass-sync-modal";
import type { AttendanceStatus, JournalState, JournalStudentView } from "@/lib/journal";
import { JOURNAL_COPY } from "./journal-copy";
import { AddStudentsPanel, ImportHomeworkPanel, type NewGenderMode } from "./journal-dialogs";
import { JournalEmptyState, JournalGrid } from "./journal-grid";
import { JournalActions, JournalFilters, JournalSummary } from "./journal-toolbar";
import { useClientToday, useJournalView } from "./use-journal-view";

/**
 * Электронный журнал класса: состояние, обращения к /api/journal и сборка частей
 * (шапка и фильтры — journal-toolbar, таблица — journal-grid, панели — journal-dialogs).
 */
export function ElectronicJournal({
  initialState,
  locale = "ru",
  schoolId = null,
  initialClass = "",
  initialSubgroup = "",
  initialSubject = "",
  initialDate = "",
}: {
  initialState: JournalState;
  locale?: "ru" | "kk";
  schoolId?: string | null;
  initialClass?: string;
  initialSubgroup?: string;
  initialSubject?: string;
  initialDate?: string;
}) {
  const L = JOURNAL_COPY[locale];
  const lang: "ru" | "kz" = locale === "kk" ? "kz" : "ru";
  const [state, setState] = useState<JournalState>(initialState);
  const [selectedClass, setSelectedClass] = useState<string>(
    initialClass && initialState.classes.includes(initialClass)
      ? initialClass
      : initialClass || (initialState.classes.length === 1 ? initialState.classes[0]! : ""),
  );
  const [selectedSubgroup, setSelectedSubgroup] = useState<string>(initialSubgroup);
  const [selectedGender, setSelectedGender] = useState<"" | "M" | "F">("");
  const [selectedSubject, setSelectedSubject] = useState<string>(
    initialSubject || initialState.subjects[0] || "Общий предмет",
  );
  const [customSubject, setCustomSubject] = useState(false);
  const [extraDates, setExtraDates] = useState<string[]>(
    initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate) ? [initialDate] : [],
  );
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Ячейка, открытая для выставления балла / посещаемости
  const [activeCell, setActiveCell] = useState<{ studentId: string; date: string } | null>(null);
  const [savingCell, setSavingCell] = useState<string | null>(null);
  const [updatingStudentId, setUpdatingStudentId] = useState<string | null>(null);

  // Панель добавления учеников
  const [showAddModal, setShowAddModal] = useState(false);
  const [newClassInput, setNewClassInput] = useState(
    initialClass || initialState.classes[0] || "5А",
  );
  const [newGenderMode, setNewGenderMode] = useState<NewGenderMode>("auto");
  const [newSubgroupInput, setNewSubgroupInput] = useState("");
  const [newNamesInput, setNewNamesInput] = useState("");

  // Панель импорта результатов ДЗ
  const [showImportModal, setShowImportModal] = useState(false);
  const [importAssignmentId, setImportAssignmentId] = useState(
    initialState.assignments[0]?.id ?? "",
  );
  const [importDateOverride, setImportDate] = useState<string | null>(null);
  const [newDateOverride, setNewDateInput] = useState<string | null>(null);
  const [selectedRollCallDate, setSelectedRollCallDate] = useState<string | null>(
    initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate) ? initialDate : null,
  );

  // Модалка дублирования в BilimClass
  const [bilimModalDate, setBilimModalDate] = useState<string | null>(null);

  const clientToday = useClientToday();
  const newDateInput = newDateOverride ?? clientToday;
  const importDate = importDateOverride ?? clientToday;

  const reload = useCallback(
    async (opts?: { className?: string; subject?: string; sync?: boolean }) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        const cls = opts?.className ?? selectedClass;
        const subj = opts?.subject ?? selectedSubject;
        if (cls) params.set("className", cls);
        if (subj) params.set("subject", subj);
        if (opts?.sync === false) params.set("sync", "0");
        const res = await fetch(`/api/journal?${params.toString()}`, { cache: "no-store" });
        if (!res.ok) return;
        const next = (await res.json()) as JournalState;
        setState(next);
      } finally {
        setLoading(false);
      }
    },
    [selectedClass, selectedSubject],
  );

  const {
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
  } = useJournalView({
    state,
    selectedClass,
    selectedSubgroup,
    selectedGender,
    selectedSubject,
    extraDates,
    selectedRollCallDate,
    clientToday,
    lang,
  });

  async function handleCellAction(
    studentId: string,
    date: string,
    patch: { score: number | null; attendance: AttendanceStatus | null },
  ) {
    const cellKey = `${studentId}:${date}`;
    setSavingCell(cellKey);
    setActiveCell(null);
    setNotice(null);
    try {
      const res = await fetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set-cell",
          studentId,
          subject: selectedSubject || "Общий предмет",
          date,
          score: patch.score,
          attendance: patch.attendance,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || L.errSave);
      }
      await reload({ sync: false });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : L.errSaveCell);
    } finally {
      setSavingCell(null);
    }
  }

  async function handleMarkAllPresent() {
    if (!activeRollCallDate || visibleStudents.length === 0 || loading) return;
    const targetClass = selectedClass || visibleStudents[0]?.className;
    if (!targetClass) return;

    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mark-all-present",
          className: targetClass,
          subject: selectedSubject || "Общий предмет",
          date: activeRollCallDate,
          subgroup: selectedSubgroup || null,
          gender: selectedGender || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        marked?: number;
        alreadyMarked?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || L.errMarkAll);
      await reload({ sync: false });
      const ddMm = `${activeRollCallDate.slice(8, 10)}.${activeRollCallDate.slice(5, 7)}`;
      setNotice(
        locale === "kk"
          ? `${ddMm} күніне қатысты деп белгіленді: ${data.marked ?? 0} оқушы`
          : `На ${ddMm} отмечено присутствующими: ${data.marked ?? 0} уч. (ранее отмеченные оценки и пропуски сохранены)`,
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : L.errMarkAllGeneric);
      setLoading(false);
    }
  }

  async function handleQuickUpdateStudent(
    studentId: string,
    patch: { gender?: StudentGender; subgroup?: string | null },
  ) {
    setUpdatingStudentId(studentId);
    setNotice(null);
    try {
      const res = await fetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update-student", studentId, ...patch }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || L.errUpdateStudent);
      }
      await reload({ sync: false });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : L.errUpdate);
    } finally {
      setUpdatingStudentId(null);
    }
  }

  async function handleSplitSubgroups(mode: "alphabetical" | "gender" | "balanced") {
    if (!selectedClass || loading) return;
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "split-subgroups", className: selectedClass, mode }),
      });
      const data = (await res.json().catch(() => ({}))) as { updated?: number; error?: string };
      if (!res.ok) throw new Error(data.error || L.errSplit);
      setSelectedSubgroup("");
      await reload({ className: selectedClass, sync: false });
      setNotice(
        locale === "kk"
          ? `«${selectedClass}» сыныбы топшаларға бөлінді (${data.updated ?? 0} оқ.)`
          : `Класс «${selectedClass}» разделён на подгруппы (${data.updated ?? 0} уч.)`,
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : L.errSplitGeneric);
      setLoading(false);
    }
  }

  async function handleRosterFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setLoading(true);
    setNotice(null);
    try {
      const rows = await extractRowsFromOfficeFile(file, file.name);
      const parsed = parseStudentsFromRows(rows, newClassInput.trim() || selectedClass || "5А");
      if (parsed.length === 0) {
        throw new Error(
          locale === "kk"
            ? "Файлдан оқушылардың аты-жөні табылмады"
            : "В файле не найдено ни одного ФИО ученика",
        );
      }
      const grouped = new Map<
        string,
        Array<{ fullName: string; gender?: StudentGender; subgroup?: string | null }>
      >();
      for (const item of parsed) {
        const list = grouped.get(item.className) ?? [];
        list.push({
          fullName: item.fullName,
          gender: item.gender ?? inferStudentGender(item.fullName),
          subgroup: item.subgroup ?? (newSubgroupInput || null),
        });
        grouped.set(item.className, list);
      }

      let totalAdded = 0;
      let firstClass = "";
      for (const [cls, items] of grouped.entries()) {
        if (!firstClass) firstClass = cls;
        for (let offset = 0; offset < items.length; offset += 80) {
          const chunk = items.slice(offset, offset + 80);
          const res = await fetch("/api/journal", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "add-students",
              className: cls,
              students: chunk,
            }),
          });
          const data = (await res.json().catch(() => ({}))) as { added?: number; error?: string };
          if (!res.ok) throw new Error(data.error || L.errRosterImport);
          totalAdded += data.added ?? 0;
        }
      }

      setShowAddModal(false);
      if (firstClass && grouped.size === 1) {
        setSelectedClass(firstClass);
        await reload({ className: firstClass, sync: false });
      } else {
        await reload({ sync: false });
      }
      setNotice(
        locale === "kk"
          ? `«${file.name}» файлынан қосылған жаңа оқушылар: ${totalAdded} (танылды: ${parsed.length})`
          : `Из файла «${file.name}» добавлено новых учеников: ${totalAdded} (распознано: ${parsed.length})`,
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : L.errFile);
      setLoading(false);
    }
  }

  async function handleAddStudents() {
    const names = newNamesInput
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
    if (!newClassInput.trim() || names.length === 0) return;

    setLoading(true);
    setNotice(null);
    try {
      const students = names.map((fullName) => ({
        fullName,
        gender:
          newGenderMode === "auto"
            ? inferStudentGender(fullName)
            : newGenderMode === "M" || newGenderMode === "F"
              ? newGenderMode
              : null,
        subgroup: newSubgroupInput || null,
      }));
      const res = await fetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add-students",
          className: newClassInput.trim(),
          students,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { added?: number; error?: string };
      if (!res.ok) throw new Error(data.error || L.errAdd);
      setNewNamesInput("");
      setShowAddModal(false);
      setSelectedClass(newClassInput.trim());
      await reload({ className: newClassInput.trim(), sync: false });
      setNotice(
        locale === "kk"
          ? `Қосылған жаңа оқушылар: ${data.added ?? 0}`
          : `Добавлено новых учеников в журнал: ${data.added ?? 0}`,
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : L.errAddGeneric);
      setLoading(false);
    }
  }

  async function handleSyncRoster() {
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync-roster" }),
      });
      const data = (await res.json().catch(() => ({}))) as { added?: number; error?: string };
      if (!res.ok) throw new Error(data.error || L.errSync);
      await reload({ sync: false });
      setNotice(
        locale === "kk"
          ? `Орындалған ҮТ бойынша жаңа оқушылар қосылды: ${data.added ?? 0}`
          : `Синхронизация завершена. Новых учеников из выполненных ДЗ: ${data.added ?? 0}`,
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : L.errSync);
      setLoading(false);
    }
  }

  async function handleImportHomework() {
    if (!importAssignmentId) return;
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "import-assignment",
          assignmentId: importAssignmentId,
          className: selectedClass || undefined,
          subject: selectedSubject || undefined,
          date: importDate || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        imported?: number;
        subject?: string;
        date?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || L.errImportHw);
      setShowImportModal(false);
      if (data.subject) setSelectedSubject(data.subject);
      if (data.date && !extraDates.includes(data.date)) {
        setExtraDates((prev) => [...prev, data.date!]);
      }
      await reload({ subject: data.subject ?? selectedSubject, sync: false });
      setNotice(
        locale === "kk"
          ? `Журналға 10 балдық шкаламен ${data.imported ?? 0} баға енгізілді (${data.date})`
          : `В журнал выставлено оценок (по 10-балльной шкале): ${data.imported ?? 0}`,
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : L.errImportGeneric);
      setLoading(false);
    }
  }

  async function handleDeleteStudent(student: JournalStudentView) {
    // Удаляются и все отметки ученика — без подтверждения один промах стирал данные.
    if (!window.confirm(L.confirmDelete.replace("{name}", student.fullName))) return;
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch("/api/journal", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: student.id }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setNotice(err.error || L.errDelete);
      }
      await reload({ sync: false });
    } catch {
      setNotice(L.errDelete);
    } finally {
      setLoading(false);
    }
  }

  const exportParams = new URLSearchParams();
  if (selectedClass) exportParams.set("className", selectedClass);
  if (selectedSubgroup) exportParams.set("subgroup", selectedSubgroup);
  if (selectedGender) exportParams.set("gender", selectedGender);
  if (selectedSubject) exportParams.set("subject", selectedSubject);
  if (locale === "kk") exportParams.set("lang", "kz");

  function openAddPanel() {
    if (selectedClass) setNewClassInput(selectedClass);
    setShowAddModal(true);
  }

  return (
    <Card className="min-w-0 border-border shadow-card">
      <CardHeader className="space-y-3 border-b border-border pb-5">
        <JournalActions
          L={L}
          locale={locale}
          loading={loading}
          hasStudents={visibleStudents.length > 0}
          hasAssignments={state.assignments.length > 0}
          exportQuery={exportParams.toString()}
          onBilim={() => setBilimModalDate(activeRollCallDate || clientToday)}
          onToggleAdd={() => {
            if (selectedClass) setNewClassInput(selectedClass);
            setShowAddModal((v) => !v);
          }}
          onToggleImport={() => setShowImportModal((v) => !v)}
          onSyncRoster={() => void handleSyncRoster()}
        />

        <JournalFilters
          L={L}
          locale={locale}
          state={state}
          selectedClass={selectedClass}
          onClassChange={(next) => {
            setSelectedClass(next);
            setSelectedSubgroup("");
            if (next) setNewClassInput(next);
            void reload({ className: next, sync: false });
          }}
          subgroups={availableSubgroups}
          selectedSubgroup={selectedSubgroup}
          onSubgroupChange={setSelectedSubgroup}
          selectedGender={selectedGender}
          onGenderChange={setSelectedGender}
          selectedSubject={selectedSubject}
          customSubject={customSubject}
          onSubjectSelect={(next) => {
            setSelectedSubject(next);
            void reload({ subject: next, sync: false });
          }}
          onSubjectType={setSelectedSubject}
          onCustomSubjectStart={() => setCustomSubject(true)}
          onCustomSubjectDone={() => {
            setCustomSubject(false);
            void reload({ subject: selectedSubject, sync: false });
          }}
          newDate={newDateInput}
          onNewDateChange={setNewDateInput}
          onAddDate={() => {
            if (/^\d{4}-\d{2}-\d{2}$/.test(newDateInput)) {
              if (!visibleDates.includes(newDateInput)) {
                setExtraDates((prev) => [...prev, newDateInput]);
              }
              setSelectedRollCallDate(newDateInput);
            }
          }}
        />

        {(activeClassMeta || visibleStudents.length > 0) && (
          <JournalSummary
            L={L}
            locale={locale}
            loading={loading}
            selectedClass={selectedClass}
            subgroupLabel={activeSubgroupLabel}
            selectedSubgroup={selectedSubgroup}
            selectedGender={selectedGender}
            classMeta={activeClassMeta}
            visibleCount={visibleStudents.length}
            classCount={classStudents.length}
            stats={rollCallStats}
            activeDate={activeRollCallDate}
            onSplit={(mode) => void handleSplitSubgroups(mode)}
            onMarkAllPresent={() => void handleMarkAllPresent()}
          />
        )}

        {notice && (
          <p role="status" className="rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-foreground">
            {notice}
          </p>
        )}
      </CardHeader>

      <CardContent className="min-w-0 space-y-5 pt-5">
        {showAddModal && (
          <AddStudentsPanel
            L={L}
            locale={locale}
            classes={state.classes}
            loading={loading}
            className={newClassInput}
            onClassNameChange={setNewClassInput}
            genderMode={newGenderMode}
            onGenderModeChange={setNewGenderMode}
            subgroup={newSubgroupInput}
            onSubgroupChange={setNewSubgroupInput}
            names={newNamesInput}
            onNamesChange={setNewNamesInput}
            onFile={(e) => void handleRosterFileUpload(e)}
            onSave={() => void handleAddStudents()}
            onClose={() => setShowAddModal(false)}
          />
        )}

        {showImportModal && state.assignments.length > 0 && (
          <ImportHomeworkPanel
            L={L}
            assignments={state.assignments}
            loading={loading}
            assignmentId={importAssignmentId}
            onAssignmentChange={(id) => {
              setImportAssignmentId(id);
              const found = state.assignments.find((a) => a.id === id);
              if (found?.latestDate) setImportDate(found.latestDate);
            }}
            date={importDate}
            onDateChange={setImportDate}
            onImport={() => void handleImportHomework()}
            onClose={() => setShowImportModal(false)}
          />
        )}

        {visibleStudents.length === 0 ? (
          <JournalEmptyState
            L={L}
            locale={locale}
            selectedClass={selectedClass}
            classMeta={activeClassMeta}
            hasFilters={Boolean(selectedSubgroup || selectedGender)}
            onAddStudents={openAddPanel}
            onClearFilters={() => {
              setSelectedSubgroup("");
              setSelectedGender("");
            }}
          />
        ) : (
          <JournalGrid
            L={L}
            locale={locale}
            lang={lang}
            students={visibleStudents}
            dates={visibleDates}
            activeDate={activeRollCallDate}
            dateSyncStatus={dateSyncStatus}
            entryMap={entryMap}
            activeCell={activeCell}
            savingCell={savingCell}
            updatingStudentId={updatingStudentId}
            loading={loading}
            onSelectDate={setSelectedRollCallDate}
            onOpenBilim={setBilimModalDate}
            onToggleCell={setActiveCell}
            onCellAction={(studentId, date, patch) => void handleCellAction(studentId, date, patch)}
            onQuickUpdate={(studentId, patch) => void handleQuickUpdateStudent(studentId, patch)}
            onDelete={(student) => void handleDeleteStudent(student)}
          />
        )}
      </CardContent>

      {bilimModalDate && (
        <BilimclassSyncModal
          open={Boolean(bilimModalDate)}
          onClose={() => setBilimModalDate(null)}
          className={selectedClass || (visibleStudents[0]?.className ?? "")}
          subgroup={selectedSubgroup || null}
          subgroupLabel={activeSubgroupLabel}
          subject={selectedSubject || "Общий предмет"}
          availableDates={visibleDates}
          initialDate={bilimModalDate}
          students={visibleStudents}
          entries={state.entries}
          schoolId={schoolId}
          locale={locale}
          onMarkedSynced={() => reload({ sync: false })}
        />
      )}
    </Card>
  );
}
