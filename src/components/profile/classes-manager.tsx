"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Users } from "lucide-react";
import {
  addAllGradesAction,
  addClassAction,
  deleteClassAction,
  updateClassAction,
} from "@/app/actions/classes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import type { SubgroupMode, TeacherClass } from "@/lib/classes";

/**
 * Классы и группы учителя с составом (всего учеников, мальчики/девочки, подгруппы)
 * и прямым переходом в электронный журнал класса.
 */
export function ClassesManager({ classes }: { classes: TeacherClass[] }) {
  const { t } = useUiLocale();
  const c = t.classes;
  const router = useRouter();
  const [name, setName] = useState("");
  const [grade, setGrade] = useState<string>("");
  const [studentsCount, setStudentsCount] = useState("");
  const [boysCount, setBoysCount] = useState("");
  const [girlsCount, setGirlsCount] = useState("");
  const [subgroupMode, setSubgroupMode] = useState<SubgroupMode>("none");
  const [sg1Name, setSg1Name] = useState("");
  const [sg1Count, setSg1Count] = useState("");
  const [sg2Name, setSg2Name] = useState("");
  const [sg2Count, setSg2Count] = useState("");
  const [letter, setLetter] = useState("");
  const [state, setState] = useState<{ error?: string; info?: string }>({});
  const [pending, startTransition] = useTransition();

  function handleBoysChange(val: string) {
    setBoysCount(val);
    const b = Number(val);
    const g = Number(girlsCount);
    if (val !== "" && girlsCount !== "" && Number.isInteger(b) && Number.isInteger(g) && b >= 0 && g >= 0) {
      setStudentsCount(String(b + g));
    }
  }

  function handleGirlsChange(val: string) {
    setGirlsCount(val);
    const b = Number(boysCount);
    const g = Number(val);
    if (boysCount !== "" && val !== "" && Number.isInteger(b) && Number.isInteger(g) && b >= 0 && g >= 0) {
      setStudentsCount(String(b + g));
    }
  }

  function handleSubgroupModeChange(nextMode: SubgroupMode) {
    setSubgroupMode(nextMode);
    if (nextMode === "numbered") {
      setSg1Name(c.subgroup1Placeholder);
      setSg2Name(c.subgroup2Placeholder);
      const total = Number(studentsCount);
      if (studentsCount && Number.isInteger(total) && total > 0) {
        setSg1Count(String(Math.ceil(total / 2)));
        setSg2Count(String(Math.floor(total / 2)));
      }
    } else if (nextMode === "gender") {
      setSg1Name(c.boysLabel);
      setSg2Name(c.girlsLabel);
      setSg1Count(boysCount);
      setSg2Count(girlsCount);
    } else {
      setSg1Name("");
      setSg2Name("");
      setSg1Count("");
      setSg2Count("");
    }
  }

  function submit(action: (prev: typeof state, form: FormData) => Promise<typeof state>, resetOnOk = false) {
    return (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      setState({});
      const formData = new FormData(e.currentTarget);
      startTransition(async () => {
        const res = await action(state, formData);
        setState(res);
        if (resetOnOk && !res.error) {
          setName("");
          setGrade("");
          setStudentsCount("");
          setBoysCount("");
          setGirlsCount("");
          setSubgroupMode("none");
          setSg1Name("");
          setSg1Count("");
          setSg2Name("");
          setSg2Count("");
        }
        router.refresh();
      });
    };
  }

  const canAdd = name.trim().length > 0;

  return (
    <section aria-labelledby="classes-title" className="space-y-4">
      <div>
        <p className="editorial-kicker">{c.kicker}</p>
        <h2 id="classes-title" className="text-xl font-semibold">{c.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{c.lead}</p>
      </div>

      <form className="space-y-3 rounded-xl border border-border bg-surface p-4" onSubmit={submit(addClassAction, true)}>
        <div className="grid gap-3 sm:grid-cols-[1fr_9rem_auto]">
          <div className="space-y-1.5">
            <Label htmlFor="class-name">{c.nameLabel}</Label>
            <Input
              id="class-name"
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={c.namePh}
              maxLength={60}
              disabled={pending}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="class-grade">{c.gradeLabel}</Label>
            <select
              id="class-grade"
              name="grade"
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              disabled={pending}
              className="h-10 w-full rounded-control border border-border bg-surface px-3 text-sm"
            >
              <option value="">{c.notAClass}</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <Button type="submit" disabled={pending || !canAdd}>{pending ? c.saving : c.add}</Button>
          </div>
        </div>

        {/* Контингент класса: всего, мальчики/девочки, подгруппы */}
        <div className="grid gap-3 pt-1 sm:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="class-total" className="text-xs text-muted-foreground">{c.studentsTotalLabel}</Label>
            <Input
              id="class-total"
              name="studentsCount"
              type="number"
              min={0}
              max={60}
              value={studentsCount}
              onChange={(e) => setStudentsCount(e.target.value)}
              placeholder="26"
              disabled={pending}
              className="h-9 text-sm"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="class-boys" className="text-xs text-muted-foreground">{c.boysLabel}</Label>
            <Input
              id="class-boys"
              name="boysCount"
              type="number"
              min={0}
              max={60}
              value={boysCount}
              onChange={(e) => handleBoysChange(e.target.value)}
              placeholder="14"
              disabled={pending}
              className="h-9 text-sm"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="class-girls" className="text-xs text-muted-foreground">{c.girlsLabel}</Label>
            <Input
              id="class-girls"
              name="girlsCount"
              type="number"
              min={0}
              max={60}
              value={girlsCount}
              onChange={(e) => handleGirlsChange(e.target.value)}
              placeholder="12"
              disabled={pending}
              className="h-9 text-sm"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="class-subgroups" className="text-xs text-muted-foreground">{c.subgroupsLabel}</Label>
            <select
              id="class-subgroups"
              name="subgroupMode"
              value={subgroupMode}
              onChange={(e) => handleSubgroupModeChange(e.target.value as SubgroupMode)}
              disabled={pending}
              className="h-9 w-full rounded-control border border-border bg-surface px-2.5 text-sm"
            >
              <option value="none">{c.subgroupNone}</option>
              <option value="numbered">{c.subgroupNumbered}</option>
              <option value="gender">{c.subgroupGender}</option>
            </select>
          </div>
        </div>

        {subgroupMode !== "none" && (
          <div className="grid gap-2 rounded-lg border border-border/70 bg-muted/30 p-3 sm:grid-cols-2">
            <div className="flex items-center gap-2">
              <Input
                name="subgroup1Name"
                value={sg1Name}
                onChange={(e) => setSg1Name(e.target.value)}
                placeholder={subgroupMode === "gender" ? c.boysLabel : c.subgroup1Placeholder}
                maxLength={40}
                disabled={pending}
                className="h-8 text-xs"
              />
              <Input
                name="subgroup1Count"
                type="number"
                min={0}
                max={60}
                value={sg1Count}
                onChange={(e) => setSg1Count(e.target.value)}
                placeholder="13"
                disabled={pending}
                className="h-8 w-20 text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <Input
                name="subgroup2Name"
                value={sg2Name}
                onChange={(e) => setSg2Name(e.target.value)}
                placeholder={subgroupMode === "gender" ? c.girlsLabel : c.subgroup2Placeholder}
                maxLength={40}
                disabled={pending}
                className="h-8 text-xs"
              />
              <Input
                name="subgroup2Count"
                type="number"
                min={0}
                max={60}
                value={sg2Count}
                onChange={(e) => setSg2Count(e.target.value)}
                placeholder="13"
                disabled={pending}
                className="h-8 w-20 text-xs"
              />
            </div>
          </div>
        )}

        {state.error && <p role="alert" className="text-xs text-red-600">{state.error}</p>}
        {state.info && <p role="status" className="text-xs text-green-700">{state.info}</p>}
      </form>

      <details className="rounded-xl border border-border bg-surface p-4">
        <summary className="cursor-pointer text-sm font-medium">{c.bulkTitle}</summary>
        <p className="mt-2 text-xs text-muted-foreground">{c.bulkLead}</p>
        <form className="mt-3 flex items-end gap-2" onSubmit={submit(addAllGradesAction)}>
          <div className="w-28 space-y-1.5">
            <Label htmlFor="class-letter">{c.letterLabel}</Label>
            <Input id="class-letter" name="letter" value={letter} onChange={(e) => setLetter(e.target.value)} placeholder={c.letterPh} maxLength={3} disabled={pending} />
          </div>
          <Button type="submit" variant="outline" disabled={pending}>{c.bulkAdd}</Button>
        </form>
      </details>

      {classes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          {c.empty}
        </p>
      ) : (
        <ul className="space-y-2">
          {classes.map((cls) => (
            <ClassRow key={cls.id} cls={cls} disabled={pending} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ClassRow({ cls, disabled }: { cls: TeacherClass; disabled: boolean }) {
  const { t } = useUiLocale();
  const c = t.classes;
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(cls.name);
  const [grade, setGrade] = useState(cls.grade !== null ? String(cls.grade) : "");
  const [studentsCount, setStudentsCount] = useState(cls.studentsCount !== null ? String(cls.studentsCount) : "");
  const [boysCount, setBoysCount] = useState(cls.boysCount !== null ? String(cls.boysCount) : "");
  const [girlsCount, setGirlsCount] = useState(cls.girlsCount !== null ? String(cls.girlsCount) : "");
  const [subgroupMode, setSubgroupMode] = useState<SubgroupMode>(cls.subgroupMode);
  const [sg1Name, setSg1Name] = useState(cls.subgroups[0]?.name ?? "");
  const [sg1Count, setSg1Count] = useState(cls.subgroups[0]?.count != null ? String(cls.subgroups[0].count) : "");
  const [sg2Name, setSg2Name] = useState(cls.subgroups[1]?.name ?? "");
  const [sg2Count, setSg2Count] = useState(cls.subgroups[1]?.count != null ? String(cls.subgroups[1].count) : "");
  const [state, setState] = useState<{ error?: string; info?: string }>({});
  const [pending, startTransition] = useTransition();

  function resetEdit() {
    setName(cls.name);
    setGrade(cls.grade !== null ? String(cls.grade) : "");
    setStudentsCount(cls.studentsCount !== null ? String(cls.studentsCount) : "");
    setBoysCount(cls.boysCount !== null ? String(cls.boysCount) : "");
    setGirlsCount(cls.girlsCount !== null ? String(cls.girlsCount) : "");
    setSubgroupMode(cls.subgroupMode);
    setSg1Name(cls.subgroups[0]?.name ?? "");
    setSg1Count(cls.subgroups[0]?.count != null ? String(cls.subgroups[0].count) : "");
    setSg2Name(cls.subgroups[1]?.name ?? "");
    setSg2Count(cls.subgroups[1]?.count != null ? String(cls.subgroups[1].count) : "");
    setEditing(false);
  }

  return (
    <li className="space-y-2 rounded-lg border border-border bg-surface px-3 py-2.5">
      {editing ? (
        <form
          className="space-y-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const form = new FormData();
              form.set("classId", cls.id);
              form.set("name", name);
              form.set("grade", grade);
              form.set("studentsCount", studentsCount);
              form.set("boysCount", boysCount);
              form.set("girlsCount", girlsCount);
              form.set("subgroupMode", subgroupMode);
              if (subgroupMode !== "none") {
                form.set("subgroup1Name", sg1Name);
                form.set("subgroup1Count", sg1Count);
                form.set("subgroup2Name", sg2Name);
                form.set("subgroup2Count", sg2Count);
              }
              const res = await updateClassAction({}, form);
              setState(res);
              if (!res.error) setEditing(false);
              router.refresh();
            });
          }}
        >
          <div className="grid gap-2 sm:grid-cols-5">
            <Input
              aria-label={c.nameLabel}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              autoFocus
              disabled={pending}
              className="h-9 sm:col-span-2"
            />
            <select
              aria-label={c.gradeLabel}
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              disabled={pending}
              className="h-9 rounded-control border border-border bg-surface px-2 text-sm"
            >
              <option value="">{c.notAClass}</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
            <Input
              aria-label={c.studentsTotalLabel}
              type="number"
              min={0}
              max={60}
              value={studentsCount}
              onChange={(e) => setStudentsCount(e.target.value)}
              placeholder={c.studentsTotalLabel}
              disabled={pending}
              className="h-9"
            />
            <select
              aria-label={c.subgroupsLabel}
              value={subgroupMode}
              onChange={(e) => {
                const next = e.target.value as SubgroupMode;
                setSubgroupMode(next);
                if (next === "numbered" && !sg1Name) {
                  setSg1Name(c.subgroup1Placeholder);
                  setSg2Name(c.subgroup2Placeholder);
                } else if (next === "gender" && !sg1Name) {
                  setSg1Name(c.boysLabel);
                  setSg2Name(c.girlsLabel);
                }
              }}
              disabled={pending}
              className="h-9 rounded-control border border-border bg-surface px-2 text-xs"
            >
              <option value="none">{c.subgroupNone}</option>
              <option value="numbered">{c.subgroupNumbered}</option>
              <option value="gender">{c.subgroupGender}</option>
            </select>
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            <Input
              aria-label={c.boysLabel}
              type="number"
              min={0}
              max={60}
              value={boysCount}
              onChange={(e) => setBoysCount(e.target.value)}
              placeholder={c.boysLabel}
              disabled={pending}
              className="h-8 text-xs"
            />
            <Input
              aria-label={c.girlsLabel}
              type="number"
              min={0}
              max={60}
              value={girlsCount}
              onChange={(e) => setGirlsCount(e.target.value)}
              placeholder={c.girlsLabel}
              disabled={pending}
              className="h-8 text-xs"
            />
            {subgroupMode !== "none" && (
              <>
                <div className="flex gap-1">
                  <Input
                    value={sg1Name}
                    onChange={(e) => setSg1Name(e.target.value)}
                    placeholder={c.subgroup1Placeholder}
                    className="h-8 text-xs"
                    disabled={pending}
                  />
                  <Input
                    type="number"
                    min={0}
                    max={60}
                    value={sg1Count}
                    onChange={(e) => setSg1Count(e.target.value)}
                    placeholder="№"
                    className="h-8 w-16 text-xs"
                    disabled={pending}
                  />
                </div>
                <div className="flex gap-1">
                  <Input
                    value={sg2Name}
                    onChange={(e) => setSg2Name(e.target.value)}
                    placeholder={c.subgroup2Placeholder}
                    className="h-8 text-xs"
                    disabled={pending}
                  />
                  <Input
                    type="number"
                    min={0}
                    max={60}
                    value={sg2Count}
                    onChange={(e) => setSg2Count(e.target.value)}
                    placeholder="№"
                    className="h-8 w-16 text-xs"
                    disabled={pending}
                  />
                </div>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="submit" size="sm" disabled={pending}>{c.save}</Button>
            <Button type="button" size="sm" variant="ghost" onClick={resetEdit} disabled={pending}>
              {c.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{cls.name}</span>
              {cls.grade === null && (
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{c.groupBadge}</span>
              )}
              {cls.studentsCount !== null && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                  <Users className="size-3" /> {cls.studentsCount} {c.studentsShort}
                </span>
              )}
              {(cls.boysCount !== null || cls.girlsCount !== null) && (
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                  {c.boysShort}: {cls.boysCount ?? "—"} · {c.girlsShort}: {cls.girlsCount ?? "—"}
                </span>
              )}
            </div>
            {cls.subgroups.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {cls.subgroups.map((sg) => (
                  <Link
                    key={sg.id}
                    href={`/gradebook?class=${encodeURIComponent(cls.name)}&subgroup=${encodeURIComponent(sg.id)}`}
                    className="rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground hover:border-primary/40 hover:text-primary"
                  >
                    {sg.name}{sg.count !== null && sg.count !== undefined ? `: ${sg.count}` : ""}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <Button asChild size="sm" variant="outline">
            <Link href={`/gradebook?class=${encodeURIComponent(cls.name)}`}>
              {c.openJournal}
            </Link>
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)} disabled={disabled}>
            {c.edit}
          </Button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                const form = new FormData();
                form.set("classId", cls.id);
                setState(await deleteClassAction({}, form));
                router.refresh();
              });
            }}
          >
            <Button type="submit" size="sm" variant="ghost" disabled={disabled}>{c.delete}</Button>
          </form>
        </div>
      )}
      {state.error && <p role="alert" className="w-full text-xs text-red-600">{state.error}</p>}
      {state.info && <p role="status" className="w-full text-xs text-green-700">{state.info}</p>}
    </li>
  );
}
