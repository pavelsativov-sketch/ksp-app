import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n/server";
import { ImportPanel } from "@/components/performance/import-panel";
import { ImportLog } from "@/components/performance/import-log";
import { Section } from "@/components/performance/perf-ui";
import { listImports, type ImportLogEntry } from "@/lib/performance/imports";

/** «Паспорт данных»: какое поле хранится, зачем и кто его видит. */
const PASSPORT: { field: [string, string]; purpose: [string, string]; who: [string, string] }[] = [
  { field: ["ФИО ученика", "Оқушының аты-жөні"], purpose: ["связать оценки одного ученика", "бір оқушының бағаларын байланыстыру"], who: ["только вы", "тек сіз"] },
  { field: ["Класс, предмет", "Сынып, пән"], purpose: ["группировка и сводка школы", "топтау және мектеп жиынтығы"], who: ["вы; администрация — только агрегаты", "сіз; әкімшілік — тек жиынтық"] },
  { field: ["Тема, раздел, вид работы", "Тақырып, бөлім, жұмыс түрі"], purpose: ["освоение тем, пробелы", "тақырыпты меңгеру, олқылықтар"], who: ["вы; администрация — агрегаты от 5 учеников", "сіз; әкімшілік — 5 оқушыдан бастап жиынтық"] },
  { field: ["Балл, % освоения", "Балл, меңгеру %"], purpose: ["динамика, «требует внимания»", "динамика, «назар аудару керек»"], who: ["вы; ученик — свои по личной ссылке", "сіз; оқушы — өзінікін жеке сілтеме арқылы"] },
  { field: ["Дата", "Күні"], purpose: ["тренд по неделям", "апта бойынша тренд"], who: ["только вы", "тек сіз"] },
  { field: ["Посещаемость", "Қатысу"], purpose: ["пропуски без причины", "себепсіз қалдырулар"], who: ["только вы", "тек сіз"] },
  { field: ["Файл, число строк, согласие", "Файл, жол саны, келісім"], purpose: ["журнал загрузок и удаление импорта", "жүктеу журналы және жою"], who: ["только вы", "тек сіз"] },
];

export const dynamic = "force-dynamic";

/** Загрузка данных в «Умную аналитику»: Excel/CSV, демо, BilimClass, API журнала. */
export default async function AnalyticsImportPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/analytics/import");
  const { locale } = await getDict();
  const isKk = locale === "kk";
  const imports: ImportLogEntry[] = await listImports(user.id).catch(() => []);
  const i = isKk ? 1 : 0;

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

      <Section
        title={isKk ? "Жүктеу журналы" : "Журнал загрузок"}
        hint={isKk ? "файл, жолдар, қателер; жүктеуді бағаларымен бірге жоюға болады" : "файл, строки, ошибки; загрузку можно удалить вместе с её оценками"}
      >
        <ImportLog entries={imports} isKk={isKk} />
      </Section>

      <Section title={isKk ? "Қандай деректер және оларды кім көреді" : "Какие данные и кто их видит"}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th scope="col" className="py-1.5 pr-3">{isKk ? "Өріс" : "Поле"}</th>
                <th scope="col" className="py-1.5 pr-3">{isKk ? "Не үшін" : "Зачем"}</th>
                <th scope="col" className="py-1.5">{isKk ? "Кім көреді" : "Кто видит"}</th>
              </tr>
            </thead>
            <tbody>
              {PASSPORT.map((p) => (
                <tr key={p.field[0]} className="border-b border-border last:border-0 align-top">
                  <td className="py-1.5 pr-3 font-medium">{p.field[i]}</td>
                  <td className="py-1.5 pr-3">{p.purpose[i]}</td>
                  <td className="py-1.5">{p.who[i]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          {isKk
            ? "ЖИ-ге оқушылардың аты-жөні жіберілмейді (тек S1… белгілері). Сілтемелерде аты-жөннің орнына жасырын идентификатор. "
            : "ФИО учеников не передаются ИИ (только метки S1…), в адресах страниц вместо ФИО — непрозрачный id. "}
          <Link href="/privacy/access" className="underline underline-offset-2 hover:text-foreground">
            {isKk ? "Толығырақ" : "Подробнее"}
          </Link>
        </p>
      </Section>
    </main>
  );
}
