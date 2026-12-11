import { redirect } from "next/navigation";
import Link from "next/link";
import { Archive, FolderOpen, Search } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { isMongoConfigured } from "@/lib/mongo";
import { listKits, type KitRow } from "@/lib/kits";
import { listMaterialsByLesson, type LessonMaterialsGroup } from "@/lib/materials/plan-materials";
import { listSubjects } from "@/lib/plans-repo";
import { classNameMap } from "@/lib/classes";
import type { MaterialKind } from "@/lib/types/ksp";
import { KitList } from "@/components/kits/kit-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { getDict } from "@/lib/i18n/server";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const { t } = await getDict();
  return { title: `${t.nav.kits} — Mekty` };
}

const COPY = {
  ru: {
    title: "Мои материалы",
    lead: "Всё, что вы создали для уроков: рабочие листы, карточки, кроссворды, презентации. Материалы сгруппированы по урокам и хранятся в самом уроке.",
    search: "Поиск по теме урока или материалу",
    find: "Найти",
    reset: "Сбросить",
    open: "Открыть урок",
    zip: "Скачать всё (.zip)",
    grade: "класс",
    updated: "Обновлено",
    empty: "Материалов пока нет. Откройте урок и создайте рабочий лист, карточки или презентацию в блоке «Комплект урока» — они появятся здесь.",
    emptyCta: "К моим урокам",
    notFound: (q: string) => `По запросу «${q}» ничего не найдено.`,
    loadError: "Не удалось загрузить материалы. Обновите страницу через минуту.",
    savedKits: "Сохранённые комплекты",
    savedKitsLead: "Комплекты, сохранённые раньше из предпросмотра. Их можно скачать одним Word-файлом.",
    kinds: {
      worksheet: "Рабочий лист", oop_sheet: "Лист ООП", group_cards: "Карточки для групп", pair_cards: "Карточки для пар",
      crossword: "Кроссворд", flashcards: "Карточки в тетрадь", deck: "Презентация", interactive: "Интерактив",
    } satisfies Record<MaterialKind, string>,
  },
  kk: {
    title: "Менің материалдарым",
    lead: "Сабақтарға жасағаныңыздың бәрі: жұмыс парақтары, карточкалар, сөзжұмбақтар, презентациялар. Материалдар сабақ бойынша топталып, сабақтың өзінде сақталады.",
    search: "Сабақ тақырыбы немесе материал бойынша іздеу",
    find: "Іздеу",
    reset: "Тазалау",
    open: "Сабақты ашу",
    zip: "Барлығын жүктеу (.zip)",
    grade: "сынып",
    updated: "Жаңартылды",
    empty: "Әзірге материал жоқ. Сабақты ашып, «Сабақ жинағы» блогында жұмыс парағын, карточка немесе презентация жасаңыз — олар осында шығады.",
    emptyCta: "Сабақтарыма",
    notFound: (q: string) => `«${q}» сұрауы бойынша ештеңе табылмады.`,
    loadError: "Материалдарды жүктеу мүмкін болмады. Бір минуттан соң бетті жаңартыңыз.",
    savedKits: "Сақталған жинақтар",
    savedKitsLead: "Бұрын алдын ала қараудан сақталған жинақтар. Оларды бір Word файлымен жүктеуге болады.",
    kinds: {
      worksheet: "Жұмыс парағы", oop_sheet: "ЕБҚ парағы", group_cards: "Топқа карточкалар", pair_cards: "Жұпқа карточкалар",
      crossword: "Сөзжұмбақ", flashcards: "Жаднама карточкалар", deck: "Презентация", interactive: "Интерактив",
    } satisfies Record<MaterialKind, string>,
  },
};

const QUERY_MAX = 100;

function kitMatches(kit: KitRow, needle: string): boolean {
  return !needle || `${kit.title} ${kit.topic}`.toLocaleLowerCase("ru").includes(needle);
}

/**
 * «Мои материалы»: материалы, созданные в комплектах уроков, по урокам, с поиском.
 * Ниже — комплекты, сохранённые старой кнопкой «Сохранить комплект» (только чтение и скачивание).
 */
export default async function MyMaterialsPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { t, locale } = await getDict();
  const c = COPY[locale];
  if (!isMongoConfigured()) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <Card><CardHeader><CardTitle className="editorial-display text-3xl">{t.dashboard.noMongoTitle}</CardTitle></CardHeader></Card>
      </div>
    );
  }
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/kits");

  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] ?? "" : raw ?? "").trim().slice(0, QUERY_MAX);
  const needle = q.toLocaleLowerCase("ru");

  const [lessons, kits, subjects, classNames] = await Promise.all([
    listMaterialsByLesson(user.id, q).catch((error: unknown): LessonMaterialsGroup[] | null => {
      console.error("My materials load failed", error);
      return null;
    }),
    listKits(user.id).catch(() => [] as KitRow[]),
    listSubjects().catch(() => []),
    classNameMap(user.id).catch(() => ({})),
  ]);
  const subjectNames: Record<string, string> = Object.fromEntries(
    subjects
      .filter((s) => typeof s.name_ru === "string" && s.name_ru !== "")
      .map((s) => [s.id, locale === "kk" && s.name_kz ? s.name_kz : s.name_ru]),
  );
  const shownKits = kits.filter((kit) => kitMatches(kit, needle));
  const nothingAtAll = lessons !== null && lessons.length === 0 && shownKits.length === 0;

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-12 md:px-6 md:py-16">
      <header className="border-b border-border pb-6">
        <h1 className="editorial-display text-4xl">{c.title}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">{c.lead}</p>
      </header>

      <form action="/kits" method="get" role="search" aria-label={c.search} className="flex flex-wrap items-center gap-2">
        <label htmlFor="materials-q" className="sr-only">{c.search}</label>
        <Input id="materials-q" name="q" type="search" defaultValue={q} maxLength={QUERY_MAX} placeholder={c.search} className="min-w-0 flex-1 basis-64" />
        <Button type="submit"><Search /> {c.find}</Button>
        {q && <Button asChild variant="ghost"><Link href="/kits">{c.reset}</Link></Button>}
      </form>

      {lessons === null && (
        <p role="alert" className="rounded-xl border border-danger/40 bg-danger-soft px-4 py-3 text-sm text-danger">{c.loadError}</p>
      )}

      {nothingAtAll && (
        <div className="rounded-3xl border border-dashed border-border-strong bg-surface px-6 py-12 text-center">
          <FolderOpen aria-hidden="true" className="mx-auto size-8 text-primary" />
          <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">{q ? c.notFound(q) : c.empty}</p>
          <Button asChild variant={q ? "ghost" : "default"} className="mt-4">
            <Link href={q ? "/kits" : "/plans"}>{q ? c.reset : c.emptyCta}</Link>
          </Button>
        </div>
      )}

      {lessons && lessons.length > 0 && (
        <ul className="grid gap-3">
          {lessons.map((lesson) => (
            <li key={lesson.planId} className="rounded-2xl border border-border bg-surface p-4 md:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-bold">
                    <Link href={`/plans/${lesson.planId}#materials`} className="hover:text-primary hover:underline" title={c.open}>{lesson.title}</Link>
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {[lesson.subjectId ? subjectNames[lesson.subjectId] : null, `${lesson.grade} ${c.grade}`, `${c.updated} ${formatDate(lesson.updatedAt)}`].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <Button asChild size="sm" variant="outline"><a href={`/api/export/zip/${lesson.planId}`}><Archive /> {c.zip}</a></Button>
              </div>
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {lesson.materials.map((m) => (
                  <li key={m.kind} className="rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary" title={m.title}>
                    {c.kinds[m.kind] ?? m.title}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}

      {shownKits.length > 0 && (
        <section aria-labelledby="saved-kits" className="space-y-3 border-t border-border pt-6">
          <div>
            <h2 id="saved-kits" className="text-lg font-bold">{c.savedKits}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{c.savedKitsLead}</p>
          </div>
          <KitList kits={shownKits} subjectNames={subjectNames} className={classNames} />
        </section>
      )}
    </div>
  );
}
