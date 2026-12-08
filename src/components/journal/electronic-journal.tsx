"use client";

import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  CalendarPlus,
  Check,
  CheckCheck,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Split,
  Trash2,
  UploadCloud,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { extractRowsFromOfficeFile, parseStudentsFromRows } from "@/lib/office-table-import";
import {
  formatGenderShort,
  formatSubgroupLabel,
  inferStudentGender,
  type StudentGender,
} from "@/lib/bilimclass-sync";
import { BilimclassSyncModal } from "@/components/journal/bilimclass-sync-modal";
import type {
  AttendanceStatus,
  JournalEntryView,
  JournalState,
  JournalStudentView,
} from "@/lib/journal";

const COPY = {
  ru: {
    title: "Электронный журнал класса",
    subtitle:
      "Учёт учеников по классам, подгруппам и полу (М/Ж), отметка присутствия (✓), пропусков (УП / НП / Б) и формативных оценок (1–10) с быстрым дублированием в BilimClass.",
    classFilter: "Класс",
    allClasses: "Все классы",
    subgroupFilter: "Подгруппа",
    allSubgroups: "Все подгруппы",
    genderFilter: "Пол",
    allGenders: "Все",
    boys: "Мальчики",
    girls: "Девочки",
    subjectLabel: "Предмет",
    newSubjectPlaceholder: "Введите предмет (напр. Математика)",
    addDate: "Добавить дату",
    addStudents: "Добавить учеников",
    importHw: "Перенести баллы из ДЗ",
    syncHw: "Синхронизировать ФИО",
    bilimSync: "В BilimClass",
    exportCsv: "CSV",
    exportDocx: "Word (.docx)",
    colStudent: "ФИО ученика",
    colClass: "Класс",
    colAvg: "Ср. (10)",
    colQuality: "Качество",
    colAbsences: "Прис. / УП / НП / Б",
    emptyTitle: "В электронном журнале пока нет учеников",
    emptyHint:
      "Как только ученики выполнят выданное домашнее задание по ссылке /a/[код], их ФИО появятся здесь автоматически — либо добавьте список класса вручную.",
    modalAddTitle: "Добавить учеников в базу и журнал",
    modalClassLabel: "Класс (например: 5А, 8Б, 10 класс)",
    modalNamesLabel: "ФИО учеников (по одному в строке — можно вставить список из Excel или Word)",
    modalNamesPlaceholder: "Алиев Санжар\nАхметова Айгерим\nСериков Данияр",
    saveStudents: "Сохранить список",
    cancel: "Отмена",
    importModalTitle: "Импорт результатов выполненного ДЗ в журнал (1–10 баллов)",
    selectAssignment: "Выберите выданное ДЗ",
    importTargetDate: "На какую дату урока выставить баллы",
    runImport: "Перенести в журнал",
    cellScoreLabel: "Балл ФО (1–10):",
    cellAttendanceLabel: "Посещаемость (BilimClass: П / Н / Б):",
    presentBtn: "✓ Присутствует (без оценки)",
    excused: "УП — Уважительная (BilimClass: П)",
    unexcused: "НП — Неуважительная (BilimClass: Н)",
    sick: "Б — По болезни (BilimClass: Б)",
    clearCell: "Очистить ячейку",
    sourceHw: "из ДЗ",
    sourceManual: "вручную",
    sourceSchool: "школа",
    removeStudentTitle: "Удалить ученика из журнала",
    markAllPresent: "Отметить всех присутствующими",
    splitSubgroups: "Разделить на подгруппы:",
    codeMap: { present: "✓", excused: "УП", unexcused: "НП", sick: "Б" } as Record<AttendanceStatus, string>,
  },
  kk: {
    title: "Сыныптың электрондық журналы",
    subtitle:
      "Сыныптар, топшалар және жыныс (Ұл/Қыз) бойынша есеп, қатысу белгісі (✓), босатулар (ДС / ДЖ / А) және 1–10 балдық ҚБ бағаларын BilimClass-қа жылдам көшіру.",
    classFilter: "Сынып",
    allClasses: "Барлық сыныптар",
    subgroupFilter: "Топша",
    allSubgroups: "Барлық топшалар",
    genderFilter: "Жынысы",
    allGenders: "Бәрі",
    boys: "Ұлдар",
    girls: "Қыздар",
    subjectLabel: "Пән",
    newSubjectPlaceholder: "Пән атауын жазыңыз (мыс. Математика)",
    addDate: "Күн қосу",
    addStudents: "Оқушы қосу",
    importHw: "ҮТ баллдарын енгізу",
    syncHw: "ҮТ-дан АТЖ жаңарту",
    bilimSync: "BilimClass-қа",
    exportCsv: "CSV",
    exportDocx: "Word (.docx)",
    colStudent: "Оқушының аты-жөні",
    colClass: "Сынып",
    colAvg: "Орт. (10)",
    colQuality: "Сапа",
    colAbsences: "Қат. / ДС / ДЖ / А",
    emptyTitle: "Электрондық журналда әзірше оқушылар жоқ",
    emptyHint:
      "Оқушылар /a/[код] сілтемесі арқылы үй тапсырмасын орындаған сәтте олардың аты-жөні осында автоматты түрде түседі, не сынып тізімін қолмен қосыңыз.",
    modalAddTitle: "Базаға және журналға оқушыларды қосу",
    modalClassLabel: "Сынып (мысалы: 5А, 8Ә, 10 сынып)",
    modalNamesLabel: "Оқушылардың аты-жөні (әр жолға біреуден — Excel/Word тізімін қоюға болады)",
    modalNamesPlaceholder: "Әлиев Санжар\nАхметова Айгерім\nСеріков Данияр",
    saveStudents: "Тізімді сақтау",
    cancel: "Болдырмау",
    importModalTitle: "Орындалған ҮТ нәтижелерін 10 балдық шкаламен журналға енгізу",
    selectAssignment: "Үй тапсырмасын таңдаңыз",
    importTargetDate: "Сабақ күні",
    runImport: "Журналға енгізу",
    cellScoreLabel: "ҚБ балы (1–10):",
    cellAttendanceLabel: "Қатысуы (BilimClass: П / Н / Б):",
    presentBtn: "✓ Қатысты (бағасыз)",
    excused: "ДС — Дәлелді себеп (BilimClass: П)",
    unexcused: "ДЖ — Дәлелсіз себеп (BilimClass: Н)",
    sick: "А — Ауруына байланысты (BilimClass: Б)",
    clearCell: "Ұяшықты тазарту",
    sourceHw: "ҮТ-дан",
    sourceManual: "қолмен",
    sourceSchool: "мектеп",
    removeStudentTitle: "Оқушыны журналдан өшіру",
    markAllPresent: "Барлығын қатысты деп белгілеу",
    splitSubgroups: "Топшаға бөлу:",
    codeMap: { present: "✓", excused: "ДС", unexcused: "ДЖ", sick: "А" } as Record<AttendanceStatus, string>,
  },
} as const;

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
  const L = COPY[locale];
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
  const [newGenderMode, setNewGenderMode] = useState<"auto" | "" | "M" | "F">("auto");
  const [newSubgroupInput, setNewSubgroupInput] = useState("");
  const [newNamesInput, setNewNamesInput] = useState("");
  const rosterFileRef = useRef<HTMLInputElement>(null);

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

  // Гидрационно-безопасная клиентская дата без синхронного setState в useEffect
  const clientToday = useSyncExternalStore(
    () => () => {},
    () => new Date().toISOString().slice(0, 10),
    () => "",
  );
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
        map.set(`${e.studentId}:${e.date}`, e);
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
  const rollCallStats = useMemo(() => {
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
      const entry = activeRollCallDate ? entryMap.get(`${st.id}:${activeRollCallDate}`) : undefined;
      if (!entry || (entry.score === null && entry.attendance === null)) {
        unmarked += 1;
      } else {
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
    const status = new Map<string, "synced" | "pending" | "empty">();
    for (const d of visibleDates) {
      let marked = 0;
      let synced = 0;
      for (const st of visibleStudents) {
        const e = entryMap.get(`${st.id}:${d}`);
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
        throw new Error(err.error || "Ошибка сохранения");
      }
      await reload({ sync: false });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Не удалось сохранить отметку");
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
      if (!res.ok) throw new Error(data.error || "Не удалось отметить присутствующих");
      await reload({ sync: false });
      const ddMm = `${activeRollCallDate.slice(8, 10)}.${activeRollCallDate.slice(5, 7)}`;
      setNotice(
        locale === "kk"
          ? `${ddMm} күніне қатысты деп белгіленді: ${data.marked ?? 0} оқушы`
          : `На ${ddMm} отмечено присутствующими: ${data.marked ?? 0} уч. (ранее отмеченные оценки и пропуски сохранены)`,
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Ошибка массовой отметки");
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
        throw new Error(err.error || "Не удалось обновить данные ученика");
      }
      await reload({ sync: false });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Ошибка обновления");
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
      if (!res.ok) throw new Error(data.error || "Не удалось разделить класс на подгруппы");
      setSelectedSubgroup("");
      await reload({ className: selectedClass, sync: false });
      setNotice(
        locale === "kk"
          ? `«${selectedClass}» сыныбы топшаларға бөлінді (${data.updated ?? 0} оқ.)`
          : `Класс «${selectedClass}» разделён на подгруппы (${data.updated ?? 0} уч.)`,
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Ошибка разделения");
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
          if (!res.ok) throw new Error(data.error || "Ошибка импорта списка учеников");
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
      setNotice(err instanceof Error ? err.message : "Ошибка чтения файла");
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
      if (!res.ok) throw new Error(data.error || "Ошибка добавления учеников");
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
      setNotice(e instanceof Error ? e.message : "Ошибка добавления");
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
      if (!res.ok) throw new Error(data.error || "Ошибка синхронизации");
      await reload({ sync: false });
      setNotice(
        locale === "kk"
          ? `Орындалған ҮТ бойынша жаңа оқушылар қосылды: ${data.added ?? 0}`
          : `Синхронизация завершена. Новых учеников из выполненных ДЗ: ${data.added ?? 0}`,
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Ошибка синхронизации");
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
      if (!res.ok) throw new Error(data.error || "Не удалось перенести результаты ДЗ");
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
      setNotice(e instanceof Error ? e.message : "Ошибка импорта");
      setLoading(false);
    }
  }

  async function handleDeleteStudent(student: JournalStudentView) {
    setLoading(true);
    try {
      await fetch("/api/journal", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: student.id }),
      });
      await reload({ sync: false });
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

  const activeSubgroupLabel = useMemo(() => {
    if (!selectedSubgroup) return null;
    const found = availableSubgroups.find((sg) => sg.id === selectedSubgroup);
    return found?.name ?? (formatSubgroupLabel(selectedSubgroup, lang) || selectedSubgroup);
  }, [selectedSubgroup, availableSubgroups, lang]);

  return (
    <Card className="border-border shadow-card">
      <CardHeader className="space-y-3 border-b border-border pb-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <CardTitle className="editorial-display text-2xl">{L.title}</CardTitle>
            <CardDescription className="mt-1 max-w-3xl text-xs leading-relaxed">
              {L.subtitle}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => setBilimModalDate(activeRollCallDate || clientToday)}
              disabled={visibleStudents.length === 0}
              title={
                locale === "kk"
                  ? "Қатысу белгілері мен бағаларды BilimClass журналына көшіру"
                  : "Продублировать отметки посещаемости и оценки (1–10) в BilimClass"
              }
            >
              <Globe className="size-4" /> {L.bilimSync}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                if (selectedClass) setNewClassInput(selectedClass);
                setShowAddModal((v) => !v);
              }}
            >
              <UserPlus className="size-4" /> {L.addStudents}
            </Button>
            {state.assignments.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowImportModal((v) => !v)}
              >
                <UploadCloud className="size-4" /> {L.importHw}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleSyncRoster()}
              disabled={loading}
            >
              {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              {L.syncHw}
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href={`/api/journal/export?format=csv&${exportParams.toString()}`}>
                <Download className="size-4" /> {L.exportCsv}
              </a>
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href={`/api/journal/export?format=docx&${exportParams.toString()}`}>
                <FileSpreadsheet className="size-4" /> {L.exportDocx}
              </a>
            </Button>
          </div>
        </div>

        {/* Фильтры: Класс + Подгруппа + Пол + Предмет + Добавление даты */}
        <div className="flex flex-wrap items-end gap-3 pt-1">
          <div>
            <label className="block text-xs font-semibold text-muted-foreground">
              {L.classFilter}
            </label>
            <select
              value={selectedClass}
              onChange={(e) => {
                const next = e.target.value;
                setSelectedClass(next);
                setSelectedSubgroup("");
                if (next) setNewClassInput(next);
                void reload({ className: next, sync: false });
              }}
              className="mt-1 h-9 rounded-lg border border-border bg-background px-3 text-sm"
            >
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

          {availableSubgroups.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-muted-foreground">
                {L.subgroupFilter}
              </label>
              <select
                value={selectedSubgroup}
                onChange={(e) => setSelectedSubgroup(e.target.value)}
                className="mt-1 h-9 rounded-lg border border-border bg-background px-3 text-sm"
              >
                <option value="">{L.allSubgroups}</option>
                {availableSubgroups.map((sg) => (
                  <option key={sg.id} value={sg.id}>
                    {sg.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-muted-foreground">
              {L.genderFilter}
            </label>
            <div className="mt-1 flex h-9 items-center rounded-lg border border-border bg-background p-0.5 text-xs">
              {(["", "M", "F"] as const).map((g) => (
                <button
                  key={g || "all"}
                  type="button"
                  onClick={() => setSelectedGender(g)}
                  className={`h-full rounded-md px-2.5 font-medium transition-colors ${
                    selectedGender === g
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {g === "" ? L.allGenders : g === "M" ? L.boys : L.girls}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted-foreground">
              {L.subjectLabel}
            </label>
            {!customSubject ? (
              <div className="mt-1 flex items-center gap-1.5">
                <select
                  value={selectedSubject}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSelectedSubject(next);
                    void reload({ subject: next, sync: false });
                  }}
                  className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
                >
                  {state.subjects.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setCustomSubject(true)}
                  aria-label={locale === "kk" ? "Жаңа пән қосу" : "Добавить новый предмет"}
                  title={locale === "kk" ? "Жаңа пән қосу" : "Добавить новый предмет"}
                >
                  <Plus className="size-4" />
                </Button>
              </div>
            ) : (
              <div className="mt-1 flex items-center gap-1.5">
                <Input
                  value={selectedSubject}
                  onChange={(e) => setSelectedSubject(e.target.value)}
                  placeholder={L.newSubjectPlaceholder}
                  className="h-9 w-52 text-sm"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setCustomSubject(false);
                    void reload({ subject: selectedSubject, sync: false });
                  }}
                >
                  OK
                </Button>
              </div>
            )}
          </div>

          <div className="flex items-end gap-1.5">
            <div>
              <label className="block text-xs font-semibold text-muted-foreground">
                {L.addDate}
              </label>
              <input
                type="date"
                value={newDateInput}
                onChange={(e) => setNewDateInput(e.target.value)}
                className="mt-1 h-9 rounded-lg border border-border bg-background px-2.5 text-sm"
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={L.addDate}
              title={L.addDate}
              onClick={() => {
                if (/^\d{4}-\d{2}-\d{2}$/.test(newDateInput)) {
                  if (!visibleDates.includes(newDateInput)) {
                    setExtraDates((prev) => [...prev, newDateInput]);
                  }
                  setSelectedRollCallDate(newDateInput);
                }
              }}
            >
              <CalendarPlus className="size-4" />
            </Button>
          </div>
        </div>

        {/* Сводка состава класса/подгруппы + быстрая перекличка на активную дату */}
        {(activeClassMeta || visibleStudents.length > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/35 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                <Users className="size-3.5 text-primary" />
                {selectedClass || L.allClasses}
                {activeSubgroupLabel ? ` · ${activeSubgroupLabel}` : ""}:{" "}
                {visibleStudents.length}
                {activeClassMeta?.plannedStudentsCount &&
                !selectedSubgroup &&
                !selectedGender &&
                activeClassMeta.plannedStudentsCount !== visibleStudents.length
                  ? ` / ${activeClassMeta.plannedStudentsCount}`
                  : ""}{" "}
                {locale === "kk" ? "оқ." : "уч."}
              </span>
              {(rollCallStats.boys > 0 ||
                rollCallStats.girls > 0 ||
                (activeClassMeta &&
                  (activeClassMeta.plannedBoysCount !== null ||
                    activeClassMeta.plannedGirlsCount !== null))) && (
                <span className="rounded-md bg-surface px-2 py-0.5 text-muted-foreground">
                  {locale === "kk" ? "Ұл" : "М"}:{" "}
                  <strong className="text-foreground">
                    {rollCallStats.boys + rollCallStats.girls > 0
                      ? rollCallStats.boys
                      : (activeClassMeta?.plannedBoysCount ?? "—")}
                  </strong>{" "}
                  · {locale === "kk" ? "Қыз" : "Д"}:{" "}
                  <strong className="text-foreground">
                    {rollCallStats.boys + rollCallStats.girls > 0
                      ? rollCallStats.girls
                      : (activeClassMeta?.plannedGirlsCount ?? "—")}
                  </strong>
                </span>
              )}
              {activeRollCallDate && visibleStudents.length > 0 && (
                <span className="text-muted-foreground">
                  {activeRollCallDate.slice(8, 10)}.{activeRollCallDate.slice(5, 7)}:{" "}
                  <strong className="text-emerald-700 dark:text-emerald-300">
                    ✓ {rollCallStats.present}
                  </strong>
                  {" · "}
                  <strong className="text-rose-700 dark:text-rose-300">
                    {locale === "kk" ? "Жоқ" : "Отсут."}: {rollCallStats.absent}
                  </strong>
                  {" · "}
                  <strong className="text-blue-700 dark:text-blue-300">
                    {locale === "kk" ? "Баға" : "Оценок"}: {rollCallStats.graded}
                  </strong>
                  {rollCallStats.unmarked > 0 && (
                    <span className="ml-1 text-amber-600">
                      ({locale === "kk" ? "белгісіз" : "не отм."}: {rollCallStats.unmarked})
                    </span>
                  )}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedClass && classStudents.length > 1 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                    <Split className="size-3.5" /> {L.splitSubgroups}
                  </span>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleSplitSubgroups("alphabetical")}
                    className="rounded-md border border-border bg-surface px-2 py-1 font-medium hover:bg-muted"
                  >
                    1/2
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleSplitSubgroups("balanced")}
                    className="rounded-md border border-border bg-surface px-2 py-1 font-medium hover:bg-muted"
                    title={locale === "kk" ? "Ұлдар мен қыздарды 1/2 топшаға тең бөлу" : "Поровну мальчиков и девочек на 1 и 2 подгруппы"}
                  >
                    1/2 ({locale === "kk" ? "тең" : "М+Д"})
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleSplitSubgroups("gender")}
                    className="rounded-md border border-border bg-surface px-2 py-1 font-medium hover:bg-muted"
                  >
                    {locale === "kk" ? "Ұл/Қыз" : "М/Д"}
                  </button>
                </div>
              )}

              {activeRollCallDate && visibleStudents.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={loading || rollCallStats.unmarked === 0}
                  onClick={() => void handleMarkAllPresent()}
                  className="h-7 px-2.5 text-xs"
                >
                  <CheckCheck className="size-3.5" />
                  {L.markAllPresent} ({activeRollCallDate.slice(8, 10)}.{activeRollCallDate.slice(5, 7)})
                </Button>
              )}
            </div>
          </div>
        )}

        {notice && (
          <p className="rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-foreground">
            {notice}
          </p>
        )}
      </CardHeader>

      <CardContent className="space-y-5 pt-5">
        {/* Модальная панель ручного ввода учеников */}
        {showAddModal && (
          <div className="space-y-3 rounded-xl border border-primary/30 bg-muted/40 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">{L.modalAddTitle}</h3>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={L.cancel}
                title={L.cancel}
                onClick={() => setShowAddModal(false)}
              >
                <X className="size-4" />
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-2.5">
                <div>
                  <label className="text-xs font-medium text-muted-foreground">{L.modalClassLabel}</label>
                  <Input
                    list="journal-classes-datalist"
                    value={newClassInput}
                    onChange={(e) => setNewClassInput(e.target.value)}
                    placeholder="5А"
                    className="mt-1"
                  />
                  <datalist id="journal-classes-datalist">
                    {state.classes.map((cls) => (
                      <option key={cls} value={cls} />
                    ))}
                  </datalist>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">{L.genderFilter}</label>
                    <select
                      value={newGenderMode}
                      onChange={(e) => setNewGenderMode(e.target.value as "auto" | "" | "M" | "F")}
                      className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                    >
                      <option value="auto">{locale === "kk" ? "Авто (АТЖ)" : "Авто по ФИО"}</option>
                      <option value="">{locale === "kk" ? "Көрсетпеу" : "Не указывать"}</option>
                      <option value="M">{L.boys}</option>
                      <option value="F">{L.girls}</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">{L.subgroupFilter}</label>
                    <select
                      value={newSubgroupInput}
                      onChange={(e) => setNewSubgroupInput(e.target.value)}
                      className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                    >
                      <option value="">{locale === "kk" ? "Топшасыз" : "Без п/гр"}</option>
                      <option value="1">{locale === "kk" ? "1-топша" : "1 подгруппа"}</option>
                      <option value="2">{locale === "kk" ? "2-топша" : "2 подгруппа"}</option>
                      <option value="boys">{L.boys}</option>
                      <option value="girls">{L.girls}</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-medium text-muted-foreground">{L.modalNamesLabel}</label>
                <Textarea
                  rows={5}
                  value={newNamesInput}
                  onChange={(e) => setNewNamesInput(e.target.value)}
                  placeholder={L.modalNamesPlaceholder}
                  className="mt-1 text-sm"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <input
                  ref={rosterFileRef}
                  type="file"
                  accept=".xlsx,.docx,.csv,.tsv,.txt"
                  className="hidden"
                  onChange={(e) => void handleRosterFileUpload(e)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loading}
                  onClick={() => rosterFileRef.current?.click()}
                >
                  <FileUp className="size-4" />
                  {locale === "kk"
                    ? "Файлдан жүктеу (.xlsx, .docx, .csv)"
                    : "Загрузить из файла (.xlsx, .docx, .csv)"}
                </Button>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowAddModal(false)}>
                  {L.cancel}
                </Button>
                <Button type="button" size="sm" onClick={() => void handleAddStudents()} disabled={loading}>
                  {L.saveStudents}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Модальная панель переноса оценок из ДЗ */}
        {showImportModal && state.assignments.length > 0 && (
          <div className="space-y-3 rounded-xl border border-primary/30 bg-muted/40 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">{L.importModalTitle}</h3>
              <Button type="button" size="sm" variant="ghost" onClick={() => setShowImportModal(false)}>
                <X className="size-4" />
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="text-xs font-medium text-muted-foreground">{L.selectAssignment}</label>
                <select
                  value={importAssignmentId}
                  onChange={(e) => {
                    setImportAssignmentId(e.target.value);
                    const found = state.assignments.find((a) => a.id === e.target.value);
                    if (found?.latestDate) setImportDate(found.latestDate);
                  }}
                  className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-3 text-sm"
                >
                  {state.assignments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} ({a.className} · {a.subject} · ответов: {a.attemptsCount})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">{L.importTargetDate}</label>
                <input
                  type="date"
                  value={importDate}
                  onChange={(e) => setImportDate(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowImportModal(false)}>
                {L.cancel}
              </Button>
              <Button type="button" size="sm" onClick={() => void handleImportHomework()} disabled={loading}>
                {L.runImport}
              </Button>
            </div>
          </div>
        )}

        {visibleStudents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border py-12 text-center">
            <p className="font-semibold">
              {selectedClass
                ? locale === "kk"
                  ? `«${selectedClass}» сыныбында оқушылар тізімі әлі толтырылмаған`
                  : `В классе «${selectedClass}» список учеников пока не заполнен`
                : L.emptyTitle}
            </p>
            <p className="mx-auto mt-1 max-w-lg text-xs text-muted-foreground">
              {activeClassMeta?.plannedStudentsCount
                ? locale === "kk"
                  ? `Жоспар бойынша ${activeClassMeta.plannedStudentsCount} оқушы. Оқушылардың АТЖ тізімін қосыңыз немесе Excel/Word файлынан жүктеңіз.`
                  : `По плану в классе ${activeClassMeta.plannedStudentsCount} уч.${activeClassMeta.plannedBoysCount !== null || activeClassMeta.plannedGirlsCount !== null ? ` (М: ${activeClassMeta.plannedBoysCount ?? "—"}, Д: ${activeClassMeta.plannedGirlsCount ?? "—"})` : ""}. Добавьте ФИО учеников списком или загрузите из Excel/Word.`
                : L.emptyHint}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  if (selectedClass) setNewClassInput(selectedClass);
                  setShowAddModal(true);
                }}
              >
                <UserPlus className="size-4" /> {L.addStudents}
              </Button>
              {(selectedSubgroup || selectedGender) && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSelectedSubgroup("");
                    setSelectedGender("");
                  }}
                >
                  {locale === "kk" ? "Сүзгіні тазарту" : "Сбросить фильтры"}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/60 text-xs">
                  <th className="w-10 p-2.5 text-center">#</th>
                  <th className="min-w-[260px] p-2.5">{L.colStudent}</th>
                  <th className="w-20 p-2.5">{L.colClass}</th>
                  {visibleDates.map((d) => {
                    const syncSt = dateSyncStatus.get(d);
                    const isSelectedDate = d === activeRollCallDate;
                    return (
                      <th
                        key={d}
                        className={`min-w-[74px] border-x border-border/60 p-1.5 text-center tabular-nums ${
                          isSelectedDate ? "bg-primary/10" : ""
                        }`}
                      >
                        <div className="flex flex-col items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => setSelectedRollCallDate(d)}
                            className={`rounded px-1.5 py-0.5 font-semibold transition-colors ${
                              isSelectedDate ? "text-primary" : "hover:text-primary"
                            }`}
                            title={
                              locale === "kk"
                                ? "Осы күнді белгілеу үшін таңдау"
                                : "Выбрать эту дату для быстрой переклички"
                            }
                          >
                            {d.slice(8, 10)}.{d.slice(5, 7)}
                          </button>
                          <button
                            type="button"
                            onClick={() => setBilimModalDate(d)}
                            title={
                              syncSt === "synced"
                                ? locale === "kk"
                                  ? "BilimClass-қа көшірілген (қайта ашу)"
                                  : "Продублировано в BilimClass (открыть)"
                                : locale === "kk"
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
                            {syncSt === "synced" ? (
                              <>
                                <CheckCircle2 className="size-3" /> BC
                              </>
                            ) : (
                              <>
                                <Globe className="size-3" /> BC
                              </>
                            )}
                          </button>
                        </div>
                      </th>
                    );
                  })}
                  <th className="w-20 p-2.5 text-center">{L.colAvg}</th>
                  <th className="w-20 p-2.5 text-center">{L.colQuality}</th>
                  <th className="w-36 p-2.5 text-center">{L.colAbsences}</th>
                  <th className="w-10 p-2 text-center" aria-label="Действия" />
                </tr>
              </thead>
              <tbody>
                {visibleStudents.map((st, idx) => (
                  <tr
                    key={st.id}
                    className="border-b border-border last:border-0 hover:bg-muted/25"
                  >
                    <td className="p-2.5 text-center text-xs text-muted-foreground">{idx + 1}</td>
                    <td className="p-2.5 font-medium">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/gradebook/${encodeURIComponent(st.fullName)}`}
                          className="hover:text-primary hover:underline"
                        >
                          {st.fullName}
                        </Link>
                        <button
                          type="button"
                          disabled={updatingStudentId === st.id}
                          onClick={() =>
                            void handleQuickUpdateStudent(st.id, {
                              gender: st.gender === "M" ? "F" : st.gender === "F" ? null : "M",
                            })
                          }
                          title={locale === "kk" ? "Жынысын ауыстыру (Ұл / Қыз)" : "Переключить пол (М / Ж)"}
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
                          onChange={(e) =>
                            void handleQuickUpdateStudent(st.id, {
                              subgroup: e.target.value || null,
                            })
                          }
                          className="h-5 rounded border border-border/70 bg-background px-1 text-[10px] text-muted-foreground"
                        >
                          <option value="">—</option>
                          <option value="1">1 п/гр</option>
                          <option value="2">2 п/гр</option>
                          <option value="boys">{L.boys}</option>
                          <option value="girls">{L.girls}</option>
                        </select>
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          {st.source === "homework"
                            ? L.sourceHw
                            : st.source === "school"
                              ? L.sourceSchool
                              : L.sourceManual}
                        </span>
                      </div>
                    </td>
                    <td className="p-2.5 text-xs text-muted-foreground">{st.className}</td>

                    {visibleDates.map((date) => {
                      const key = `${st.id}:${date}`;
                      const entry = entryMap.get(key);
                      const isEditing =
                        activeCell?.studentId === st.id && activeCell?.date === date;
                      const isSaving = savingCell === key;

                      let badgeClass = "text-muted-foreground/40 hover:bg-primary/10";
                      let text = "·";
                      if (entry?.score !== null && entry?.score !== undefined) {
                        text = String(entry.score);
                        badgeClass =
                          entry.score >= 8
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold"
                            : entry.score >= 5
                              ? "bg-blue-500/15 text-blue-700 dark:text-blue-300 font-bold"
                              : "bg-rose-500/15 text-rose-700 dark:text-rose-300 font-bold";
                      } else if (entry?.attendance === "present") {
                        text = L.codeMap.present;
                        badgeClass =
                          "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold";
                      } else if (entry?.attendance) {
                        text = L.codeMap[entry.attendance];
                        badgeClass =
                          entry.attendance === "excused"
                            ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold"
                            : entry.attendance === "sick"
                              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold"
                              : "bg-red-500/20 text-red-700 dark:text-red-300 font-semibold";
                      }

                      return (
                        <td
                          key={date}
                          className={`relative border-x border-border/50 p-1 text-center ${
                            date === activeRollCallDate ? "bg-primary/[0.03]" : ""
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setActiveCell(isEditing ? null : { studentId: st.id, date })
                            }
                            title={
                              entry?.note ||
                              `${st.fullName} — ${date}${entry?.bilimclassSyncedAt ? " · в BilimClass ✓" : ""}`
                            }
                            className={`relative mx-auto flex h-8 w-11 items-center justify-center rounded-lg text-xs transition-colors ${badgeClass}`}
                          >
                            {isSaving ? <Loader2 className="size-3.5 animate-spin" /> : text}
                            {entry?.bilimclassSyncedAt && (
                              <span
                                aria-hidden="true"
                                className="absolute right-0.5 top-0.5 size-1.5 rounded-full bg-emerald-500"
                              />
                            )}
                          </button>

                          {isEditing && (
                            <div className="absolute left-1/2 top-10 z-30 w-64 -translate-x-1/2 rounded-xl border border-border bg-surface p-3 text-left shadow-xl">
                              <div className="mb-1.5 flex items-center justify-between">
                                <span className="text-[11px] font-semibold text-muted-foreground">
                                  {L.cellScoreLabel}
                                </span>
                                <button
                                  type="button"
                                  aria-label={L.cancel}
                                  title={L.cancel}
                                  onClick={() => setActiveCell(null)}
                                  className="text-muted-foreground hover:text-foreground"
                                >
                                  <X className="size-3.5" />
                                </button>
                              </div>
                              <div className="grid grid-cols-5 gap-1">
                                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                                  <button
                                    key={num}
                                    type="button"
                                    onClick={() =>
                                      void handleCellAction(st.id, date, {
                                        score: num,
                                        attendance: null,
                                      })
                                    }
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

                              <p className="mb-1 mt-2.5 text-[11px] font-semibold text-muted-foreground">
                                {L.cellAttendanceLabel}
                              </p>
                              <div className="grid gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCellAction(st.id, date, {
                                      score: null,
                                      attendance: "present",
                                    })
                                  }
                                  className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-left text-xs font-medium transition-colors ${
                                    entry?.attendance === "present"
                                      ? "border-emerald-600 bg-emerald-500/20 text-emerald-800 dark:text-emerald-200"
                                      : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                                  }`}
                                >
                                  <Check className="size-3.5" />
                                  {L.presentBtn}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCellAction(st.id, date, {
                                      score: null,
                                      attendance: "excused",
                                    })
                                  }
                                  className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-left text-xs font-medium text-sky-700 hover:bg-sky-500/20 dark:text-sky-300"
                                >
                                  {L.excused}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCellAction(st.id, date, {
                                      score: null,
                                      attendance: "unexcused",
                                    })
                                  }
                                  className="rounded-md border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-left text-xs font-medium text-red-700 hover:bg-red-500/20 dark:text-red-300"
                                >
                                  {L.unexcused}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCellAction(st.id, date, {
                                      score: null,
                                      attendance: "sick",
                                    })
                                  }
                                  className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-left text-xs font-medium text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                                >
                                  {L.sick}
                                </button>
                              </div>

                              {(entry?.score || entry?.attendance) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCellAction(st.id, date, {
                                      score: null,
                                      attendance: null,
                                    })
                                  }
                                  className="mt-2 w-full rounded-md border border-border py-1 text-center text-[11px] text-muted-foreground hover:bg-muted"
                                >
                                  {L.clearCell}
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      );
                    })}

                    <td className="p-2.5 text-center font-bold tabular-nums">
                      {st.averageScore !== null ? st.averageScore : "—"}
                    </td>
                    <td className="p-2.5 text-center tabular-nums text-xs">
                      {st.qualityPercent !== null ? `${st.qualityPercent}%` : "—"}
                    </td>
                    <td className="p-2.5 text-center tabular-nums text-xs text-muted-foreground">
                      <span title={L.presentBtn} className="text-emerald-600 dark:text-emerald-400">
                        {st.presentCount ?? 0}
                      </span>
                      {" / "}
                      <span title={L.excused} className="text-sky-600 dark:text-sky-400">
                        {st.excusedCount}
                      </span>
                      {" / "}
                      <span title={L.unexcused} className="text-red-600 dark:text-red-400">
                        {st.unexcusedCount}
                      </span>
                      {" / "}
                      <span title={L.sick} className="text-amber-600 dark:text-amber-400">
                        {st.sickCount}
                      </span>
                    </td>
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        onClick={() => void handleDeleteStudent(st)}
                        title={L.removeStudentTitle}
                        className="rounded p-1 text-muted-foreground/50 hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
