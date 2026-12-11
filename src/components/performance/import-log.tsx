"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import type { ImportLogEntry } from "@/lib/performance/imports";
import { Button } from "@/components/ui/button";

const SOURCE: Record<string, [string, string]> = {
  excel: ["Excel/CSV", "Excel/CSV"],
  api: ["API журнала", "Журнал API"],
  offline: ["Офлайн-работы", "Офлайн жұмыстар"],
};

/** Журнал загрузок с кнопкой «Удалить этот импорт» (удаляет и оценки этой загрузки). */
export function ImportLog({ entries, isKk }: { entries: ImportLogEntry[]; isKk: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tr = (ru: string, kk: string) => (isKk ? kk : ru);

  async function remove(id: string) {
    if (!window.confirm(tr("Удалить этот импорт и все оценки из него?", "Осы жүктеуді және ондағы барлық бағаларды жою керек пе?"))) return;
    setBusy(id);
    setError(null);
    try {
      const res = await fetch("/api/performance/imports", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? tr("Не удалось удалить", "Жою мүмкін болмады"));
        return;
      }
      router.refresh();
    } catch {
      setError(tr("Сеть недоступна", "Желі қолжетімсіз"));
    } finally {
      setBusy(null);
    }
  }

  if (!entries.length) return <p className="text-sm text-muted-foreground">{tr("Загрузок пока не было.", "Әзірге жүктеу болмады.")}</p>;
  return (
    <div className="space-y-2">
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <ul className="divide-y divide-border rounded-lg border border-border">
        {entries.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm">
            <div className="min-w-0">
              <p className="truncate font-semibold">{e.fileName ?? (SOURCE[e.source]?.[isKk ? 1 : 0] ?? e.source)}</p>
              <p className="text-xs tabular-nums text-muted-foreground">
                {e.createdAt.slice(0, 16).replace("T", " ")} · {tr("строк", "жол")} {e.rows} · {tr("оценок", "баға")} {e.records}
                {e.errors ? ` · ${tr("ошибок", "қате")} ${e.errors}` : ""}
                {e.consentVersion ? ` · ${tr("согласие", "келісім")} ${e.consentVersion}` : ""}
              </p>
            </div>
            <Button variant="destructive" size="sm" disabled={busy !== null} onClick={() => remove(e.id)}>
              {busy === e.id ? <Loader2 className="animate-spin" /> : <Trash2 />}
              {tr("Удалить этот импорт", "Осы жүктеуді жою")}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
