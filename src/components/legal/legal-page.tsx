import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Реквизиты оператора берутся из переменных окружения (Vercel / .env),
 * чтобы не хардкодить юридические данные в репозитории и не публиковать фиктивные реквизиты.
 * Перед коммерческим запуском задайте LEGAL_OPERATOR_* в окружении.
 */
export const OPERATOR = {
  name: process.env.LEGAL_OPERATOR_NAME?.trim() || "[НАИМЕНОВАНИЕ ОПЕРАТОРА — задать LEGAL_OPERATOR_NAME]",
  bin: process.env.LEGAL_OPERATOR_BIN?.trim() || "[БИН/ИИН — задать LEGAL_OPERATOR_BIN]",
  address: process.env.LEGAL_OPERATOR_ADDRESS?.trim() || "[ЮРИДИЧЕСКИЙ АДРЕС — задать LEGAL_OPERATOR_ADDRESS]",
  email: process.env.LEGAL_OPERATOR_EMAIL?.trim() || "[EMAIL ДЛЯ ОБРАЩЕНИЙ — задать LEGAL_OPERATOR_EMAIL]",
  updatedDate: process.env.LEGAL_UPDATED_DATE?.trim() || "2026-12-08 (требует подтверждения юристом)",
};

export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 md:px-6 md:py-16">
      <p className="editorial-kicker">Документы</p>
      <h1 className="editorial-display mt-3 text-4xl">{title}</h1>
      <p className="mt-2 text-xs text-muted-foreground">Редакция от {updated}</p>

      <article className="mt-8 space-y-6 text-sm leading-relaxed text-foreground [&_h2]:pt-4 [&_h2]:font-serif [&_h2]:text-xl [&_h2]:font-semibold [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_a]:underline [&_a]:underline-offset-4">
        {children}
      </article>

      <div className="mt-12 flex flex-wrap gap-6 border-t border-border pt-6 text-xs text-muted-foreground">
        <Link href="/privacy" className="hover:text-foreground">Политика конфиденциальности</Link>
        <Link href="/privacy/access" className="hover:text-foreground">Кто видит данные</Link>
        <Link href="/terms" className="hover:text-foreground">Пользовательское соглашение</Link>
        <Link href="/" className="hover:text-foreground">На главную</Link>
      </div>
    </div>
  );
}
