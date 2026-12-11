"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** «Есть новые оценки — обновить»: синхронизация журнала идёт по кнопке (POST), а не во время рендера панели. */
export function JournalSyncBanner({ isKk }: { isKk: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sync() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/performance/sync-journal", { method: "POST" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? (isKk ? "Жаңарту мүмкін болмады" : "Не удалось обновить"));
        return;
      }
      router.refresh();
    } catch {
      setError(isKk ? "Желі қолжетімсіз" : "Сеть недоступна");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-primary/30 bg-primary-soft/40 px-4 py-3 text-sm">
      <p>
        {isKk
          ? "Mekty журналында жаңа немесе өзгертілген бағалар бар — талдауды жаңартыңыз."
          : "В журнале Mekty есть новые или изменённые оценки — обновите аналитику."}
        {error && <span className="ml-2 text-danger">{error}</span>}
      </p>
      <Button size="sm" onClick={sync} disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
        {isKk ? "Жаңарту" : "Обновить"}
      </Button>
    </div>
  );
}
