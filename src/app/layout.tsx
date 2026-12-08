import type { Metadata } from "next";
import { Inter, Lobster, Lora, Geist_Mono, Manrope, Nunito, Unbounded } from "next/font/google";
import Link from "next/link";
import { Menu } from "lucide-react";
import Image from "next/image";
import "./globals.css";
import { isMongoConfigured } from "@/lib/mongo";
import { getCurrentUser } from "@/lib/auth";
import { getPlatformRole, isAdminUserId } from "@/lib/admin/auth";
import { getUnreadNotificationCount } from "@/lib/notifications";
import { getUserSchoolContext } from "@/lib/school/active";
import type { SchoolRole } from "@/lib/school/role-matrix";
import { logoutAction } from "./actions/auth";
import { SITE_NAME, SITE_DESCRIPTION, siteUrl } from "@/lib/site";
import { getDict } from "@/lib/i18n/server";
import { LocaleSwitcher } from "@/components/i18n/locale-switcher";
import { LocaleProvider } from "@/components/i18n/locale-provider";
import { ThemeToggle, themeScript } from "@/components/i18n/theme-toggle";
import { AnalyticsTracker } from "@/components/analytics/tracker";
import { HeaderScrollEffect } from "@/components/landing/header-scroll";
import { MarketingChrome } from "@/components/landing/marketing-chrome";
import { ToastProvider } from "@/components/ui/toast";
import { FirstRunOnboarding } from "@/components/onboarding/first-run";
import { SessionExpiryWatcher } from "@/components/auth/session-expiry-watcher";
import { RegisterSW } from "@/components/pwa/register-sw";
import { AppShell } from "@/components/app/app-shell";
import styles from "@/components/landing/site-chrome.module.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "cyrillic"], display: "swap" });
const lora = Lora({ variable: "--font-lora", subsets: ["latin", "cyrillic"], style: ["normal", "italic"], display: "swap", preload: false });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin", "cyrillic"], display: "swap", preload: false });
// cyrillic-ext: без него казахские буквы (ә, ғ, қ, ң, ө, ұ, ү, һ) падают в системный шрифт.
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin", "cyrillic", "cyrillic-ext"], display: "swap" });
const nunito = Nunito({ variable: "--font-nunito", subsets: ["latin", "cyrillic"], display: "swap", preload: false });
// Выразительный широкий шрифт для крупных заголовков (есть кириллица). В плотных
// интерфейсах не используется: только лендинг, вход и заставки.
const unbounded = Unbounded({ variable: "--font-unbounded", subsets: ["latin", "cyrillic", "cyrillic-ext"], weight: ["500", "700", "800"], display: "swap", preload: false });
// Заголовок и плашки рабочего листа, как на образцах учителя. preload: false — файл
// шрифта качается только там, где лист открыт, а не на каждой странице.
const lobster = Lobster({ variable: "--font-lobster", weight: "400", subsets: ["latin", "cyrillic", "cyrillic-ext"], display: "swap", preload: false });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: `${SITE_NAME} — комплект к уроку за 5 минут`,
  description: SITE_DESCRIPTION,
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: "default" },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "ru_RU",
    title: `${SITE_NAME} — комплект к уроку за 5 минут`,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — комплект к уроку за 5 минут`,
    description: SITE_DESCRIPTION,
  },
};

const navClass = styles.navLink;
const accountClass = styles.signup;
const logoutClass = styles.logout;

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const configured = isMongoConfigured();
  const user = await getCurrentUser();
  const [{ locale, t }, unreadNotifications, platformRole, schoolContext] = await Promise.all([
    getDict(),
    user && configured ? getUnreadNotificationCount(user.id) : Promise.resolve(0),
    user && configured ? getPlatformRole(user.id) : Promise.resolve("user" as const),
    user && configured
      ? getUserSchoolContext(user.id)
          .then(({ role, name }) => ({ role, name }))
          .catch(() => ({ role: null as SchoolRole | null, name: null as string | null }))
      : Promise.resolve({ role: null as SchoolRole | null, name: null as string | null }),
  ]);
  const authed = user ? <><Link className={navClass} href="/profile">{t.nav.profile}</Link><Link className={navClass} href="/school">{t.school.nav.school}</Link><Link className={navClass} href="/dashboard">{t.nav.plans}</Link><Link className={navClass} href="/kits">{t.nav.kits}</Link><Link className={navClass} href="/templates">{t.nav.templates}</Link><Link className={navClass} href="/textbooks">{t.nav.materials}</Link><form action={logoutAction}><button className={logoutClass} type="submit">{t.nav.logout}</button></form></> : <><Link className={navClass} href="/login">{t.nav.login}</Link><Link className={accountClass} href="/register">{t.nav.register}</Link></>;

  const setupNotice = !configured && (
    <div className="border-b border-border bg-primary-soft px-4 py-2 text-center text-sm text-ink no-print">
      {t.setupNoticeStart} <code className="font-mono">MONGODB_URI</code> {t.setupNoticeIn} <code className="font-mono">.env.local</code>.
    </div>
  );

  const header = (
    <header className={`${styles.header} no-print`}>
      <div className={styles.headerInner}>
        <Link href="/" aria-label={t.nav.home} className={styles.brand}>
          <span className={styles.brandIcon}><Image src="/mekty-icon.svg" alt="" width={44} height={44} /></span>
          <span className={styles.brandCopy}>
            <span className={styles.brandName}>Mekty</span>
            <span className={styles.tagline}>{t.brand.tagline}</span>
          </span>
        </Link>
        <div className="flex items-center gap-2">
          <LocaleSwitcher locale={locale} />
          <ThemeToggle />
        </div>
        <nav aria-label={t.nav.main} className={styles.desktopNav}>
          <Link className={navClass} href="/library">{t.nav.library}</Link>
          <Link className={navClass} href="/pricing">{t.nav.pricing}</Link>
          {authed}
        </nav>
        <details className={styles.mobileMenu}>
          <summary aria-label={t.nav.menu} className={styles.menuToggle}><Menu aria-hidden="true" size={21} /></summary>
          <nav aria-label={t.nav.mobile} className={styles.mobileNav}>
            <LocaleSwitcher locale={locale} />
            <ThemeToggle />
            <Link className={navClass} href="/library">{t.nav.library}</Link>
            <Link className={navClass} href="/pricing">{t.nav.pricing}</Link>
            {authed}
          </nav>
        </details>
      </div>
    </header>
  );

  const footer = (
    <footer className={`${styles.footer} no-print`}>
      <div className={styles.footerInner}>
        <div className={styles.footerIdentity}>
          <Link href="/" aria-label={t.nav.home} className={styles.brand}>
            <span className={styles.brandIcon}><Image src="/mekty-icon.svg" alt="" width={44} height={44} /></span>
            <span className={styles.brandName}>Mekty</span>
          </Link>
          <p className={styles.footerDescription}>{t.footer.descriptionA}<br />{t.footer.descriptionB}</p>
        </div>
        <nav aria-label={t.nav.footerNav} className={styles.footerNav}>
          <Link href="/library" className={navClass}>{t.nav.library}</Link>
          <Link href="/pricing" className={navClass}>{t.nav.pricing}</Link>
          <Link href="/login" className={navClass}>{t.nav.login}</Link>
          <Link href="/privacy" className={navClass}>{t.nav.privacy}</Link>
          <Link href="/terms" className={navClass}>{t.nav.terms}</Link>
        </nav>
      </div>
    </footer>
  );

  return (
    <html lang={locale} data-scroll-behavior="smooth" suppressHydrationWarning className={`${inter.variable} ${lora.variable} ${geistMono.variable} ${manrope.variable} ${nunito.variable} ${unbounded.variable} ${lobster.variable} h-full antialiased`}>
      <head>
        {/* Тема применяется до первой отрисовки — иначе при перезагрузке
            страница на мгновение показывается светлой. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-full flex-col">
        <LocaleProvider initialLocale={locale}>
        <ToastProvider>
          <AnalyticsTracker />
          <HeaderScrollEffect />
          <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:p-3">{t.skip}</a>
          {/* Внутри /school маркетинговый хедер и футер не рендерятся: там
              своя оболочка на весь экран (см. app/school/layout.tsx). */}
          <MarketingChrome
            chrome={<>{setupNotice}{header}</>}
            content={<main id="main-content" tabIndex={-1} className="w-full flex-1">{children}</main>}
            footer={footer}
            cabinet={user ? (
              <AppShell
                userName={user.fullName ?? ""}
                userEmail={user.email}
                schoolRole={schoolContext.role}
                schoolName={schoolContext.name}
                platformRole={platformRole}
                isAdmin={isAdminUserId(user.id)}
                isModerator={platformRole === "platform_moderator" || platformRole === "platform_admin"}
                unreadNotifications={unreadNotifications}
                account={<>
                  <div className="flex items-center justify-between gap-2 px-1"><LocaleSwitcher locale={locale} /><ThemeToggle /></div>
                  <Link className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-muted" href="/profile">{t.nav.profile}</Link>
                  <Link className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-muted" href="/pricing">{t.nav.pricing}</Link>
                  <Link className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-muted" href="/kits">{t.nav.kits}</Link>
                  <Link className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-muted" href="/templates">{t.nav.templates}</Link>
                  <Link className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-muted" href="/textbooks">{t.nav.materials}</Link>
                  <form action={logoutAction}><button className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-danger hover:bg-danger-soft" type="submit">{t.nav.logout}</button></form>
                </>}
              >
                <main id="main-content" tabIndex={-1} className="w-full">{children}</main>
              </AppShell>
            ) : null}
          />
          {user && <FirstRunOnboarding />}
          {user && <SessionExpiryWatcher />}
          <RegisterSW />
        </ToastProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
