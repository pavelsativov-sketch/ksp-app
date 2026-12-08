"use client";

import { useSyncExternalStore } from "react";
import { ShieldCheck } from "lucide-react";

const noopSubscribe = () => () => {};
const getClientOrigin = () => window.location.origin;
const getServerOrigin = () => "";

export function AuthDomainBadge({ locale }: { locale: "ru" | "kk" }) {
  const origin = useSyncExternalStore(noopSubscribe, getClientOrigin, getServerOrigin);

  if (!origin) return null;

  return (
    <div
      className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200"
      role="status"
    >
      <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
      <span>
        {locale === "kk" ? (
          <>
            Фишингтен қорғау: мекенжайды тексеріңіз — <strong className="font-mono">{origin}</strong>
          </>
        ) : (
          <>
            Защита от фишинга: проверьте адрес — <strong className="font-mono">{origin}</strong>
          </>
        )}
      </span>
    </div>
  );
}
