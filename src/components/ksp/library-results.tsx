import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PlanListItem } from "@/components/ksp/plans-filter";
import { ClonePlanButton } from "@/components/ksp/clone-plan-button";
import { FavoriteButton } from "@/components/ksp/favorite-button";
import { LIBRARY_PAGE_SIZE, LIBRARY_QUERY_MAX, libraryHref, type LibraryQuery } from "@/lib/library-query";
import { formatDate } from "@/lib/utils";

/** Кто смотрит библиотеку: свои планы и закладки — чтобы показать «Взять себе» и «В избранное». */
export interface LibraryViewer {
  ownIds: string[];
  bookmarkedIds: string[];
}

interface Props {
  query: LibraryQuery;
  subjects: Array<{ id: string; name_ru: string; name_kz?: string | null }>;
  plans: PlanListItem[];
  total: number;
  page: number;
  pages: number;
  locale?: "ru" | "kk";
  viewer?: LibraryViewer | null;
}

const COPY = {
  ru: {
    searchAria: "Поиск в библиотеке", search: "Поиск планов", searchPh: "Название, тема, содержание, предмет…",
    subject: "Предмет", allSubjects: "Все предметы", unknownSubject: "Неизвестный предмет",
    grade: "Класс", allGrades: "Все классы", gradeN: (n: number) => `${n} класс`,
    quarter: "Четверть", allQuarters: "Все четверти", quarterN: (n: number) => `${n} четверть`, noQuarter: "Без четверти",
    language: "Язык", allLanguages: "Все языки",
    dateFrom: "Дата от", dateTo: "Дата до",
    sort: "Сортировка", newest: "Сначала новые", byTitle: "По названию", popularity: "По популярности (лайки)",
    find: "Найти", reset: "Сбросить",
    found: (total: number, from: number, to: number) => `НАЙДЕНО ${total} · ПОКАЗАНО ${from}–${to}`,
    notFound: "Ничего не найдено. Измените запрос или сбросьте фильтры.",
    empty: "Пока нет публичных КСП. Опубликуйте свой первый план, чтобы поделиться с коллегами.",
    noSubject: "Без предмета", noTopic: "Тема урока пока не указана.",
    updated: "Обновлён", likes: "Лайки", likesAria: (n: number) => `Лайков: ${n}`,
    pagesAria: "Страницы библиотеки", prev: "Предыдущая", next: "Следующая", pageOf: (p: number, n: number) => `Страница ${p} из ${n}`,
  },
  kk: {
    searchAria: "Кітапханадан іздеу", search: "Жоспарларды іздеу", searchPh: "Атауы, тақырыбы, мазмұны, пәні…",
    subject: "Пән", allSubjects: "Барлық пәндер", unknownSubject: "Белгісіз пән",
    grade: "Сынып", allGrades: "Барлық сыныптар", gradeN: (n: number) => `${n} сынып`,
    quarter: "Тоқсан", allQuarters: "Барлық тоқсандар", quarterN: (n: number) => `${n} тоқсан`, noQuarter: "Тоқсансыз",
    language: "Тіл", allLanguages: "Барлық тілдер",
    dateFrom: "Күні, бастап", dateTo: "Күні, дейін",
    sort: "Сұрыптау", newest: "Алдымен жаңалары", byTitle: "Атауы бойынша", popularity: "Танымалдығы бойынша (ұнатулар)",
    find: "Іздеу", reset: "Тазалау",
    found: (total: number, from: number, to: number) => `ТАБЫЛДЫ ${total} · КӨРСЕТІЛДІ ${from}–${to}`,
    notFound: "Ештеңе табылмады. Сұрауды өзгертіңіз немесе сүзгілерді тазалаңыз.",
    empty: "Әзірге жария ҚМЖ жоқ. Әріптестермен бөлісу үшін алғашқы жоспарыңызды жариялаңыз.",
    noSubject: "Пәнсіз", noTopic: "Сабақ тақырыбы әлі көрсетілмеген.",
    updated: "Жаңартылды", likes: "Ұнатулар", likesAria: (n: number) => `Ұнатулар: ${n}`,
    pagesAria: "Кітапхана беттері", prev: "Алдыңғы", next: "Келесі", pageOf: (p: number, n: number) => `${n} беттің ${p}-беті`,
  },
};

const selectClass = "mt-1.5 block h-11 w-full rounded-xl border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary";

export function LibraryResults({ query, subjects, plans, total, page, pages, locale = "ru", viewer = null }: Props) {
  const c = COPY[locale];
  const subjectName = (s: Props["subjects"][number]) => (locale === "kk" && s.name_kz ? s.name_kz : s.name_ru);
  const active = Boolean(query.q || query.subject || query.grade || query.quarter || query.language || query.dateFrom || query.dateTo);
  const unknownSubject = query.subject && !subjects.some((s) => s.id === query.subject);
  const own = new Set(viewer?.ownIds ?? []);
  const bookmarked = new Set(viewer?.bookmarkedIds ?? []);
  return <div className="space-y-6">
    <form key={libraryHref(query)} action="/library" method="get" role="search" aria-label={c.searchAria} className="rounded-3xl border border-border bg-surface p-4">
      <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="lg:col-span-2"><label htmlFor="library-q" className="text-sm font-semibold">{c.search}</label><Input id="library-q" name="q" defaultValue={query.q} maxLength={LIBRARY_QUERY_MAX} placeholder={c.searchPh} className="mt-1.5" /></div>
        <div><label htmlFor="library-subject" className="text-sm font-semibold">{c.subject}</label><select id="library-subject" name="subject" defaultValue={query.subject} className={selectClass}><option value="">{c.allSubjects}</option>{unknownSubject && <option value={query.subject}>{c.unknownSubject}</option>}{subjects.map((s) => <option key={s.id} value={s.id}>{subjectName(s)}</option>)}</select></div>
        <div><label htmlFor="library-grade" className="text-sm font-semibold">{c.grade}</label><select id="library-grade" name="grade" defaultValue={query.grade} className={selectClass}><option value="">{c.allGrades}</option>{Array.from({ length: 11 }, (_, i) => i + 1).map((grade) => <option key={grade} value={grade}>{c.gradeN(grade)}</option>)}</select></div>
        <div><label htmlFor="library-quarter" className="text-sm font-semibold">{c.quarter}</label><select id="library-quarter" name="quarter" defaultValue={query.quarter} className={selectClass}><option value="">{c.allQuarters}</option>{[1, 2, 3, 4].map((q) => <option key={q} value={q}>{c.quarterN(q)}</option>)}<option value="none">{c.noQuarter}</option></select></div>
        <div><label htmlFor="library-language" className="text-sm font-semibold">{c.language}</label><select id="library-language" name="language" defaultValue={query.language} className={selectClass}><option value="">{c.allLanguages}</option><option value="ru">Русский</option><option value="kz">Қазақша</option></select></div>
        <div><label htmlFor="library-dateFrom" className="text-sm font-semibold">{c.dateFrom}</label><Input id="library-dateFrom" name="dateFrom" type="date" defaultValue={query.dateFrom} className="mt-1.5" /></div>
        <div><label htmlFor="library-dateTo" className="text-sm font-semibold">{c.dateTo}</label><Input id="library-dateTo" name="dateTo" type="date" defaultValue={query.dateTo} className="mt-1.5" /></div>
        <div><label htmlFor="library-sort" className="text-sm font-semibold">{c.sort}</label><select id="library-sort" name="sort" defaultValue={query.sort} className={selectClass}><option value="newest">{c.newest}</option><option value="title">{c.byTitle}</option><option value="popularity">{c.popularity}</option></select></div>
        <div className="flex flex-wrap gap-2"><Button type="submit">{c.find}</Button><Button asChild variant="ghost"><Link href="/library">{c.reset}</Link></Button></div>
      </div>
    </form>
    <p role="status" aria-live="polite" className="tabular-nums text-xs text-muted-foreground">{c.found(total, total ? (page - 1) * LIBRARY_PAGE_SIZE + 1 : 0, (page - 1) * LIBRARY_PAGE_SIZE + plans.length)}</p>
    {plans.length === 0 ? <div className="rounded-3xl border border-dashed border-border-strong bg-surface px-6 py-14 text-center text-sm text-muted-foreground">{active ? c.notFound : c.empty}</div> : <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{plans.map((p) => <article key={p.id} className="flex min-h-60 flex-col rounded-3xl border border-border bg-surface p-6">
      <p className="text-xs font-semibold text-cyan-foreground">{p.subject_name ?? c.noSubject} · {c.gradeN(p.grade)}{p.quarter ? ` · ${c.quarterN(p.quarter)}` : ""}</p>
      <h2 className="mt-5 text-xl font-bold"><Link href={`/plans/${p.id}`} className="hover:text-primary hover:underline">{p.title}</Link></h2>
      <p className="mt-2 mb-4 line-clamp-2 text-sm text-muted-foreground">{p.topic || c.noTopic}</p>
      <div className="mt-auto flex justify-between border-t border-border pt-4 text-xs text-muted-foreground"><span>{c.updated} {formatDate(p.updated_at)}</span><span aria-label={c.likesAria(p.likes ?? 0)}>{c.likes}: {p.likes ?? 0}</span></div>
      {viewer && <div className="mt-3 flex flex-wrap items-center gap-2">
        {!own.has(p.id) && <ClonePlanButton planId={p.id} take size="sm" variant="secondary" />}
        <FavoriteButton planId={p.id} initiallyBookmarked={bookmarked.has(p.id)} />
      </div>}
    </article>)}</div>}
    {pages > 1 && <nav aria-label={c.pagesAria} className="flex flex-wrap items-center justify-center gap-4">
      {page > 1 && <Button asChild variant="outline"><Link href={libraryHref(query, page - 1)} rel="prev">{c.prev}</Link></Button>}
      <span aria-current="page" className="text-sm">{c.pageOf(page, pages)}</span>
      {page < pages && <Button asChild variant="outline"><Link href={libraryHref(query, page + 1)} rel="next">{c.next}</Link></Button>}
    </nav>}
  </div>;
}
