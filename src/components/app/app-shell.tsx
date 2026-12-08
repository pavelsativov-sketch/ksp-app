"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Bell,
  Box,
  ChevronDown,
  CircleHelp,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { ThreeStage } from "@/components/three/three-stage";
import { Section3DGuide } from "@/components/onboarding/section-3d-guide";
import { resolveSectionGuide } from "@/lib/onboarding/section-guides";
import type { SchoolRole } from "@/lib/school/role-matrix";
import type { PlatformRole } from "@/lib/admin/roles";
import { buildSidebarModel, type SidebarItem } from "./sidebar-config";
import { appCopy } from "./copy";
import s from "./app-shell.module.css";

const SIDEBAR_COLLAPSE_KEY = "mekty:sidebar-collapsed";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] ?? "M").toUpperCase() + (parts[1]?.[0] ?? "").toUpperCase();
}

/** Оболочка кабинета: шапка с поиском, ролевое боковое меню MVP и помощник. Единая для всех рабочих страниц. */
export function AppShell({
  userName,
  userEmail,
  schoolRole = null,
  schoolName = null,
  platformRole = "user",
  isAdmin = false,
  isModerator = false,
  unreadNotifications = 0,
  account,
  children,
}: {
  userName: string;
  userEmail: string;
  /** Школьная роль текущего пользователя (определяется на сервере из school_members). */
  schoolRole?: SchoolRole | null;
  /** Название активной школы для бейджа в сайдбаре. */
  schoolName?: string | null;
  /** Платформенная роль (user | platform_moderator | platform_admin). */
  platformRole?: PlatformRole;
  /** Решает сервер (ADMIN_USER_IDS); ссылка только прячет пункт, доступ проверяет /admin. */
  isAdmin?: boolean;
  /** Решает сервер (platform_moderator / platform_admin); открывает ссылку на /admin/moderation. */
  isModerator?: boolean;
  /** Непрочитанные уведомления для бейджа на колокольчике и в меню. */
  unreadNotifications?: number;
  account: React.ReactNode;
  children: React.ReactNode;
}) {
  const path = usePathname() ?? "/";
  const { locale } = useUiLocale();
  const c = appCopy(locale);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [guideReplayNonce, setGuideReplayNonce] = useState(0);
  const hasSectionGuide = Boolean(resolveSectionGuide(path));

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      try {
        if (localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === "1") setCollapsed(true);
      } catch {
        /* ignore storage errors */
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const sidebar = useMemo(
    () =>
      buildSidebarModel({
        locale,
        schoolRole,
        platformRole,
        isAdmin,
        isModerator,
        unreadNotifications,
      }),
    [locale, schoolRole, platformRole, isAdmin, isModerator, unreadNotifications],
  );

  const inSchool = path === "/school" || path.startsWith("/school/");
  const isStudentOnly = sidebar.roleTone === "student";

  const isGroupExpanded = (item: SidebarItem): boolean => {
    if (item.id in expandedIds) return Boolean(expandedIds[item.id]);
    return item.active(path);
  };

  const toggleItemExpanded = (item: SidebarItem) => {
    setExpandedIds((prev) => {
      const current = item.id in prev ? Boolean(prev[item.id]) : item.active(path);
      return { ...prev, [item.id]: !current };
    });
  };

  const renderItem = (item: SidebarItem) => {
    const active = item.active(path);
    const Icon = item.icon;
    const hasChildren = Boolean(item.children?.length);
    const expanded = hasChildren && !collapsed && isGroupExpanded(item);

    return (
      <Fragment key={item.id}>
        <div className={s.itemRow}>
          <Link
            href={item.href}
            prefetch={false}
            title={collapsed ? item.label : undefined}
            aria-current={active ? "page" : undefined}
            className={active ? `${s.item} ${s.itemActive}` : s.item}
            onClick={() => setOpen(false)}
          >
            <Icon aria-hidden="true" className={s.itemIcon} />
            {!collapsed && <span className={s.itemLabel}>{item.label}</span>}
            {!collapsed && item.badge !== undefined && (
              <span className={s.itemBadge} aria-label={`${item.badge}`}>
                {item.badge}
              </span>
            )}
          </Link>
          {hasChildren && !collapsed && (
            <button
              type="button"
              className={s.chevronBtn}
              aria-label={`${c.sidebar.expandSection}: ${item.label}`}
              aria-expanded={expanded}
              onClick={() => toggleItemExpanded(item)}
            >
              <ChevronDown
                aria-hidden="true"
                className={expanded ? `${s.chevronIcon} ${s.chevronOpen}` : s.chevronIcon}
              />
            </button>
          )}
        </div>
        {hasChildren && expanded && item.children && (
          <div className={s.sub}>
            {item.children.map((sub) => {
              const subActive = sub.active(path);
              return (
                <Link
                  key={sub.href}
                  href={sub.href}
                  prefetch={false}
                  aria-current={subActive ? "page" : undefined}
                  className={subActive ? `${s.subItem} ${s.subItemActive}` : s.subItem}
                  onClick={() => setOpen(false)}
                >
                  {sub.label}
                </Link>
              );
            })}
          </div>
        )}
      </Fragment>
    );
  };

  return (
    <div className={collapsed ? `${s.shell} ${s.shellCollapsed}` : s.shell}>
      <header className={`${s.top} no-print`}>
        <button type="button" className={s.burger} aria-label={c.menu} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </button>
        <Link href={isStudentOnly ? "/analytics" : "/dashboard"} prefetch={false} className={s.brand}>
          <Image src="/mekty-icon.svg" alt="" width={40} height={40} priority />
          <span className={s.brandCopy}>
            <span className={s.brandName}>Mekty</span>
            <span className={s.brandTag}>{sidebar.roleLabel}</span>
          </span>
        </Link>
        {!isStudentOnly ? (
          <form action="/plans" role="search" className={s.search}>
            <Search aria-hidden="true" className={s.searchIcon} />
            <input name="q" type="search" aria-label={c.searchLabel} placeholder={c.search} className={s.searchInput} />
          </form>
        ) : (
          <div />
        )}
        <div className={s.topActions}>
          <Link
            href="/notifications"
            prefetch={false}
            className={s.round}
            aria-label={unreadNotifications > 0 ? `${c.notifications} (${unreadNotifications})` : c.notifications}
          >
            <Bell aria-hidden="true" />
            {unreadNotifications > 0 && (
              <span className={s.bellBadge} aria-hidden="true">
                {unreadNotifications > 99 ? "99+" : unreadNotifications}
              </span>
            )}
          </Link>
          {hasSectionGuide && !isStudentOnly && (
            <button
              type="button"
              onClick={() => setGuideReplayNonce((n) => n + 1)}
              className={s.round}
              title={locale === "kk" ? "Бөлім бойынша 3D-гид" : "3D-гид по текущему разделу"}
              aria-label={locale === "kk" ? "Бөлім бойынша 3D-гид" : "3D-гид по разделу"}
            >
              <Box aria-hidden="true" />
            </button>
          )}
          <Link href="/feedback" prefetch={false} className={s.round} aria-label={c.help}>
            <CircleHelp aria-hidden="true" />
          </Link>
          <details className={s.user}>
            <summary className={s.userButton}>
              <span className={s.avatar}>{initials(userName || userEmail)}</span>
              <span className={s.userCopy}>
                <span className={s.userName}>{userName || userEmail}</span>
                <span className={s.userRole}>{sidebar.roleLabel}</span>
              </span>
              <ChevronDown aria-hidden="true" className={s.userChevron} />
            </summary>
            <div className={s.userMenu}>{account}</div>
          </details>
        </div>
      </header>

      <div className={s.body}>
        <aside
          className={`${s.side} ${open ? s.sideOpen : ""} ${collapsed ? s.sideCollapsed : ""} no-print`}
          data-sidebar-role={sidebar.roleTone}
        >
          {/* Кнопка сворачивания сверху: всегда под рукой без скролла */}
          <button
            type="button"
            onClick={toggleCollapsed}
            className={s.collapseBtn}
            aria-label={collapsed ? c.sidebar.expand : c.sidebar.collapse}
            title={collapsed ? c.sidebar.expand : c.sidebar.collapse}
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden="true" size={16} />
            ) : (
              <>
                <PanelLeftClose aria-hidden="true" size={16} />
                <span>{c.sidebar.collapse}</span>
              </>
            )}
          </button>

          {/* Карточка роли и QR 2FA статуса */}
          {!collapsed && (
            <div className={`${s.roleCard} ${s[`tone_${sidebar.roleTone}`]}`}>
              <div className={s.roleCardCopy}>
                <span className={s.roleBadge}>{sidebar.roleLabel}</span>
                {schoolName && <span className={s.roleSchool}>{schoolName}</span>}
              </div>
              <span className={s.twoFaChip} title="Вход защищён QR-аутентификатором (2FA)">
                <ShieldCheck aria-hidden="true" size={12} />
                {c.sidebar.twoFaProtected}
              </span>
            </div>
          )}

          {/* Главная целевая кнопка создания урока / КСП (скрыта для учеников) */}
          {sidebar.showCreateCta && (
            <Link
              href={sidebar.createCtaHref}
              prefetch={false}
              title={collapsed ? sidebar.createCtaLabel : undefined}
              className={s.cta}
              onClick={() => setOpen(false)}
            >
              <Plus aria-hidden="true" className={s.ctaIcon} />
              {!collapsed && <span>{sidebar.createCtaLabel}</span>}
            </Link>
          )}

          <nav aria-label={c.menu} className={s.nav}>
            {sidebar.groups.map((group) => (
              <section key={group.id} className={s.group} aria-label={group.label}>
                {!collapsed && <p className={s.groupLabel}>{group.label}</p>}
                {group.items.map(renderItem)}
              </section>
            ))}

            <hr className={s.rule} />

            <div className={s.group}>{sidebar.footer.map(renderItem)}</div>
          </nav>

          {/* Компактный маскот только на развёрнутом меню вне школы и не для учеников */}
          {!collapsed && !inSchool && !isStudentOnly && (
            <Link href="/school" prefetch={false} className={s.mascot} onClick={() => setOpen(false)}>
              <ThreeStage scene="robot" className={s.mascotModel} />
              <span className={s.mascotTitle}>{c.mascotTitle}</span>
              <span className={s.mascotText}>{c.mascotText}</span>
            </Link>
          )}
        </aside>
        {open && <button type="button" aria-label={c.close} className={s.scrim} onClick={() => setOpen(false)} />}
        <div className={s.content} data-shell-content>
          {children}
          {!inSchool && !isStudentOnly && <BannerRobot path={path} />}
          <BrowserWarmup />
        </div>
      </div>
      {!isStudentOnly && (
        <Section3DGuide
          pathname={path}
          userKey={userEmail || userName}
          locale={locale}
          replayNonce={guideReplayNonce}
        />
      )}
    </div>
  );
}

/** Шапка страницы: у экранов со своим баннером (главная, урок, конструктор презентации) робот уже есть. */
const PAGE_HEADER = "header:not([class*='banner']):not([class*='head'])";

/**
 * Живой 3D-робот в шапке каждой страницы кабинета. Шапки у страниц свои, поэтому робот
 * подселяется в найденный <header> с заголовком ПОСЛЕ завершения гидрации дочерних
 * Suspense-границ — иначе вставка узла в чужой <header> вызывала React #418.
 */
function BannerRobot({ path }: { path: string }) {
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let raf1 = 0;
    let raf2 = 0;
    const mount = () => {
      // Двойной rAF + пауза после load гарантируют, что потоковые Suspense-границы
      // страницы полностью завершили гидрацию до вставки портала в <header>.
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          timer = setTimeout(() => {
            if (cancelled) return;
            const header =
              [...document.querySelectorAll(`[data-shell-content] ${PAGE_HEADER}`)].find(
                (el) => el.querySelector("h1"),
              ) ?? null;
            setHost(header);
          }, 350);
        });
      });
    };
    if (document.readyState === "complete") {
      mount();
    } else {
      window.addEventListener("load", mount, { once: true });
    }
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      if (timer) clearTimeout(timer);
      window.removeEventListener("load", mount);
    };
  }, [path]);
  if (!host?.isConnected) return null;
  return createPortal(<span className={s.bannerRobot} aria-hidden="true"><ThreeStage scene="robot" className={s.bannerFill} /></span>, host);
}

const WARMUP_KEY = "mekty:browser-warmup";
/** Песочница засыпает через 15 минут простоя: будим не чаще, чем раз в 10. */
const WARMUP_EVERY_MS = 10 * 60_000;

/**
 * Будит облачный браузер, пока учитель ещё смотрит кабинет: иначе первая команда
 * агенту ждала холодный старт песочницы (~80 с). Ответ не нужен, сбой не мешает.
 */
function BrowserWarmup() {
  useEffect(() => {
    try {
      const last = Number(sessionStorage.getItem(WARMUP_KEY) ?? 0);
      if (Date.now() - last < WARMUP_EVERY_MS) return;
      sessionStorage.setItem(WARMUP_KEY, String(Date.now()));
    } catch {
      // без sessionStorage (приватное окно) просто будим при каждом заходе
    }
    void fetch("/api/health/browser-keepalive", { cache: "no-store" }).catch(() => undefined);
  }, []);
  return null;
}
