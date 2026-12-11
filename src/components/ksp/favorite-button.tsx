"use client";

import { useEffect, useState, useTransition } from "react";
import { Bookmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUiLocale } from "@/components/i18n/use-ui-locale";

/**
 * «В избранное»: личная закладка, в отличие от публичного лайка. Состояние
 * берёт сам; гостю (401) кнопка не показывается.
 */
export function FavoriteButton({ planId, initiallyBookmarked }: { planId: string; initiallyBookmarked?: boolean }) {
  const { locale } = useUiLocale();
  const kk = locale === "kk";
  const [bookmarked, setBookmarked] = useState<boolean | null>(initiallyBookmarked ?? null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initiallyBookmarked !== undefined) return;
    let cancelled = false;
    fetch(`/api/plans/${planId}/bookmark`, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ bookmarked?: boolean }>) : null))
      .then((data) => { if (!cancelled && data) setBookmarked(Boolean(data.bookmarked)); })
      .catch(() => {
        // Нет сети или входа: кнопку просто не показываем.
      });
    return () => { cancelled = true; };
  }, [planId, initiallyBookmarked]);

  if (bookmarked === null) return null;

  function toggle() {
    const next = !bookmarked;
    setBookmarked(next);
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch(`/api/plans/${planId}/bookmark`, { method: "POST" });
        const data = (await res.json().catch(() => ({}))) as { bookmarked?: boolean; error?: string };
        if (!res.ok) throw new Error(data.error ?? (kk ? "Қате" : "Ошибка"));
        setBookmarked(Boolean(data.bookmarked));
      } catch (e) {
        setBookmarked(!next);
        setError(e instanceof Error ? e.message : kk ? "Қате" : "Ошибка");
      }
    });
  }

  const label = bookmarked ? (kk ? "Таңдаулыда" : "В избранном") : kk ? "Таңдаулыға" : "В избранное";
  return (
    <span className="relative inline-flex items-center">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={toggle}
        disabled={pending}
        aria-pressed={bookmarked}
        title={bookmarked ? (kk ? "Таңдаулыдан алып тастау" : "Убрать из избранного") : label}
        className={bookmarked ? "border-primary text-primary" : ""}
      >
        <Bookmark className={bookmarked ? "size-4 fill-current" : "size-4"} /> {label}
      </Button>
      {error && <span role="alert" className="absolute -bottom-5 right-0 whitespace-nowrap text-xs text-danger">{error}</span>}
    </span>
  );
}
