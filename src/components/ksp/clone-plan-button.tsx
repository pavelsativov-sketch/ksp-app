"use client";

import { useState, useTransition } from "react";
import { Copy, Loader2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { duplicatePlanAction } from "@/app/actions/plans";
import { useUiLocale } from "@/components/i18n/use-ui-locale";

/**
 * Копия плана в «Мои планы» (открывается редактор копии). `take` — подпись
 * для чужого плана из библиотеки: «Взять себе».
 */
export function ClonePlanButton({ planId, take = false, variant = "outline", size }: { planId: string; take?: boolean; variant?: ButtonProps["variant"]; size?: ButtonProps["size"] }) {
  const { locale } = useUiLocale();
  const kk = locale === "kk";
  const [pending, startTransition] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const label = take ? (kk ? "Өзіме алу" : "Взять себе") : kk ? "Негізінде жасау" : "Создать на основе";

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={pending}
        title={kk ? "Жоспардың көшірмесі «Менің жоспарларыма» түседі" : "Копия плана появится в «Моих планах»"}
        onClick={() => {
          setErr(null);
          startTransition(async () => {
            try {
              const result = await duplicatePlanAction(planId);
              if (result?.error) setErr(result.error);
            } catch (e) {
              // redirect() бросает NEXT_REDIRECT — это успех, а не ошибка.
              const msg = e instanceof Error ? e.message : String(e);
              if (!msg.includes("NEXT_REDIRECT")) setErr(kk ? "Көшірме жасалмады. Қайталап көріңіз." : "Не удалось создать копию. Попробуйте ещё раз.");
            }
          });
        }}
      >
        {pending ? <Loader2 className="animate-spin" /> : <Copy />} {label}
      </Button>
      {err && <span role="alert" className="self-center text-xs text-danger">{err}</span>}
    </>
  );
}
