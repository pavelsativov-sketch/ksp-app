"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmergencySecurityPanel } from "@/components/admin/emergency-panel";
import type { AdminControlCenterExtras } from "@/lib/admin/control-center";
import { fmtKzDate, fmtNum } from "./shared";

const AUDIT_ACTION_LABEL: Record<string, string> = {
  password_reset_link: "Ссылка сброса пароля",
  hide_plan: "Скрытие урока",
  unhide_plan: "Возврат урока",
  revoke_sessions: "Сброс сессий",
  revoke_api_keys: "Отзыв API-ключей",
  revoke_student_links: "Закрытие ссылок учеников",
  emergency_switch: "Аварийный рубильник",
  reset_2fa: "Сброс 2FA",
};

export function AuditTab({ extras }: { extras: AdminControlCenterExtras }) {
  return (
    <section className="space-y-6">
      <EmergencySecurityPanel />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-5">
        <div>
          <h2 className="text-xl font-bold">Журнал действий администраторов и посещаемость</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Ручные действия администраторов, ссылки сброса пароля и статистика посещений разделов за 30 дней.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link prefetch={false} href="/admin/analytics">
            Подробные графики событий →
          </Link>
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-border bg-surface p-4">
          <div className="text-xs text-muted-foreground">Просмотры страниц (30 дн.)</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">
            {fmtNum(extras.siteAnalytics.pageViews30d)}
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <div className="text-xs text-muted-foreground">Скачиваний документов (30 дн.)</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">
            {fmtNum(extras.siteAnalytics.exports30d)}
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <div className="text-xs text-muted-foreground">Возвращающиеся учителя (30 дн.)</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">
            {fmtNum(extras.siteAnalytics.returningUsers30d)}
          </div>
        </div>
      </div>

      {extras.siteAnalytics.topPages.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-border bg-surface p-5">
          <h3 className="text-base font-bold">Самые посещаемые разделы за 30 дней</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {extras.siteAnalytics.topPages.map((tp) => (
              <div
                key={tp.path}
                className="flex items-center justify-between rounded-xl border border-border px-3.5 py-2 text-xs"
              >
                <span className="truncate font-mono">{tp.path}</span>
                <span className="ml-2 font-bold tabular-nums">{fmtNum(tp.views)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-3 rounded-2xl border border-border bg-surface p-5">
        <h3 className="text-lg font-bold">Последние действия администраторов</h3>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <th className="p-3">Время (Алматы)</th>
                <th className="p-3">Операция</th>
                <th className="p-3">Кому / Объект</th>
                <th className="p-3">Детали</th>
                <th className="p-3">Администратор</th>
              </tr>
            </thead>
            <tbody>
              {extras.auditRows.map((row) => (
                <tr key={row.id} className="border-b border-border last:border-0">
                  <td className="p-3 text-xs text-muted-foreground whitespace-nowrap">
                    {fmtKzDate(row.at)}
                  </td>
                  <td className="p-3">
                    <span className="rounded-md bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                      {AUDIT_ACTION_LABEL[row.action] ?? row.action}
                    </span>
                  </td>
                  <td className="p-3 text-xs font-medium">
                    {row.targetEmail || row.targetUserId || "—"}
                  </td>
                  <td className="p-3 text-xs text-muted-foreground">{row.summary}</td>
                  <td className="p-3 text-xs text-muted-foreground">
                    {row.adminEmail || row.adminId}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {extras.auditRows.length === 0 && (
            <p className="p-6 text-center text-sm text-muted-foreground">
              В журнале действий администратора пока нет записей.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
