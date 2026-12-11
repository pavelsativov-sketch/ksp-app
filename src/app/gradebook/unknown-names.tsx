"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserPlus } from "lucide-react";
import type { UnknownHomeworkName } from "@/lib/journal";
import { Button } from "@/components/ui/button";
import { confirmUnknownNameAction, matchUnknownNameAction } from "./actions";

interface RosterStudent {
  id: string;
  fullName: string;
  className: string;
}

/** Имена из ДЗ, которых нет в списке класса: добавить учеником или сопоставить с известным. */
export function UnknownNames({ names, roster, isKk }: { names: UnknownHomeworkName[]; roster: RosterStudent[]; isKk: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tr = (ru: string, kk: string) => (isKk ? kk : ru);
  if (!names.length) return null;

  const run = (key: string, action: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusyKey(key);
    setError(null);
    start(async () => {
      const res = await action();
      if (!res.ok) setError(res.error ?? tr("Ошибка", "Қате"));
      else router.refresh();
      setBusyKey(null);
    });
  };

  return (
    <section className="space-y-3 rounded-xl border border-warning/40 bg-warning-soft/40 p-4" aria-labelledby="unknown-names-h">
      <div>
        <h2 id="unknown-names-h" className="text-base font-semibold">{tr("Неизвестные имена из ДЗ", "ҮТ-дағы белгісіз есімдер")}</h2>
        <p className="text-xs text-muted-foreground">
          {tr(
            "Эти ФИО ученики ввели сами, их нет в списке класса. Добавьте ученика или укажите, кто это, — опечатки не попадут в журнал.",
            "Бұл аты-жөндерді оқушылар өздері енгізген, олар сынып тізімінде жоқ. Оқушыны қосыңыз немесе кім екенін көрсетіңіз — қате жазылғандар журналға түспейді.",
          )}
        </p>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
        {names.map((n) => {
          const key = `${n.className}::${n.fullName}`;
          const classmates = roster.filter((r) => r.className === n.className);
          const busy = pending && busyKey === key;
          return (
            <li key={key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
              <span>
                <span className="font-semibold">{n.fullName}</span>
                <span className="text-xs text-muted-foreground"> · {n.className} · {tr("попыток", "әрекет")} {n.attempts}</span>
              </span>
              <span className="flex flex-wrap items-center gap-2">
                {classmates.length > 0 && (
                  <select
                    aria-label={tr(`Сопоставить «${n.fullName}» с учеником`, `«${n.fullName}» есімін оқушымен сәйкестендіру`)}
                    className="h-8 rounded-md border border-border bg-surface px-2 text-xs"
                    defaultValue=""
                    disabled={pending}
                    onChange={(e) => {
                      const studentId = e.target.value;
                      if (studentId) run(key, () => matchUnknownNameAction({ fullName: n.fullName, studentId }));
                    }}
                  >
                    <option value="">{tr("Это ученик…", "Бұл оқушы…")}</option>
                    {classmates.map((c) => (
                      <option key={c.id} value={c.id}>{c.fullName}</option>
                    ))}
                  </select>
                )}
                <Button size="sm" variant="outline" disabled={pending} onClick={() => run(key, () => confirmUnknownNameAction({ fullName: n.fullName, className: n.className }))}>
                  {busy ? <Loader2 className="animate-spin" /> : <UserPlus />}
                  {tr("Добавить в класс", "Сыныпқа қосу")}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
