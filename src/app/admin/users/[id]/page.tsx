import Link from "next/link";
import { getAdminUserDetail, type AdminUserDetail } from "@/lib/admin/users";
import { adminMetadata, adminPageError } from "@/lib/admin/page-guard";
import { UserEmergencyActions } from "@/components/admin/user-actions";
import { Reset2faButton } from "@/components/admin/reset-2fa-button";
import s from "@/components/admin/admin.module.css";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const generateMetadata = adminMetadata("Пользователь — Mekty");

const date = (value: string | null) => value ? new Date(value).toLocaleString("ru-RU", { timeZone: "Asia/Almaty" }) : "—";
const ACTIONS: Record<string, string> = {
  password_reset_link: "Ссылка сброса пароля",
  revoke_sessions: "Сброс сессий",
  revoke_api_keys: "Отзыв API-ключей",
  revoke_student_links: "Закрытие ссылок учеников",
  emergency_switch: "Аварийный рубильник",
  reset_2fa: "Сброс 2FA",
};

function Usage({ label, used }: { label: string; used: number }) {
  return <div className={s.card}>
    <p className={s.cardLabel}>{label}</p>
    <p className={s.cardValue}>{used}</p>
  </div>;
}

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let user: AdminUserDetail;
  try {
    user = await getAdminUserDetail(id);
  } catch (error) {
    const message = adminPageError(error, `/admin/users/${encodeURIComponent(id)}`);
    return <main className="mx-auto max-w-3xl px-4 py-16"><h1 className="text-3xl">Пользователь</h1>
      <p role="alert" className="mt-4">{message}</p>
      <Link href="/admin/users" prefetch={false} className="mt-4 inline-block underline">К списку</Link></main>;
  }
  return <main className="mx-auto max-w-[1200px] space-y-6 px-4 py-10 md:px-6">
    <header className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
        <Link prefetch={false} href="/admin?tab=users" className="rounded-lg border border-border bg-surface px-3 py-1.5 hover:bg-muted">← В Админ-панель (Пользователи)</Link>
        <Link prefetch={false} href="/admin" className="text-muted-foreground underline hover:text-foreground">Дашборд</Link>
      </div>
      <h1 className="editorial-display mt-2 text-3xl sm:text-4xl">{user.name || "Без имени"}</h1>
      <p className="text-sm text-muted-foreground">{user.email} · ID <span className="tabular-nums">{user.id}</span> · регистрация {date(user.createdAt)}</p>
    </header>

    <section aria-label="Расход в текущем месяце" className={s.cards}>
      <Usage label="КСП в месяце" used={user.usage.generations} />
      <Usage label="AI-операции" used={user.usage.assist} />
      <Usage label="Изображения" used={user.usage.images} />
      <div className={s.card}><p className={s.cardLabel}>Планов всего</p><p className={s.cardValue}>{user.plansCount}</p></div>
    </section>

    <section className={s.panel}>
      <h2 className={s.panelTitle}>Аварийная безопасность аккаунта</h2>
      <p className={s.muted}>При подозрении на компрометацию аккаунта, ключа журнала или ссылок учеников: действия срабатывают немедленно и пишутся в журнал безопасности.</p>
      <UserEmergencyActions userId={user.id} email={user.email} />
      <div className="mt-3"><Reset2faButton userId={user.id} email={user.email} /></div>
    </section>

    <section className="grid gap-4 lg:grid-cols-2">
      <div className={`${s.panel} ${s.tableWrap}`}><h2 className={s.panelTitle}>Последние планы</h2>
        <table className={s.table}><thead><tr><th>Название</th><th>Изменён (UTC)</th></tr></thead>
          <tbody>{user.recentPlans.map((p) => <tr key={p.id}><td>{p.title}</td><td>{date(p.updatedAt)}</td></tr>)}</tbody></table>
        {!user.recentPlans.length && <p className={s.muted}>Планов нет.</p>}</div>
      <div className={`${s.panel} ${s.tableWrap}`}><h2 className={s.panelTitle}>Последние AI-события</h2>
        <table className={s.table}><thead><tr><th>Задача</th><th>Тип</th><th>Итог</th><th>Время (UTC)</th></tr></thead>
          <tbody>{user.recentEvents.map((e) => <tr key={e.id}><td>{e.task}</td><td>{e.kind}</td><td>{e.ok ? "успех" : "сбой"}</td><td>{date(e.at)}</td></tr>)}</tbody></table>
        {!user.recentEvents.length && <p className={s.muted}>Событий за 90 дней нет.</p>}</div>
    </section>

    <section className={`${s.panel} ${s.tableWrap}`}><h2 className={s.panelTitle}>Журнал действий администратора</h2>
      <table className={s.table}><thead><tr><th>Время (UTC)</th><th>Действие</th><th>Администратор</th><th>Данные</th></tr></thead>
        <tbody>{user.actions.map((a) => <tr key={a.id}><td>{date(a.at)}</td><td>{ACTIONS[a.action] ?? a.action}</td><td className={s.small}>{a.adminId}</td><td className={`${s.small} break-all`}>{a.payload}</td></tr>)}</tbody></table>
      {!user.actions.length && <p className={s.muted}>Действий пока не было.</p>}
    </section>
  </main>;
}
