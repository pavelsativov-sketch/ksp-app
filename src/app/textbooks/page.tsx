import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listSubjects } from "@/lib/plans-repo";
import { getDict } from "@/lib/i18n/server";
import { TextbooksManager } from "@/components/ksp/textbooks-manager";

export const dynamic = "force-dynamic";

const COPY = {
  ru: { kicker: "Контекст для плана", title: "Учебники и материалы", lead: "Подключите учебник из каталога или загрузите свой PDF: при создании КСП учитываются его содержание и терминология." },
  kk: { kicker: "Жоспарға арналған контекст", title: "Оқулықтар мен материалдар", lead: "Каталогтан оқулық қосыңыз немесе өз PDF файлыңызды жүктеңіз: ҚМЖ жасағанда оның мазмұны мен терминологиясы ескеріледі." },
};

export async function generateMetadata() {
  const { locale } = await getDict();
  return { title: `${COPY[locale].title} — Mekty` };
}

export default async function TextbooksPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/textbooks");
  const [{ locale }, subjects] = await Promise.all([getDict(), listSubjects().catch(() => [])]);
  const c = COPY[locale];
  return (
    <div className="mx-auto max-w-[1200px] space-y-10 px-4 py-12 md:px-6 md:py-16">
      <header className="border-b border-border pb-7">
        <p className="editorial-kicker">{c.kicker}</p>
        <h1 className="editorial-display mt-3 text-5xl">{c.title}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">{c.lead}</p>
      </header>
      <TextbooksManager subjects={subjects} />
    </div>
  );
}
