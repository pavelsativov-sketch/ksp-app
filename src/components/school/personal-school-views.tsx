"use client";

import Link from "next/link";
import { BookOpen, GraduationCap, School, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import type { TeacherJournalAnalytics } from "@/lib/journal";

/**
 * Личная сводка учителя без школы. Списки учеников, классов, посещаемости и
 * отчёты здесь больше не дублируются: они живут в Электронном журнале и
 * аналитике, а разделы школы показывают экран «Подключите школу» (NoSchool).
 */
function ConnectSchoolBanner() {
  const { locale } = useUiLocale();
  const isKk = locale === "kk";
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 text-sm">
      <p className="flex min-w-0 items-start gap-2">
        <School aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
        <span>
          <strong>{isKk ? "Мектеп қосылмаған." : "Школа не подключена."}</strong>{" "}
          {isKk
            ? "Төмендегі сандар — сіздің жеке журналыңыздан. Мектепті қосқанда қатысу, КТЖ және мектеп есебі ашылады."
            : "Цифры ниже — из вашего личного журнала. После подключения школы откроются посещаемость, КТП и отчёт школы."}
        </span>
      </p>
      <Button asChild size="sm">
        <Link href="/school/create">{isKk ? "Мектепті құру / қосылу" : "Подключить или создать школу"}</Link>
      </Button>
    </div>
  );
}

/** Учитель школы без права на сводку школы: его журнал + рабочие разделы школы. */
function SchoolTeacherBanner() {
  const { locale } = useUiLocale();
  const isKk = locale === "kk";
  const links: [string, string][] = isKk
    ? [["/school/attendance", "Қатысу"], ["/school/quality", "Үлгерім"], ["/school/curriculum", "КТЖ"]]
    : [["/school/attendance", "Посещаемость"], ["/school/quality", "Успеваемость"], ["/school/curriculum", "КТП"]];
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 text-sm">
      <p className="flex min-w-0 items-start gap-2">
        <School aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
        <span>
          {isKk
            ? "Сандар — сіздің журналыңыздан. Сізге бекітілген сыныптардың белгілері мен КТЖ — мектеп бөлімдерінде."
            : "Цифры — из вашего журнала. Отметки и КТП закреплённых за вами классов — в разделах школы."}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        {links.map(([href, label]) => (
          <Button key={href} asChild size="sm" variant="outline"><Link href={href}>{label}</Link></Button>
        ))}
      </div>
    </div>
  );
}

export function PersonalSchoolDashboard({ data, inSchool = false }: { data: TeacherJournalAnalytics; inSchool?: boolean }) {
  const { locale } = useUiLocale();
  const isKk = locale === "kk";
  const avgQuality =
    data.subjects.length > 0
      ? Math.round(
          data.subjects.reduce((s, item) => s + item.qualityPercent, 0) / data.subjects.length,
        )
      : null;

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 md:px-6">
      <header className="mb-4">
        <p className="editorial-kicker">{isKk ? "Педагог кабинеті" : "Кабинет педагога"}</p>
        <h1 className="editorial-display mt-1 text-3xl">{isKk ? "Сыныптар, журнал және КТЖ шолуы" : "Обзор классов, журнала и КТП"}</h1>
      </header>
      {inSchool ? <SchoolTeacherBanner /> : <ConnectSchoolBanner />}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <CardDescription className="flex items-center gap-1.5">
            <Users className="size-4 text-primary" /> {isKk ? "Базадағы оқушылар" : "Учеников в базе"}
          </CardDescription>
          <CardTitle className="mt-1 text-2xl">{data.students.length}</CardTitle>
        </Card>
        <Card className="p-4">
          <CardDescription className="flex items-center gap-1.5">
            <School className="size-4 text-primary" /> {isKk ? "Сыныптар" : "Классов"}
          </CardDescription>
          <CardTitle className="mt-1 text-2xl">{data.classes.length}</CardTitle>
        </Card>
        <Card className="p-4">
          <CardDescription className="flex items-center gap-1.5">
            <GraduationCap className="size-4 text-primary" /> {isKk ? "Білім сапасы (≥7 б.)" : "Качество знаний (≥7 б.)"}
          </CardDescription>
          <CardTitle className="mt-1 text-2xl">
            {avgQuality === null ? "—" : `${avgQuality}%`}
          </CardTitle>
        </Card>
        <Card className="p-4">
          <CardDescription className="flex items-center gap-1.5">
            <BookOpen className="size-4 text-primary" /> {isKk ? "ҚМЖ / КТЖ жоспарлары" : "Планы КСП / КТП"}
          </CardDescription>
          <CardTitle className="mt-1 text-2xl">
            {data.plansCount} / {data.ktpCount}
          </CardTitle>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{isKk ? "Журнал бойынша қатысу" : "Посещаемость по журналу"}</CardTitle>
            <CardDescription>{isKk ? "УП — себепті, НП — себепсіз, Б — ауырып қалу" : "УП — уважительная, НП — неуважительная, Б — по болезни"}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {data.attendance.total === 0 ? (
              <p className="text-muted-foreground">
                {isKk ? "Белгілер әлі жоқ. 1–10 балл немесе сабақтан қалу белгілерін қою үшін " : "Отметок пока нет. Перейдите в "}
                <Link href="/gradebook" className="font-semibold text-primary underline">
                  {isKk ? "Электрондық журналға" : "Электронный журнал"}
                </Link>
                {isKk ? " өтіңіз." : ", чтобы выставить баллы (1–10) или пропуски (УП / НП / Б)."}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg bg-muted p-2.5">
                  <div className="text-xs text-muted-foreground">{isKk ? "Сабақта" : "На уроке"}</div>
                  <div className="text-lg font-bold text-emerald-600">{data.attendance.present}</div>
                </div>
                <div className="rounded-lg bg-muted p-2.5">
                  <div className="text-xs text-muted-foreground">УП</div>
                  <div className="text-lg font-bold">{data.attendance.excused}</div>
                </div>
                <div className="rounded-lg bg-muted p-2.5">
                  <div className="text-xs text-muted-foreground">НП</div>
                  <div className="text-lg font-bold text-destructive">{data.attendance.unexcused}</div>
                </div>
                <div className="rounded-lg bg-muted p-2.5">
                  <div className="text-xs text-muted-foreground">{isKk ? "Ауырған (Б)" : "По болезни (Б)"}</div>
                  <div className="text-lg font-bold">{data.attendance.sick}</div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{isKk ? "Жылдам өту" : "Быстрые переходы"}</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2 text-sm">
            {(isKk
              ? [
                  ["/gradebook", "Электрондық журнал"],
                  ["/analytics", "Үлгерім талдауы"],
                  ["/school/sor-soch", "БЖБ және ТЖБ"],
                  ["/school/iom", "ЖБМ маршруттары"],
                  ["/school/characteristics", "Мінездемелер"],
                  ["/school/ent-modo", "ҰБТ және ББЖМ тренажері"],
                ]
              : [
                  ["/gradebook", "Электронный журнал"],
                  ["/analytics", "Аналитика успеваемости"],
                  ["/school/sor-soch", "СОР и СОЧ"],
                  ["/school/iom", "Маршруты ИОМ"],
                  ["/school/characteristics", "Характеристики"],
                  ["/school/ent-modo", "Тренажёр ЕНТ и МОДО"],
                ]
            ).map(([href, label]) => (
              <Link
                key={href}
                href={href!}
                className="rounded-lg border border-border px-3 py-2 font-medium hover:bg-muted"
              >
                {label}
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
