import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n/server";
import { listFacets, listRecords, listSchoolRecords } from "@/lib/performance/repo";
import { journalHasNewGrades } from "@/lib/performance/from-journal";
import { studentRefMap } from "@/lib/performance/student-ref";
import { JournalSyncBanner } from "@/components/performance/journal-sync-banner";
import { attentionList, classSummary, masteryByStudent, miniGroups, topicRanking } from "@/lib/performance/engine";
import { adviceFor, buildStudentView } from "@/lib/performance/student-view";
import { getPerformanceSettings, thresholdsOf } from "@/lib/performance/settings";
import { loadErrorPatterns } from "@/lib/performance/error-patterns";
import { COL, getDb } from "@/lib/mongo";
import type { SchoolMemberDoc } from "@/lib/school";
import { ImportPanel } from "@/components/performance/import-panel";
import { PerformanceAssistant } from "@/components/performance/ai-assistant";
import { GroupPlanButton } from "@/components/performance/group-plan-button";
import { ExportButtons } from "@/components/performance/export-buttons";
import { AnalyticsFilters } from "@/components/performance/filters";
import { KpiCards } from "@/components/performance/kpi-cards";
import { LineChart, trendSummary } from "@/components/performance/line-chart";
import { TopicRanking } from "@/components/performance/topic-ranking";
import { Heatmap } from "@/components/performance/heatmap";
import { AttentionList } from "@/components/performance/attention-list";
import { ErrorPatternsSection } from "@/components/performance/error-patterns";
import { SettingsCard } from "@/components/performance/settings-card";
import { Section, fmt, fmtPct } from "@/components/performance/perf-ui";

export const dynamic = "force-dynamic";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
type Search = { class?: string | string[]; subject?: string | string[]; from?: string | string[]; to?: string | string[] };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const date = (v: string | string[] | undefined) => {
  const s = one(v);
  return s && ISO_DATE.test(s) ? s : undefined;
};

/** Панель учителя «Умная аналитика успеваемости»: класс × предмет × период. */
export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/analytics");
  const { locale } = await getDict();
  const isKk = locale === "kk";
  const sp = await searchParams;

  // Строгая изоляция роли «Ученик» (3.2): видит ТОЛЬКО свою успеваемость и рекомендации, без чужих учеников и импорта.
  const db = await getDb();
  const memberships = await db.collection<SchoolMemberDoc>(COL.schoolMembers)
    .find({ user_id: user.id })
    .toArray();
  const isOnlyStudent = memberships.length > 0 && memberships.every((m) => m.role === "student");
  if (isOnlyStudent) {
    const linked = memberships.find((m) => m.class_name && m.student_key);
    if (!linked || !linked.class_name || !linked.student_key) {
      return (
        <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 md:px-6">
          <header>
            <p className="editorial-kicker">{isKk ? "Оқушы кабинеті" : "Кабинет ученика"}</p>
            <h1 className="editorial-display mt-1 text-3xl">{isKk ? "Менің үлгерімім" : "Моя успеваемость"}</h1>
          </header>
          <Section title={isKk ? "Профиль әлі байланыстырылмаған" : "Профиль ученика ещё не привязан"}>
            <p className="text-sm text-muted-foreground">
              {isKk
                ? "Мұғалімнен немесе мектеп басшысынан сынып пен оқушы кілтін профиліңізге байланыстыруды сұраңыз."
                : "Попросите учителя или руководителя школы указать ваш класс и ключ ученика в настройках участников школы."}
            </p>
          </Section>
        </main>
      );
    }
    const classRecords = await listSchoolRecords(linked.school_id, { className: linked.class_name });
    const view = buildStudentView(classRecords, linked.class_name, linked.student_key);
    return (
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 md:px-6">
        <header>
          <p className="editorial-kicker">{isKk ? "Оқушы кабинеті" : "Кабинет ученика"} · {linked.class_name}</p>
          <h1 className="editorial-display mt-1 text-3xl">{view?.studentName ?? user.fullName ?? (isKk ? "Менің үлгерімім" : "Моя успеваемость")}</h1>
        </header>
        {!view ? (
          <Section title={isKk ? "Әзірге нәтижелер жоқ" : "Результатов пока нет"}>
            <p className="text-sm text-muted-foreground">
              {isKk ? "Мұғалім бағаларды жүктегеннен кейін сіздің тақырыптарыңыз бен ұсыныстарыңыз осында көрінеді." : "Как только учитель загрузит оценки, здесь появятся ваши темы, пробелы и персональные рекомендации."}
            </p>
          </Section>
        ) : (
          <div className="space-y-4">
            {view.subjects.map((subj) => (
              <Section key={subj.subject} title={`${subj.subject} — ${fmtPct(subj.overall)}`}>
                <p className="mb-3 text-xs text-muted-foreground">
                  {isKk ? "Сынып орташасы" : "Средний по классу"}: {fmtPct(subj.classAvg)}
                </p>
                <div className="space-y-2">
                  {subj.topics.map((t) => (
                    <div key={t.topic} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
                      <span>{t.topic}</span>
                      <span className="font-mono font-semibold">{fmt(t.pct)}%</span>
                    </div>
                  ))}
                </div>
                {subj.weak.length > 0 && (
                  <div className="mt-4 space-y-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                    <p className="font-semibold">{isKk ? "Қайталау ұсыныстары:" : "Рекомендации на повторение:"}</p>
                    {subj.weak.map((w) => (
                      <p key={w.topic}>• {adviceFor(w.topic, w.level, isKk ? "kk" : "ru")}</p>
                    ))}
                  </div>
                )}
              </Section>
            ))}
          </div>
        )}
      </main>
    );
  }

  // «Единая база»: рендер только проверяет, есть ли новые оценки; пересборка — по кнопке (POST).
  const [facets, journalChanged] = await Promise.all([
    listFacets(user.id),
    journalHasNewGrades(user.id).catch((error) => {
      console.error("[analytics] journal check failed:", error instanceof Error ? error.message : error);
      return false;
    }),
  ]);
  const syncBanner = journalChanged ? <JournalSyncBanner isKk={isKk} /> : null;

  const header = (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="editorial-kicker">{isKk ? "Үлгерім" : "Успеваемость"}</p>
        <h1 className="editorial-display mt-1 text-3xl">{isKk ? "Үлгерімді ақылды талдау" : "Умная аналитика успеваемости"}</h1>
      </div>
      <nav className="flex flex-wrap gap-2 text-sm">
        <Link href="/analytics/import" className="rounded-lg border border-border px-3 py-2 font-semibold hover:bg-muted">{isKk ? "Деректерді импорттау" : "Импорт данных"}</Link>
        <Link href="/analytics/school" className="rounded-lg border border-border px-3 py-2 font-semibold hover:bg-muted">{isKk ? "Мектеп жиынтығы" : "Сводка школы"}</Link>
      </nav>
    </header>
  );

  if (!facets.classes.length) {
    return (
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 md:px-6">
        {header}
        {syncBanner}
        <Section title={isKk ? "Әзірге деректер жоқ" : "Данных пока нет"}>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {isKk
              ? "Бағаларды Excel/CSV журналынан немесе BilimClass-тан жүктеңіз. Жүйе әр оқушының әр тақырыпты меңгеруін есептейді, олқылықтарды, төмендеуді және қосымша сабаққа топтарды көрсетеді."
              : "Загрузите оценки из Excel/CSV-журнала или BilimClass. Система посчитает освоение каждой темы каждым учеником, покажет пробелы, снижение и соберёт мини-группы для доп. занятий."}
          </p>
          <div className="mt-4"><ImportPanel compact /></div>
          <Link href="/analytics/import" className="mt-4 inline-block rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover">
            {isKk ? "Импорт және демо-деректер" : "Импорт и демо-данные"}
          </Link>
        </Section>
      </main>
    );
  }

  const cls = facets.classes.find((c) => c.className === one(sp.class)) ?? facets.classes[0]!;
  const className = cls.className;
  const subject = cls.subjects.find((s) => s === one(sp.subject)) ?? cls.subjects[0] ?? "";
  const from = date(sp.from);
  const to = date(sp.to);
  const [records, settings] = await Promise.all([listRecords(user.id, { className, subject, from, to }), getPerformanceSettings(user.id)]);
  const th = thresholdsOf(settings);

  const summary = classSummary(records, th);
  const ranking = topicRanking(records, th);
  const topicsByDate = [...ranking].sort((a, b) => a.firstDate.localeCompare(b.firstDate) || a.topic.localeCompare(b.topic, "ru")).map((t) => t.topic);
  const students = masteryByStudent(records, th);
  const attention = attentionList(records, th);
  const groups = miniGroups(records, 2, th);
  const errorPatterns = records.length
    ? await loadErrorPatterns(user.id, className, subject, new Set(students.map((s) => s.studentKey)))
    : { common: [], repeated: [] };
  const studentQuery = `?${new URLSearchParams({ class: className, subject }).toString()}`;
  // В URL — непрозрачный id ученика, не ФИО.
  const refs = studentRefMap(user.id, className, students.map((s) => s.studentKey));
  const struggling = ranking.filter((t) => t.shareBelowGap >= 50).length;

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 md:px-6">
      {header}
      {syncBanner}
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-card border border-border bg-surface p-4 shadow-card">
        <AnalyticsFilters facets={facets} className={className} subject={subject} from={from} to={to} isKk={isKk} />
        <ExportButtons className={className} subject={subject} />
      </div>
      <SettingsCard initial={settings} isKk={isKk} />

      {!records.length ? (
        <Section title={isKk ? "Таңдалған кезеңде деректер жоқ" : "За выбранный период данных нет"}>
          <p className="text-sm text-muted-foreground">{isKk ? "Кезеңді кеңейтіңіз немесе басқа сыныпты таңдаңыз." : "Расширьте период или выберите другой класс."}</p>
        </Section>
      ) : (
        <>
          <KpiCards summary={summary} isKk={isKk} />

          <div className="grid gap-6 lg:grid-cols-2">
            <Section
              title={isKk ? "Сынып динамикасы" : "Динамика класса"}
              hint={isKk ? "апта бойынша сыныптың орташа меңгеруі" : "средний % освоения класса по неделям"}
            >
              <LineChart
                isKk={isKk}
                levels={th}
                ariaLabel={`${isKk ? "Сынып динамикасы" : "Динамика класса"}: ${trendSummary(summary.trend.points, summary.trend.slopePerWeek, isKk)}`}
                series={[{ label: `${className} · ${subject}`, points: summary.trend.points, primary: true }]}
              />
              <p className="mt-2 text-xs text-muted-foreground">{trendSummary(summary.trend.points, summary.trend.slopePerWeek, isKk)}</p>
            </Section>
            <Section
              title={isKk ? "Назар аударуды қажет етеді" : "Требует внимания"}
              hint={isKk ? `тек фактілер: төмендеу, ${th.gap}%-дан төмен тақырыптар, қалдырулар` : `только факты: снижение, темы ниже ${th.gap}%, пропуски`}
            >
              <AttentionList items={attention} refs={refs} studentQuery={studentQuery} isKk={isKk} />
            </Section>
          </div>

          <Section
            title={isKk ? "Тақырыптар рейтингі" : "Рейтинг тем"}
            hint={
              isKk
                ? `қиыннан жеңілге қарай${struggling ? ` · ${struggling} тақырыпты сыныптың жартысынан көбі меңгермеген` : ""}`
                : `от самой трудной к самой лёгкой${struggling ? ` · ${struggling} тем(ы) не освоила половина класса и больше` : ""}`
            }
          >
            <TopicRanking topics={ranking} isKk={isKk} levels={th} />
          </Section>

          <Section
            title={isKk ? "Жылу картасы: оқушылар × тақырыптар" : "Тепловая карта: ученики × темы"}
            hint={isKk ? "тақырыптар өту ретімен; оқушы атын басыңыз — жеке бет" : "темы в порядке прохождения; имя ученика — личная страница"}
          >
            <Heatmap students={students} topics={topicsByDate} refs={refs} studentQuery={studentQuery} isKk={isKk} levels={th} />
          </Section>

          <Section
            title={isKk ? "Қосымша сабаққа шағын топтар" : "Мини-группы для доп. занятий"}
            hint={isKk ? `бір тақырыптан олқылығы бар оқушылар (< ${th.gap}%)` : `ученики с пробелом в одной и той же теме (< ${th.gap}%)`}
          >
            {groups.length ? (
              <ul className="grid gap-3 md:grid-cols-2">
                {groups.map((g) => (
                  <li key={g.topic} className="rounded-lg border border-line p-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold">{g.topic}</p>
                      <p className="text-xs text-muted-foreground">
                        {isKk ? `${g.students.length} оқушы · орташа ${fmtPct(g.avgPct)}` : `${g.students.length} уч. · среднее ${fmtPct(g.avgPct)}`}
                      </p>
                    </div>
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {g.students.map((s) => (
                        <li key={s.studentKey}>
                          <Link
                            href={`/analytics/student/${refs[s.studentKey]}${studentQuery}`}
                            className="inline-block rounded-md bg-muted px-2 py-0.5 text-xs hover:bg-primary-soft"
                          >
                            {s.studentName} · {fmt(s.pct)}%
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3">
                      <GroupPlanButton className={className} subject={subject} topic={g.topic} studentKeys={g.students.map((s) => s.studentKey)} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{isKk ? "Ортақ олқылығы бар топтар жоқ." : "Групп с общим пробелом нет."}</p>
            )}
          </Section>

          <ErrorPatternsSection patterns={errorPatterns} refs={refs} studentQuery={studentQuery} isKk={isKk} />

          <PerformanceAssistant className={className} subject={subject} />

          <p className="rounded-lg border border-dashed border-border px-4 py-3 text-xs text-muted-foreground">
            {isKk
              ? "ЖИ баға қоймайды және сыртқы провайдерлерге оқушылардың аты-жөнін жібермейді (тек S1… белгілері мен расталған сандар). "
              : "ИИ не ставит оценки и не отправляет внешним провайдерам ФИО учеников (только метки S1… и проверенные цифры). "}
            <Link href="/privacy/access" className="underline underline-offset-2 hover:text-foreground">
              {isKk ? "Деректерді кім көреді" : "Кто видит данные"}
            </Link>
          </p>
        </>
      )}
    </main>
  );
}
