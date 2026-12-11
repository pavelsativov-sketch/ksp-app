"use client";

import { useState, useTransition } from "react";
import { Heart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { FavoriteButton } from "./favorite-button";

interface Props {
  planId: string;
  initialLikes: number;
  initiallyLiked: boolean;
  canLike: boolean;
}

/**
 * Публичный лайк плана (счётчик в библиотеке) и рядом личная закладка «В избранное».
 * Закладка живёт здесь, чтобы страница плана получала её без новых пропсов.
 */
export function LikeButton({ planId, initialLikes, initiallyLiked, canLike }: Props) {
  const { locale } = useUiLocale();
  const kk = locale === "kk";
  const [likes, setLikes] = useState(initialLikes);
  const [liked, setLiked] = useState(initiallyLiked);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function toggle() {
    if (!canLike || pending) return;
    // Оптимистичное обновление; при ошибке откатываем.
    const wasLiked = liked;
    setLiked(!wasLiked);
    setLikes((n) => n + (wasLiked ? -1 : 1));
    startTransition(async () => {
      try {
        const res = await fetch(`/api/plans/${planId}/like`, { method: "POST" });
        const data = (await res.json().catch(() => ({}))) as { liked?: boolean; likes?: number; error?: string };
        if (!res.ok) throw new Error(data.error ?? (kk ? "Қате" : "Ошибка"));
        setLiked(Boolean(data.liked));
        setLikes(data.likes ?? 0);
        setError(null);
      } catch (e) {
        setLiked(wasLiked);
        setLikes((n) => n + (wasLiked ? 1 : -1));
        setError(e instanceof Error ? e.message : kk ? "Қате" : "Ошибка");
      }
    });
  }

  const likesLabel = kk ? `Ұнатулар: ${likes}` : `Лайков: ${likes}`;
  return (
    <>
      {canLike ? (
        <span className="relative inline-flex items-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={toggle}
            disabled={pending}
            aria-pressed={liked}
            aria-label={`${liked ? (kk ? "Ұнатуды алып тастау" : "Убрать лайк") : kk ? "Пайдалы жоспар" : "Полезный план"}. ${likesLabel}`}
            title={kk ? "Ұнату барлығына көрінеді" : "Лайк виден всем в библиотеке"}
            className={liked ? "border-primary text-primary" : ""}
          >
            <Heart className={liked ? "size-4 fill-current" : "size-4"} /> {likes}
          </Button>
          {error && <span role="alert" className="absolute -bottom-5 right-0 whitespace-nowrap text-xs text-danger">{error}</span>}
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground" aria-label={likesLabel}>
          <Heart aria-hidden="true" className="size-4" /> {likes}
        </span>
      )}
      <FavoriteButton planId={planId} />
    </>
  );
}
