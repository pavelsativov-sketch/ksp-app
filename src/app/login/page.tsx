import Link from "next/link";
import { LoginForm } from "./form";
import { getDict } from "@/lib/i18n/server";
import { AuthShell, authLinkClass, authNoteClass } from "@/components/auth/auth-shell";
import { sanitizeNextPath } from "@/lib/security/anti-phishing";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  const { t, locale } = await getDict();
  const a = t.auth;
  // Куда вернуть пользователя после входа: строгая защита от Open Redirect.
  const sp = await searchParams;
  const next = sanitizeNextPath(sp.next);
  const expiredNotice =
    sp.reason === "session_expired"
      ? locale === "kk"
        ? "Сессия 2,5 сағаттан асып кетті және деректерді қорғау үшін аяқталды. Қайта кіріп, QR-аутентификатормен растаңыз."
        : "Сессия длилась более 2,5 часов и была завершена для защиты личных данных. Войдите снова и подтвердите вход по QR-аутентификатору."
      : null;

  return (
    <AuthShell mode="login" locale={locale} title={a.loginTitle} lead={a.loginLead} formTitle={a.loginFormTitle}>
      {expiredNotice && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-900 dark:text-amber-200"
        >
          {expiredNotice}
        </div>
      )}
      <LoginForm next={next} />
      <p className={authNoteClass}><Link className={authLinkClass} href="/forgot-password">{a.forgot}</Link></p>
    </AuthShell>
  );
}
