"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Student = { id: string; name: string; className: string };
type Status = "present" | "absent_excused" | "absent_unexcused" | "late";
const STATUSES: Status[] = ["present", "late", "absent_excused", "absent_unexcused"];
const T = {
  ru: {
    status: { present: "Присутствует", late: "Опоздал", absent_excused: "Нет, уважительная причина", absent_unexcused: "Нет" },
    unmarked: (n: number) => `Не отмечено учеников: ${n}. Отметьте каждого или нажмите «Отметить всех присутствующими».`,
    saveFailed: "Не удалось сохранить отметки.", saved: (n: number) => `Сохранено отметок: ${n}.`, offline: "Сеть недоступна.",
    title: "Отметить посещаемость", noStudents: "Сначала добавьте учащихся в разделе «Ученики».", cls: "Класс", date: "Дата",
    aria: "Посещаемость", notMarked: "— не отмечен —", allPresent: "Отметить всех присутствующими", saving: "Сохраняю…", save: "Сохранить отметки",
  },
  kk: {
    status: { present: "Қатысты", late: "Кешікті", absent_excused: "Жоқ, дәлелді себеп", absent_unexcused: "Жоқ" },
    unmarked: (n: number) => `Белгіленбеген оқушылар: ${n}. Әрқайсысын белгілеңіз немесе «Барлығын қатысты деп белгілеу» батырмасын басыңыз.`,
    saveFailed: "Белгілерді сақтау мүмкін болмады.", saved: (n: number) => `Сақталған белгілер: ${n}.`, offline: "Желі қолжетімсіз.",
    title: "Қатысуды белгілеу", noStudents: "Алдымен «Оқушылар» бөлімінде оқушыларды қосыңыз.", cls: "Сынып", date: "Күні",
    aria: "Қатысу", notMarked: "— белгіленбеген —", allPresent: "Барлығын қатысты деп белгілеу", saving: "Сақталуда…", save: "Белгілерді сақтау",
  },
};

function localDate() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

export function AttendanceRecorder({ schoolId, students, isKk = false }: { schoolId: string; students: Student[]; isKk?: boolean }) {
  const t = T[isKk ? "kk" : "ru"];
  const router = useRouter();
  const classes = useMemo(() => [...new Set(students.map((student) => student.className))].sort(), [students]);
  const [className, setClassName] = useState(classes[0] ?? "");
  const [date, setDate] = useState(localDate);
  const [marks, setMarks] = useState<Record<string, Status>>({});
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const visible = students.filter((student) => student.className === className);

  const unmarked = visible.filter((student) => !marks[student.id]).length;

  // Неотмеченные больше не считаются присутствующими молча: это искажало журнал.
  function markAllPresent() {
    setMarks((previous) => ({ ...Object.fromEntries(visible.map((student) => [student.id, "present" as Status])), ...previous }));
  }

  async function save() {
    if (!className || visible.length === 0) return;
    if (unmarked > 0) {
      setNotice(t.unmarked(unmarked));
      return;
    }
    setPending(true);
    setNotice("");
    try {
      const response = await fetch(`/api/school/${schoolId}/attendance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, className, marks: visible.map((student) => ({ studentId: student.id, status: marks[student.id] })) }),
      });
      const data = await response.json() as { error?: string; saved?: number };
      if (!response.ok) throw new Error(data.error ?? t.saveFailed);
      setNotice(t.saved(data.saved ?? visible.length));
      router.refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : t.offline);
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="mb-5">
      <CardHeader><CardTitle className="text-base">{t.title}</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {classes.length === 0 ? <p className="text-sm text-muted-foreground">{t.noStudents}</p> : <>
          <div className="flex flex-wrap gap-3">
            <label className="grid gap-1 text-xs font-semibold">{t.cls}<select className="h-10 rounded-lg border border-border bg-surface px-3 text-sm" value={className} onChange={(event) => setClassName(event.target.value)}>{classes.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
            <label className="grid gap-1 text-xs font-semibold">{t.date}<input className="h-10 rounded-lg border border-border bg-surface px-3 text-sm" type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
          </div>
          <div className="max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {visible.map((student) => <div key={student.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
              <span className="text-sm font-medium">{student.name}</span>
              <select aria-label={`${t.aria}: ${student.name}`} className="h-9 max-w-full rounded-lg border border-border bg-surface px-2 text-sm" value={marks[student.id] ?? ""} onChange={(event) => setMarks((previous) => ({ ...previous, [student.id]: event.target.value as Status }))}><option value="" disabled>{t.notMarked}</option>{STATUSES.map((value) => <option key={value} value={value}>{t.status[value]}</option>)}</select>
            </div>)}
          </div>
          <div className="flex flex-wrap items-center gap-3"><Button type="button" variant="outline" onClick={markAllPresent} disabled={pending || unmarked === 0}>{t.allPresent}</Button><Button onClick={() => void save()} disabled={pending || !date}>{pending ? t.saving : t.save}</Button>{notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}</div>
        </>}
      </CardContent>
    </Card>
  );
}
