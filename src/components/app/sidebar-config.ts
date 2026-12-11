import {
  BarChart3,
  Bell,
  BookMarked,
  BookOpen,
  Bot,
  CalendarDays,
  CheckSquare,
  CircleHelp,
  FileBarChart2,
  FileText,
  Home,
  LayoutGrid,
  School,
  Settings,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Locale } from "@/lib/i18n/dictionaries";
import type { SchoolRole } from "@/lib/school/role-matrix";
import type { PlatformRole } from "@/lib/admin/roles";
import { appCopy } from "./copy";

export interface SidebarSubItem {
  href: string;
  label: string;
  active: (path: string) => boolean;
}

export interface SidebarItem {
  id: string;
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: number | string;
  active: (path: string) => boolean;
  children?: SidebarSubItem[];
}

export interface SidebarGroup {
  id: string;
  label: string;
  items: SidebarItem[];
}

export interface SidebarModel {
  roleLabel: string;
  roleTone: "student" | "teacher" | "leadership" | "platform";
  showCreateCta: boolean;
  createCtaLabel: string;
  createCtaHref: string;
  groups: SidebarGroup[];
  footer: SidebarItem[];
}

export interface SidebarContext {
  locale: Locale;
  schoolRole?: SchoolRole | null;
  platformRole?: PlatformRole;
  isAdmin?: boolean;
  isModerator?: boolean;
  unreadNotifications?: number;
}

export function resolveSidebarRoleMeta(ctx: SidebarContext): {
  label: string;
  tone: SidebarModel["roleTone"];
  isOnlyStudent: boolean;
  isLeadership: boolean;
  canModerate: boolean;
  canAdmin: boolean;
} {
  const isKk = ctx.locale === "kk";
  const canAdmin = Boolean(ctx.isAdmin || ctx.platformRole === "platform_admin");
  const canModerate = Boolean(canAdmin || ctx.isModerator || ctx.platformRole === "platform_moderator");
  const isLeadership = ctx.schoolRole === "director" || ctx.schoolRole === "deputy";
  const isOnlyStudent = ctx.schoolRole === "student" && !canModerate && !canAdmin;

  if (canAdmin) {
    return {
      label: isKk ? "Платформа әкімшісі" : "Администратор платформы",
      tone: "platform",
      isOnlyStudent: false,
      isLeadership: true,
      canModerate: true,
      canAdmin: true,
    };
  }
  if (canModerate) {
    return {
      label: isKk ? "Платформа модераторы" : "Модератор платформы",
      tone: "platform",
      isOnlyStudent: false,
      isLeadership,
      canModerate: true,
      canAdmin: false,
    };
  }
  if (ctx.schoolRole === "director") {
    return {
      label: isKk ? "Басшы" : "Руководитель",
      tone: "leadership",
      isOnlyStudent: false,
      isLeadership: true,
      canModerate: false,
      canAdmin: false,
    };
  }
  if (ctx.schoolRole === "deputy") {
    return {
      label: isKk ? "Орынбасар" : "Заместитель",
      tone: "leadership",
      isOnlyStudent: false,
      isLeadership: true,
      canModerate: false,
      canAdmin: false,
    };
  }
  if (isOnlyStudent) {
    return {
      label: isKk ? "Оқушы" : "Ученик",
      tone: "student",
      isOnlyStudent: true,
      isLeadership: false,
      canModerate: false,
      canAdmin: false,
    };
  }
  return {
    label: isKk ? "Мұғалім" : "Учитель",
    tone: "teacher",
    isOnlyStudent: false,
    isLeadership: false,
    canModerate: false,
    canAdmin: false,
  };
}

/**
 * Единая информационная архитектура бокового меню MVP:
 * - Чёткие тематические группы без дублирующих названий.
 * - Адаптация под роль (Ученик / Учитель / Замы и Руководитель / Модератор / Админ).
 * - Быстрое создание КСП вынесено в отдельную главную CTA-кнопку сверху.
 */
export function buildSidebarModel(ctx: SidebarContext): SidebarModel {
  const c = appCopy(ctx.locale);
  const isKk = ctx.locale === "kk";
  const meta = resolveSidebarRoleMeta(ctx);
  const unread = ctx.unreadNotifications ?? 0;

  // ── 1. Изолированный кабинет Ученика (только разрешённые разделы) ──
  if (meta.isOnlyStudent) {
    return {
      roleLabel: meta.label,
      roleTone: meta.tone,
      showCreateCta: false,
      createCtaLabel: c.sidebar.createLesson,
      createCtaHref: "/dashboard?new=1",
      groups: [
        {
          id: "student-learning",
          label: c.sidebar.groups.studentLearning,
          items: [
            {
              id: "student-analytics",
              href: "/analytics",
              label: isKk ? "Менің үлгерімім" : "Моя успеваемость",
              icon: BarChart3,
              active: (p) => p === "/analytics" || p.startsWith("/analytics/"),
            },
            {
              id: "student-notifications",
              href: "/notifications",
              label: c.notifications,
              icon: Bell,
              badge: unread > 0 ? (unread > 99 ? "99+" : unread) : undefined,
              active: (p) => p.startsWith("/notifications"),
            },
          ],
        },
      ],
      footer: [
        {
          id: "settings",
          href: "/profile",
          label: c.sidebar.profileSecurity,
          icon: Settings,
          active: (p) => p.startsWith("/profile"),
        },
        {
          id: "help",
          href: "/feedback",
          label: c.nav.help,
          icon: CircleHelp,
          active: (p) => p.startsWith("/feedback"),
        },
      ],
    };
  }

  // ── 2. Рабочий кабинет педагога / руководства / платформы ──
  const sub = (href: string, label: string): SidebarSubItem => ({ href, label, active: (p) => p.startsWith(href) });

  // Генераторы школьных документов. «Справки ВШК» пишет руководство — учителю пункт не нужен.
  const generators: SidebarSubItem[] = [
    sub("/school/sor-soch", c.sidebar.sorSoch),
    sub("/school/iom", c.sidebar.iom),
    sub("/school/characteristics", c.sidebar.characteristics),
    sub("/school/homeroom", c.sidebar.homeroom),
    sub("/school/ent-modo", c.sidebar.entModo),
    ...(meta.isLeadership ? [sub("/school/vsk", c.sidebar.vsk)] : []),
  ];

  // Рабочие разделы школы учителя. Без школы они пусты, поэтому ссылка одна —
  // обзор с личной сводкой и предложением подключить школу.
  const inSchool = Boolean(ctx.schoolRole);
  const teacherSchool: SidebarSubItem[] = inSchool
    ? [
        { href: "/school/dashboard", label: c.sidebar.schoolOverview, active: (p) => p === "/school/dashboard" },
        sub("/school/attendance", c.sidebar.attendance),
        sub("/school/quality", c.sidebar.quality),
        sub("/school/curriculum", c.sidebar.curriculum),
        sub("/school/connectors", c.sidebar.connectors),
        ...(ctx.schoolRole === "admin" ? [sub("/school/settings", c.sidebar.schoolSettings)] : []),
      ]
    : [];

  const groups: SidebarGroup[] = [
    {
      id: "teaching",
      label: c.sidebar.groups.teaching,
      items: [
        {
          id: "home",
          href: "/dashboard",
          label: c.nav.home,
          icon: Home,
          active: (p) => p === "/dashboard",
        },
        {
          id: "plans",
          href: "/plans",
          label: c.sidebar.lessons,
          icon: CalendarDays,
          active: (p) =>
            p === "/plans" ||
            (p.startsWith("/plans/") && p !== "/plans/new") ||
            p.startsWith("/longterm") ||
            p.startsWith("/import") ||
            p.startsWith("/ai"),
          children: [
            {
              href: "/plans",
              label: c.subNav.kspList,
              active: (p) => p === "/plans" || (p.startsWith("/plans/") && p !== "/plans/new"),
            },
            sub("/longterm", c.subNav.longterm),
            sub("/import", c.subNav.importDocx),
            { href: "/ai/history", label: c.subNav.aiHistory, active: (p) => p.startsWith("/ai") },
          ],
        },
        {
          id: "library",
          href: "/library",
          label: c.nav.library,
          icon: BookOpen,
          active: (p) =>
            p.startsWith("/library") ||
            p.startsWith("/textbooks") ||
            p.startsWith("/kits") ||
            p.startsWith("/templates") ||
            p.startsWith("/favorites"),
          children: [
            sub("/library", c.subNav.publicLibrary),
            sub("/textbooks", c.subNav.textbooks),
            sub("/kits", c.subNav.kits),
            sub("/templates", c.subNav.templates),
            sub("/favorites", c.nav.favorites),
          ],
        },
      ],
    },
    {
      id: "performance",
      label: c.sidebar.groups.performance,
      items: [
        {
          id: "gradebook",
          href: "/gradebook",
          label: c.sidebar.journal,
          icon: BookMarked,
          active: (p) => p.startsWith("/gradebook") || p.startsWith("/assignments"),
        },
        {
          id: "smart-analytics",
          href: "/analytics",
          label: c.sidebar.smartAnalytics,
          icon: BarChart3,
          active: (p) => p === "/analytics" || (p.startsWith("/analytics/") && !p.startsWith("/analytics/school")),
        },
      ],
    },
    {
      id: "automation",
      label: c.sidebar.groups.automation,
      items: [
        {
          id: "generators",
          href: "/school/sor-soch",
          label: c.sidebar.generators,
          icon: FileText,
          active: (p) => generators.some((g) => g.active(p)),
          children: generators,
        },
        {
          id: "ai-agent",
          href: "/school",
          label: c.nav.agent,
          icon: Bot,
          active: (p) => p === "/school" || p.startsWith("/school/agents") || p.startsWith("/school/workspace"),
          children: [
            { href: "/school", label: c.sidebar.agentWorkspace, active: (p) => p === "/school" || p.startsWith("/school/workspace") },
            sub("/school/agents", c.sidebar.agentHistory),
          ],
        },
        ...(meta.isLeadership
          ? []
          : [
              {
                id: "school",
                href: "/school/dashboard",
                label: c.nav.os,
                icon: School,
                active: (p: string) =>
                  p === "/school/dashboard" || p.startsWith("/school/create") || teacherSchool.some((item) => item.active(p)),
                children: teacherSchool.length ? teacherSchool : undefined,
              },
            ]),
      ],
    },
  ];

  // Секция руководства школы (Руководитель / Замы)
  if (meta.isLeadership) {
    const overviewChildren: SidebarSubItem[] = [
      { href: "/school/dashboard", label: c.sidebar.schoolOverview, active: (p) => p === "/school/dashboard" },
      sub("/school/attendance", c.sidebar.attendance),
      sub("/school/quality", c.sidebar.quality),
      sub("/school/curriculum", c.sidebar.curriculum),
    ];
    const settingsChildren: SidebarSubItem[] = [
      sub("/school/settings", c.sidebar.schoolSettings),
      sub("/school/connectors", c.sidebar.connectors),
    ];
    groups.push({
      id: "school-management",
      label: c.sidebar.groups.schoolManagement,
      items: [
        {
          id: "school-overview",
          href: "/school/dashboard",
          label: c.sidebar.schoolOverview,
          icon: LayoutGrid,
          active: (p) => p.startsWith("/school/create") || overviewChildren.some((item) => item.active(p)),
          children: overviewChildren,
        },
        {
          id: "school-approvals",
          href: "/school/approvals",
          label: c.sidebar.approvals,
          icon: CheckSquare,
          active: (p) => p.startsWith("/school/approvals"),
        },
        {
          id: "school-reports",
          href: "/school/reports",
          label: c.sidebar.schoolReports,
          icon: FileBarChart2,
          active: (p) => p.startsWith("/school/reports") || p.startsWith("/analytics/school"),
        },
        {
          id: "school-members",
          href: "/school/teachers",
          label: c.sidebar.membersRoles,
          icon: Users,
          active: (p) => p.startsWith("/school/teachers") || p.startsWith("/school/classes") || p.startsWith("/school/students"),
        },
        {
          id: "school-settings",
          href: "/school/settings",
          label: c.sidebar.schoolSettings,
          icon: Settings2,
          active: (p) => settingsChildren.some((item) => item.active(p)),
          children: settingsChildren,
        },
        {
          id: "school-safety",
          href: "/school/safety",
          label: c.sidebar.schoolSafety,
          icon: ShieldAlert,
          active: (p) => p.startsWith("/school/safety"),
        },
      ],
    });
  }

  // Секция платформы (Модераторы Платформы и Администратор)
  if (meta.canModerate || meta.canAdmin) {
    groups.push({
      id: "platform",
      label: c.sidebar.groups.platform,
      items: [
        ...(meta.canModerate
          ? [
              {
                id: "platform-moderation",
                href: "/admin/moderation",
                label: c.sidebar.platformModeration,
                icon: ShieldAlert,
                active: (p: string) => p.startsWith("/admin/moderation"),
              },
            ]
          : []),
        ...(meta.canAdmin
          ? [
              {
                id: "platform-admin",
                href: "/admin",
                label: c.sidebar.platformAdmin,
                icon: ShieldCheck,
                active: (p: string) => p === "/admin" || (p.startsWith("/admin/") && !p.startsWith("/admin/moderation")),
              },
            ]
          : []),
      ],
    });
  }

  const footer: SidebarItem[] = [
    {
      id: "notifications",
      href: "/notifications",
      label: c.notifications,
      icon: Bell,
      badge: unread > 0 ? (unread > 99 ? "99+" : unread) : undefined,
      active: (p) => p.startsWith("/notifications"),
    },
    {
      id: "settings",
      href: "/profile",
      label: c.sidebar.profileSecurity,
      icon: Settings,
      active: (p) => p.startsWith("/profile"),
    },
    {
      id: "help",
      href: "/feedback",
      label: c.nav.help,
      icon: CircleHelp,
      active: (p) => p.startsWith("/feedback"),
    },
  ];

  return {
    roleLabel: meta.label,
    roleTone: meta.tone,
    showCreateCta: true,
    createCtaLabel: c.sidebar.createLesson,
    createCtaHref: "/dashboard?new=1",
    groups,
    footer,
  };
}
