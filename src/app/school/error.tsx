"use client";

import { useEffect } from "react";
import { useUiLocale } from "@/components/i18n/use-ui-locale";

export default function SchoolError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const isKk = useUiLocale().locale === "kk";
  useEffect(() => {
    console.error("School workspace failed to load", error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center gap-3 px-5 text-center">
      <h1 className="text-xl font-semibold">{isKk ? "Мектеп деректерін жүктеу мүмкін болмады" : "Не удалось загрузить данные школы"}</h1>
      <p className="text-sm text-muted-foreground">{isKk ? "Деректер бос тізіммен ауыстырылған жоқ. Байланысты тексеріп, қайта жүктеңіз." : "Данные не заменены пустым списком. Проверьте соединение и повторите загрузку."}</p>
      <button type="button" onClick={retry} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">{isKk ? "Қайталау" : "Повторить"}</button>
    </main>
  );
}
