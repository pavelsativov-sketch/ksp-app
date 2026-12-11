import Link from "next/link";
import { BarChart3, BookMarked, School } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getDict } from "@/lib/i18n/server";

const LINK = "inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold hover:border-primary/40 hover:text-primary";

/**
 * Экран для пользователя без школы. Журнал и аналитика работают и без школы,
 * поэтому вместо копий этих разделов ведём туда, а школу предлагаем подключить.
 */
export async function NoSchool({ title }: { title?: string } = {}) {
  const isKk = (await getDict()).locale === "kk";
  return (
    <main className="mx-auto max-w-xl px-4 py-12 text-center md:py-16">
      <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary-soft text-primary">
        <School aria-hidden="true" className="size-8" />
      </div>
      {title && <p className="editorial-kicker mt-4">{title}</p>}
      <h1 className="editorial-display mt-2 text-3xl">{isKk ? "Мектепті қосыңыз немесе құрыңыз" : "Подключите школу или создайте её"}</h1>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        {isKk
          ? "Бұл бөлім мектеп деректерімен жұмыс істейді. Директор берген кодпен қосылыңыз немесе мектепті өзіңіз құрыңыз. Жеке журнал мен үлгерім талдауы мектепсіз де қолжетімді."
          : "Этот раздел работает с данными школы. Подключитесь по коду директора или создайте школу сами. Личный журнал и аналитика успеваемости доступны и без школы."}
      </p>
      <Button asChild className="mt-5">
        <Link href="/school/create">{isKk ? "Мектепті құру / қосылу" : "Создать / подключить школу"}</Link>
      </Button>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Link href="/gradebook" className={LINK}>
          <BookMarked aria-hidden="true" className="size-4" /> {isKk ? "Электрондық журнал" : "Электронный журнал"}
        </Link>
        <Link href="/analytics" className={LINK}>
          <BarChart3 aria-hidden="true" className="size-4" /> {isKk ? "Үлгерім талдауы" : "Аналитика успеваемости"}
        </Link>
      </div>
    </main>
  );
}
