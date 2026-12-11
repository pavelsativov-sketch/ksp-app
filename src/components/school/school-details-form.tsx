"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { updateSchoolDetailsAction } from "@/app/school/settings/actions";

export interface SchoolDetails {
  name: string;
  region: string;
  city: string;
  academic_year: string;
  language: "ru" | "kk";
  shifts: number;
  grading_system: "5-point" | "10-point";
}

const field = "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm";

/** Редактирование реквизитов школы (директор / администратор школы), изменения пишутся в журнал действий. */
export function SchoolDetailsForm({ schoolId, initial, isKk }: { schoolId: string; initial: SchoolDetails; isKk: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  function submit(formData: FormData) {
    setNotice(null);
    startTransition(async () => {
      const result = await updateSchoolDetailsAction(schoolId, formData);
      if ("error" in result) {
        setNotice({ ok: false, text: result.error });
        return;
      }
      setNotice({ ok: true, text: isKk ? "Сақталды." : "Сохранено." });
      router.refresh();
    });
  }

  const label = (text: string, control: React.ReactNode) => (
    <label className="grid gap-1 text-xs font-semibold text-muted-foreground">
      {text}
      {control}
    </label>
  );

  return (
    <form action={submit} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        {label(isKk ? "Мектеп атауы" : "Название школы", <input name="name" required minLength={2} maxLength={160} defaultValue={initial.name} className={field} />)}
      </div>
      {label(isKk ? "Облыс" : "Область", <input name="region" required minLength={2} maxLength={120} defaultValue={initial.region} className={field} />)}
      {label(isKk ? "Қала" : "Город", <input name="city" required minLength={2} maxLength={120} defaultValue={initial.city} className={field} />)}
      {label(isKk ? "Оқу жылы" : "Учебный год", <input name="academic_year" required pattern="\d{4}-\d{4}" placeholder="2026-2027" defaultValue={initial.academic_year} className={field} />)}
      {label(isKk ? "Оқыту тілі" : "Язык обучения", (
        <select name="language" defaultValue={initial.language} className={field}>
          <option value="ru">{isKk ? "Орысша" : "Русский"}</option>
          <option value="kk">Қазақша</option>
        </select>
      ))}
      {label(isKk ? "Ауысымдар" : "Смены", (
        <select name="shifts" defaultValue={String(initial.shifts)} className={field}>
          <option value="1">{isKk ? "Бір ауысым" : "Одна смена"}</option>
          <option value="2">{isKk ? "Екі ауысым" : "Две смены"}</option>
        </select>
      ))}
      {label(isKk ? "Бағалау жүйесі" : "Система оценивания", (
        <select name="grading_system" defaultValue={initial.grading_system} className={field}>
          <option value="10-point">{isKk ? "10 балдық" : "10-балльная"}</option>
          <option value="5-point">{isKk ? "5 балдық" : "5-балльная"}</option>
        </select>
      ))}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} {isKk ? "Сақтау" : "Сохранить"}
        </Button>
        {notice && (
          <p role={notice.ok ? "status" : "alert"} className={`text-sm ${notice.ok ? "text-muted-foreground" : "text-destructive"}`}>
            {notice.text}
          </p>
        )}
      </div>
    </form>
  );
}
