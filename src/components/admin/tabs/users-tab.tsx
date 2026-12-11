"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Download, KeyRound, Search } from "lucide-react";
import { useState } from "react";
import { AdminPasswordResetForm } from "@/components/admin/password-reset-form";
import { createPasswordResetLinkAction } from "@/app/actions/admin";
import { fmtKzDate, fmtNum, type DashboardData } from "./shared";

function downloadUsersCsv(
  users: DashboardData["users"],
) {
  const header = "ID,Name,Email,KspMonth,ImagesMonth,CreatedAt";
  const esc = (v: string | number | null) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = users.map((u) =>
    [
      esc(u.id),
      esc(u.name),
      esc(u.email),
      u.generations,
      u.images,
      esc(u.createdAt),
    ].join(","),
  );
  const blob = new Blob(["\uFEFF" + [header, ...rows].join("\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `mekty-users-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function UsersTab({ data }: { data: DashboardData }) {
  const [busyUserAction, setBusyUserAction] = useState<string | null>(null);
  const [userNotice, setUserNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [userResetLinks, setUserResetLinks] = useState<Record<string, string>>({});

  function pageHref(page: number) {
    return `/admin?${new URLSearchParams({ tab: "users", q: data.query.q, page: String(page) })}`;
  }

  const filteredUsers = data.users;

  async function quickUserPasswordReset(userId: string, email: string) {
    setBusyUserAction(userId);
    setUserNotice(null);
    try {
      const res = await createPasswordResetLinkAction({ email });
      if (!res.ok) throw new Error(res.error);
      setUserResetLinks((prev) => ({ ...prev, [userId]: res.resetUrl }));
      await navigator.clipboard.writeText(res.resetUrl).catch(() => {});
      setUserNotice({
        ok: true,
        text: `Одноразовая ссылка сброса пароля для ${email} скопирована в буфер обмена!`,
      });
    } catch (e) {
      setUserNotice({ ok: false, text: e instanceof Error ? e.message : "Ошибка создания ссылки" });
    } finally {
      setBusyUserAction(null);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-border bg-surface p-5">
        <div>
          <h2 className="text-xl font-bold">
            Управление пользователями ({fmtNum(data.matchedUsers)})
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Поиск учителей, расход AI за месяц и ссылка восстановления пароля прямо в строке таблицы.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => downloadUsersCsv(filteredUsers)}
        >
          <Download className="size-4" /> Выгрузить CSV ({filteredUsers.length})
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
        <form action="/admin" method="get" className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <input type="hidden" name="tab" value="users" />
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              name="q"
              defaultValue={data.query.q}
              maxLength={100}
              placeholder="Имя учителя, email или ID…"
              className="pl-9"
            />
          </div>
          <Button type="submit" size="sm">
            Найти
          </Button>
          {data.query.q && (
            <Link
              prefetch={false}
              href="/admin?tab=users"
              className="text-xs text-muted-foreground underline hover:text-foreground"
            >
              Сбросить поиск
            </Link>
          )}
        </form>
      </div>

      {userNotice && (
        <div
          role={userNotice.ok ? "status" : "alert"}
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            userNotice.ok
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          {userNotice.text}
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <th className="p-3.5">Учитель</th>
              <th className="p-3.5">Расход за месяц</th>
              <th className="p-3.5">Регистрация</th>
              <th className="p-3.5 text-right">Быстрые действия</th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.map((u) => {
              const isBusy = busyUserAction === u.id;
              return (
                <tr
                  key={u.id}
                  className="border-b border-border last:border-0 hover:bg-muted/20"
                >
                  <td className="p-3.5">
                    <Link
                      prefetch={false}
                      href={`/admin/users/${u.id}`}
                      className="font-semibold text-foreground hover:text-primary hover:underline"
                    >
                      {u.name || "Без имени"}
                    </Link>
                    <div className="text-xs text-muted-foreground">{u.email}</div>
                    {userResetLinks[u.id] && (
                      <div className="mt-1.5 flex items-center gap-1.5 rounded bg-amber-500/10 px-2 py-1 text-[11px]">
                        <span className="truncate max-w-[240px] font-mono">
                          {userResetLinks[u.id]}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(userResetLinks[u.id]!);
                          }}
                          className="font-semibold text-primary underline"
                        >
                          Копировать
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="p-3.5 text-xs tabular-nums">
                    <div>
                      КСП: <b>{u.generations}</b>
                    </div>
                    <div className="text-muted-foreground">
                      Картинки: {u.images}
                    </div>
                  </td>
                  <td className="p-3.5 text-xs text-muted-foreground">
                    {fmtKzDate(u.createdAt, false)}
                  </td>
                  <td className="p-3.5">
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => void quickUserPasswordReset(u.id, u.email)}
                        title="Скопировать одноразовую ссылку сброса пароля"
                      >
                        <KeyRound className="size-3.5" />
                        Сброс
                      </Button>

                      <Button asChild size="sm" variant="ghost">
                        <Link prefetch={false} href={`/admin/users/${u.id}`}>
                          Карточка →
                        </Link>
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {filteredUsers.length === 0 && (
          <p className="p-8 text-center text-sm text-muted-foreground">
            Пользователи по заданному фильтру не найдены.
          </p>
        )}
      </div>

      {data.pages > 1 && (
        <nav
          aria-label="Страницы пользователей"
          className="flex items-center justify-between rounded-xl border border-border bg-surface px-4 py-3 text-sm"
        >
          <span>
            Страница <b>{data.query.page}</b> из <b>{data.pages}</b>
          </span>
          <div className="flex gap-2">
            {data.query.page > 1 && (
              <Button asChild variant="outline" size="sm">
                <Link prefetch={false} href={pageHref(data.query.page - 1)}>
                  ← Назад
                </Link>
              </Button>
            )}
            {data.query.page < data.pages && (
              <Button asChild variant="outline" size="sm">
                <Link prefetch={false} href={pageHref(data.query.page + 1)}>
                  Далее →
                </Link>
              </Button>
            )}
          </div>
        </nav>
      )}

      <AdminPasswordResetForm />
    </section>
  );
}
