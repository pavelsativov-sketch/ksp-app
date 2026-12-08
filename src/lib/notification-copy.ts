import type { Locale } from "@/lib/i18n/dictionaries";
import type { AppNotificationKind, AppNotificationParams } from "@/lib/notification-types";

const str = (p: AppNotificationParams, k: string) => String(p[k] ?? "");

export const notificationCopy: Record<Locale, {
  title: string;
  lead: string;
  empty: string;
  markAllRead: string;
  unreadCount: (count: number) => string;
  createdAt: string;
  error: string;
  kinds: Record<AppNotificationKind, string>;
  /** Строка подробностей из params (если уведомление их несёт). */
  details?: Partial<Record<AppNotificationKind, (p: AppNotificationParams) => string>>;
}> = {
  ru: {
    title: "Уведомления",
    lead: "Комментарии к КСП, статусы согласования и новые результаты заданий. Уведомления не содержат имён учеников и их ответов.",
    empty: "Новых уведомлений пока нет.",
    markAllRead: "Отметить всё как прочитанное",
    unreadCount: (count) => `Непрочитанных: ${count}`,
    createdAt: "Получено",
    error: "Не удалось обновить уведомления. Попробуйте ещё раз.",
    kinds: {
      school_review_needed: "КСП ожидает проверки",
      school_comment: "Новый комментарий к КСП",
      school_approval_update: "Изменился статус согласования КСП",
      student_result: "Поступил новый результат задания",
      admin_lead_pro: "Новая заявка на тариф Учитель Pro",
      admin_lead_school: "Новая заявка на подключение школы",
      admin_password_reset: "Запрос сброса пароля (требуется ссылка поддержки)",
      admin_feedback: "Новое обращение в поддержку",
      plan_activated: "Тариф успешно активирован",
      school_invite: "Приглашение в рабочее пространство школы",
      performance_gap: "После загрузки оценок найдены пробелы по темам — откройте аналитику класса",
      ai_safety_alert: "Сработала защита AI (попытка обхода цензуры или запрещённый запрос) — проверьте журнал безопасности",
    },
    details: {
      performance_gap: (p) =>
        `${str(p, "className")}, ${str(p, "subject")}: пробел по теме «${str(p, "topic")}» у ${str(p, "students")} ${Number(p.students) % 10 === 1 && Number(p.students) % 100 !== 11 ? "ученика" : "учеников"} (средний ${str(p, "avgPct")}%)`,
    },
  },
  kk: {
    title: "Хабарландырулар",
    lead: "ҚМЖ түсініктемелері, келісу мәртебесі және тапсырмалардың жаңа нәтижелері. Хабарландыруларда оқушының аты мен жауаптары көрсетілмейді.",
    empty: "Әзірге жаңа хабарландыру жоқ.",
    markAllRead: "Барлығын оқылған деп белгілеу",
    unreadCount: (count) => `Оқылмағаны: ${count}`,
    createdAt: "Алынған уақыты",
    error: "Хабарландыруларды жаңарту мүмкін болмады. Қайталап көріңіз.",
    kinds: {
      school_review_needed: "ҚМЖ тексеруді күтуде",
      school_comment: "ҚМЖ бойынша жаңа пікір",
      school_approval_update: "ҚМЖ келісу мәртебесі өзгерді",
      student_result: "Тапсырманың жаңа нәтижесі алынды",
      admin_lead_pro: "Мұғалім Pro тарифіне жаңа өтінім",
      admin_lead_school: "Мектепті қосуға жаңа өтінім",
      admin_password_reset: "Құпиясөзді қалпына келтіру сұрауы (қолдау сілтемесі қажет)",
      admin_feedback: "Қолдау қызметіне жаңа хабарлама",
      plan_activated: "Тариф сәтті белсендірілді",
      school_invite: "Мектеп кеңістігіне шақыру",
      performance_gap: "Бағаларды жүктегеннен кейін тақырыптар бойынша олқылықтар табылды — сынып талдауын ашыңыз",
      ai_safety_alert: "AI қорғанысы іске қосылды (цензураны айналып өту немесе тыйым салынған сұрау) — қауіпсіздік журналын тексеріңіз",
    },
    details: {
      performance_gap: (p) =>
        `${str(p, "className")}, ${str(p, "subject")}: «${str(p, "topic")}» тақырыбы бойынша ${str(p, "students")} оқушыда олқылық (орташа ${str(p, "avgPct")}%)`,
    },
  },
};
