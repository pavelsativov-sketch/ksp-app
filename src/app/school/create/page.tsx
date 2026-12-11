"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, School as SchoolIcon, Users } from "lucide-react";
import { createSchoolAction, joinSchoolAction } from "@/app/actions/school";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useUiLocale } from "@/components/i18n/use-ui-locale";

const T = {
  ru: {
    kicker: "Школа", title: "Ваша школа",
    lead: "Создайте школу, чтобы вести учеников, посещаемость и успеваемость, — или подключитесь по коду, который дал директор.",
    create: "Создать школу", byCode: "По коду", name: "Название школы", namePh: "Школа-лицей №25",
    code: "Код школы (для подключения учителей)", region: "Область", regionPh: "Костанайская", city: "Город", cityPh: "Костанай",
    year: "Учебный год", language: "Язык обучения", ru: "Русский", shifts: "Количество смен", shiftsPick: "Выберите сменность",
    one: "Одна смена", two: "Две смены", grading: "Система оценивания", gradingPick: "Выберите систему",
    five: "5-балльная", ten: "10-балльная", codeOnly: "Код школы", join: "Присоединиться как учитель", enterCode: "Введите код школы",
    pending: "Заявка отправлена. Разделы школы откроются после подтверждения директором.",
  },
  kk: {
    kicker: "Мектеп", title: "Сіздің мектебіңіз",
    lead: "Оқушыларды, қатысу мен үлгерімді жүргізу үшін мектеп құрыңыз немесе директор берген кодпен қосылыңыз.",
    create: "Мектеп құру", byCode: "Код бойынша", name: "Мектеп атауы", namePh: "№25 мектеп-лицей",
    code: "Мектеп коды (мұғалімдерді қосу үшін)", region: "Облыс", regionPh: "Қостанай облысы", city: "Қала", cityPh: "Қостанай",
    year: "Оқу жылы", language: "Оқыту тілі", ru: "Орысша", shifts: "Ауысым саны", shiftsPick: "Ауысымды таңдаңыз",
    one: "Бір ауысым", two: "Екі ауысым", grading: "Бағалау жүйесі", gradingPick: "Жүйені таңдаңыз",
    five: "5 балдық", ten: "10 балдық", codeOnly: "Мектеп коды", join: "Мұғалім ретінде қосылу", enterCode: "Мектеп кодын енгізіңіз",
    pending: "Өтінім жіберілді. Мектеп директоры растағаннан кейін мектеп бөлімдері ашылады.",
  },
} as const;

/** Ошибки server actions приходят на русском — для казахского интерфейса переводим известные. */
const ACTION_ERRORS_KK: Record<string, string> = {
  "Проверьте название, код, регион и город": "Атауын, кодын, облысын және қаласын тексеріңіз",
  "Этот код школы уже занят": "Бұл мектеп коды бос емес",
  "Не удалось создать школу": "Мектепті құру мүмкін болмады",
  "Слишком много школ за час. Попробуйте позже.": "Бір сағатта мектеп тым көп. Кейінірек қайталаңыз.",
  "Слишком много запросов с этого адреса. Попробуйте позже.": "Бұл мекенжайдан сұраныс тым көп. Кейінірек қайталаңыз.",
  "Код школы слишком короткий": "Мектеп коды тым қысқа",
  "Код школы слишком длинный": "Мектеп коды тым ұзын",
  "Код школы содержит недопустимые символы": "Мектеп кодында рұқсат етілмеген таңбалар бар",
  "Некорректный код школы": "Мектеп коды дұрыс емес",
  "Слишком много попыток. Попробуйте позже.": "Әрекет тым көп. Кейінірек қайталаңыз.",
  "Слишком много попыток с этого адреса. Попробуйте позже.": "Бұл мекенжайдан әрекет тым көп. Кейінірек қайталаңыз.",
  "Школа с таким кодом не найдена или код введён неверно": "Мұндай кодпен мектеп табылмады немесе код қате енгізілді",
  "Вы уже состоите в этой школе": "Сіз бұл мектепте бұрыннан барсыз",
  "Не удалось присоединиться к школе": "Мектепке қосылу мүмкін болмады",
};

/** Создание школы или подключение по коду — оба действия реальные (server actions). */
export default function CreateSchoolPage() {
  const router = useRouter();
  const { locale } = useUiLocale();
  const t = T[locale === "kk" ? "kk" : "ru"];
  const localize = (message: string) => (locale === "kk" ? ACTION_ERRORS_KK[message] ?? message : message);
  const [mode, setMode] = useState<"create" | "join">("create");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [joinPending, setJoinPending] = useState(false);

  function onCreate(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const result = await createSchoolAction(formData);
      if ("error" in result) { setError(localize(result.error)); return; }
      router.push("/school/dashboard");
      router.refresh();
    });
  }

  function onJoin(formData: FormData) {
    setError(null);
    const code = String(formData.get("code") ?? "").trim();
    if (!code) { setError(t.enterCode); return; }
    startTransition(async () => {
      const result = await joinSchoolAction(code);
      if ("error" in result) { setError(localize(result.error)); return; }
      if (result.pending) { setJoinPending(true); return; }
      router.push("/school/dashboard");
      router.refresh();
    });
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-10">
      <header className="mb-6 text-center">
        <p className="editorial-kicker">{t.kicker}</p>
        <h1 className="editorial-display mt-2 text-3xl">{t.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t.lead}</p>
      </header>

      <div className="mb-5 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setMode("create")}
          aria-pressed={mode === "create"}
          className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors ${mode === "create" ? "border-primary bg-primary-soft text-primary" : "border-border text-muted-foreground hover:border-primary/50"}`}
        >
          <SchoolIcon className="size-4" /> {t.create}
        </button>
        <button
          type="button"
          onClick={() => setMode("join")}
          aria-pressed={mode === "join"}
          className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors ${mode === "join" ? "border-primary bg-primary-soft text-primary" : "border-border text-muted-foreground hover:border-primary/50"}`}
        >
          <Users className="size-4" /> {t.byCode}
        </button>
      </div>

      {mode === "create" ? (
        <form action={onCreate} className="space-y-3 rounded-2xl border border-border bg-surface p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.name}><Input name="name" required minLength={2} placeholder={t.namePh} /></Field>
            <Field label={t.code}><Input name="code" required minLength={3} placeholder="SCH-2026-25" /></Field>
            <Field label={t.region}><Input name="region" required minLength={2} placeholder={t.regionPh} /></Field>
            <Field label={t.city}><Input name="city" required minLength={2} placeholder={t.cityPh} /></Field>
            <Field label={t.year}><Input name="academic_year" required pattern="\d{4}-\d{4}" placeholder="2026-2027" /></Field>
            <Field label={t.language}>
              <select name="language" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="ru">{t.ru}</option>
                <option value="kk">Қазақша</option>
              </select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.shifts}><select name="shifts" required defaultValue="" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="" disabled>{t.shiftsPick}</option><option value="1">{t.one}</option><option value="2">{t.two}</option></select></Field>
            <Field label={t.grading}><select name="grading_system" required defaultValue="" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="" disabled>{t.gradingPick}</option><option value="10-point">{t.ten}</option><option value="5-point">{t.five}</option></select></Field>
          </div>
          <Button type="submit" className="w-full" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />} {t.create}
          </Button>
        </form>
      ) : (
        <form action={onJoin} className="space-y-3 rounded-2xl border border-border bg-surface p-5">
          <Field label={t.codeOnly}>
            <Input name="code" required minLength={3} placeholder="SCH-2026-25" className="text-center tabular-nums text-lg tracking-widest" />
          </Field>
          <Button type="submit" className="w-full" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />} {t.join}
          </Button>
        </form>
      )}

      {error && <p role="alert" className="mt-3 text-center text-sm text-red-600">{error}</p>}
      {joinPending && (
        <p role="status" className="mt-3 rounded-xl border border-primary/30 bg-primary-soft px-4 py-3 text-center text-sm">
          {t.pending}
        </p>
      )}
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
