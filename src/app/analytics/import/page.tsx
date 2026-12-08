import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n/server";
import { ImportPanel } from "@/components/performance/import-panel";

export const dynamic = "force-dynamic";

/** Загрузка данных в «Умную аналитику»: Excel/CSV, демо, BilimClass, API журнала. */
export default async function AnalyticsImportPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/analytics/import");
  const { locale } = await getDict();
  const isKk = locale === "kk";

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 md:px-6">
      <header>
        <p className="editorial-kicker">{isKk ? "Үлгерім талдауы" : "Умная аналитика успеваемости"}</p>
        <h1 className="editorial-display mt-1 text-3xl">{isKk ? "Деректерді жүктеу" : "Загрузка данных"}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {isKk
            ? "Журналды Excel-ден жүктеңіз, демо-деректерді қосыңыз немесе BilimClass-тан алыңыз. Деректерді тек сіз көресіз."
            : "Загрузите журнал из Excel, подключите демо-данные или заберите оценки из BilimClass. Данные видите только вы."}{" "}
          <Link href="/analytics" className="font-semibold text-primary underline-offset-4 hover:underline">
            {isKk ? "Талдауға оралу →" : "К аналитике →"}
          </Link>
        </p>
      </header>
      <ImportPanel />
    </main>
  );
}
