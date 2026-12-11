"use client";

import { useEffect, useState } from "react";
import { KeyRound, Loader2, Trash2 } from "lucide-react";

interface Site {
  domain: string;
  name: string;
}

/** Сохранённые для автовхода логины: учитель видит, где они есть, и может удалить. */
export function SavedLogins({ isKk }: { isKk: boolean }) {
  const [sites, setSites] = useState<Site[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/agents/browser-credentials", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: { sites?: Site[] }) => { if (alive) setSites(data.sites ?? []); })
      .catch((e: Error) => {
        if (!alive) return;
        // Логины защищены 2FA рабочей области: без разблокировки список не отдаётся.
        setError(e.message === "403"
          ? (isKk ? "Тізімді көру және жою үшін алдымен /school бетінде ОЖ-ны 2FA арқылы ашыңыз." : "Чтобы увидеть и удалить логины, сначала разблокируйте рабочую область (2FA) на странице /school.")
          : (isKk ? "Сақталған кірулер тізімі жүктелмеді" : "Не удалось загрузить сохранённые входы"));
      });
    return () => { alive = false; };
  }, [isKk]);

  async function remove(domain: string) {
    setBusy(domain);
    setError(null);
    try {
      const res = await fetch(`/api/agents/browser-credentials?domain=${encodeURIComponent(domain)}`, { method: "DELETE" });
      if (!res.ok) throw new Error(String(res.status));
      setSites((prev) => (prev ?? []).filter((site) => site.domain !== domain));
    } catch {
      setError(isKk ? "Жою мүмкін болмады, қайталап көріңіз" : "Не удалось удалить, попробуйте ещё раз");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label={isKk ? "Автоматты кіруге сақталған деректер" : "Сохранённые данные для автовхода"} className="border-t border-border pt-4">
      <p className="flex items-center gap-2 font-semibold">
        <KeyRound className="size-4 text-muted-foreground" />
        {isKk ? "Автоматты кіруге сақталған логиндер" : "Сохранённые логины для автовхода"}
      </p>
      {sites === null && !error && (
        <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> {isKk ? "Жүктелуде…" : "Загрузка…"}</p>
      )}
      {sites?.length === 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          {isKk ? "Сақталған логиндер жоқ. Оларды «Браузер» қойындысындағы кіру терезесінде сақтауға болады." : "Сохранённых логинов нет. Их можно сохранить в окне входа во вкладке «Браузер»."}
        </p>
      )}
      {sites && sites.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {sites.map((site) => (
            <li key={site.domain} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
              <span className="min-w-0 truncate text-sm">{site.name} <span className="text-xs text-muted-foreground">({site.domain})</span></span>
              <button
                type="button"
                onClick={() => void remove(site.domain)}
                disabled={busy === site.domain}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-danger hover:bg-danger-soft disabled:opacity-50"
              >
                {busy === site.domain ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                {isKk ? "Жою" : "Удалить"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
    </section>
  );
}
