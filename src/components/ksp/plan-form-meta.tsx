"use client";

import type { Dispatch, SetStateAction } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { fill } from "@/lib/i18n/dictionaries";
import type { Language, SchoolProfile, SubjectRow, Visibility } from "@/lib/types/ksp";
import type { DraftState } from "./hooks/use-plan-draft";

export interface PlanFormClass {
  id: string;
  name: string;
  studentsCount?: number | null;
  boysCount?: number | null;
  girlsCount?: number | null;
  subgroupsCount?: number;
}

/** Вкладка «Метаданные»: профиль школы, название, предмет, класс, видимость. */
export function PlanFormMetaTab({
  state,
  setState,
  subjects,
  classes,
  showValidation,
  onChooseSchoolProfile,
}: {
  state: DraftState;
  setState: Dispatch<SetStateAction<DraftState>>;
  subjects: SubjectRow[];
  classes: PlanFormClass[];
  showValidation: boolean;
  onChooseSchoolProfile: (profile: SchoolProfile) => void;
}) {
  const { t } = useUiLocale();
  const m = t.planEditor.meta;
  const lf = t.lessonPlan.form;
  const { title, subjectId, grade, quarter, classId, section, visibility, language, content } = state;
  const set = <K extends keyof DraftState>(key: K, value: DraftState[K]) => setState((prev) => ({ ...prev, [key]: value }));
  const selectedClass = classes.find((c) => c.id === classId);
  const classFacts = selectedClass
    ? [
        selectedClass.studentsCount != null ? fill(lf.classStudents, { n: selectedClass.studentsCount }) : null,
        selectedClass.boysCount != null || selectedClass.girlsCount != null
          ? fill(lf.classBoysGirls, { boys: selectedClass.boysCount ?? "—", girls: selectedClass.girlsCount ?? "—" })
          : null,
        selectedClass.subgroupsCount && selectedClass.subgroupsCount > 0 ? fill(lf.classSubgroups, { n: selectedClass.subgroupsCount }) : null,
      ].filter(Boolean)
    : [];

  function chooseClass(value: string) {
    const nextId = value === "none" ? "" : value;
    const chosen = classes.find((c) => c.id === nextId);
    setState((prev) => ({
      ...prev,
      classId: nextId,
      content: chosen
        ? {
            ...prev.content,
            header: {
              ...prev.content.header,
              grade: prev.content.header.grade || chosen.name,
              studentsPresent: prev.content.header.studentsPresent ?? chosen.studentsCount ?? null,
            },
          }
        : prev.content,
    }));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.title}</CardTitle>
        <CardDescription>{m.desc}</CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="md:col-span-2 space-y-1.5">
          <Label>{m.schoolProfile} <span className="text-red-500">*</span></Label>
          <Select value={content.schoolProfile ?? ""} onValueChange={(value) => onChooseSchoolProfile(value as SchoolProfile)}>
            <SelectTrigger aria-label={m.schoolProfile}>
              <SelectValue placeholder={m.schoolProfilePh} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="emn">{m.emn}</SelectItem>
              <SelectItem value="ogn">{m.ogn}</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{m.schoolProfileHint}</p>
        </div>
        <div className="md:col-span-2 space-y-1.5">
          <Label htmlFor="title">
            {m.planTitle} <span className="text-red-500">*</span>
          </Label>
          <Input
            id="title"
            value={title}
            onChange={(e) => set("title", e.target.value)}
            placeholder={m.planTitlePh}
            className={showValidation && !title.trim() ? "border-red-400 focus-visible:ring-red-400" : ""}
            aria-invalid={showValidation && !title.trim()}
          />
        </div>
        <div className="space-y-1.5">
          <Label>{m.subject}</Label>
          <Select value={subjectId} onValueChange={(v) => set("subjectId", v)}>
            <SelectTrigger>
              <SelectValue placeholder={m.subjectPh} />
            </SelectTrigger>
            <SelectContent>
              {subjects.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name_ru}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="grade">{m.grade}</Label>
            <Input
              id="grade"
              type="number"
              min={1}
              max={11}
              value={grade}
              onChange={(e) => {
                const next = Number(e.target.value);
                // Схема сохранения допускает 1–11 (zod) — не даём ввести 12,
                // чтобы ошибка не всплывала только при сохранении.
                if (Number.isInteger(next) && next >= 1 && next <= 11) set("grade", next);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quarter">{m.quarter}</Label>
            <Input
              id="quarter"
              type="number"
              min={1}
              max={4}
              value={quarter ?? ""}
              onChange={(e) => set("quarter", e.target.value ? Number(e.target.value) : null)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>{m.language}</Label>
            <Select value={language} onValueChange={(v) => set("language", v as Language)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ru">{m.langRu}</SelectItem>
                <SelectItem value="kz">{m.langKz}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="section">{m.section}</Label>
          <Input
            id="section"
            value={section}
            onChange={(e) => set("section", e.target.value)}
            placeholder={m.sectionPh}
          />
        </div>
        <div className="space-y-1.5">
          <Label>{m.classGroup}</Label>
          <Select value={classId || "none"} onValueChange={chooseClass}>
            <SelectTrigger>
              <SelectValue placeholder={m.noClass} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{m.noClass}</SelectItem>
              {classes.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                  {c.studentsCount != null ? ` (${fill(lf.classStudents, { n: c.studentsCount })})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {classFacts.length > 0 && <p className="text-xs text-muted-foreground">{classFacts.join(" · ")}</p>}
          {classes.length === 0 && <p className="text-xs text-muted-foreground">{m.classesHint}</p>}
        </div>
        <div className="space-y-1.5">
          <Label>{m.visibility}</Label>
          <Select value={visibility} onValueChange={(v) => set("visibility", v as Visibility)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="private">{m.visPrivate}</SelectItem>
              <SelectItem value="unlisted">{m.visUnlisted}</SelectItem>
              <SelectItem value="public">{m.visPublic}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardContent>
    </Card>
  );
}
