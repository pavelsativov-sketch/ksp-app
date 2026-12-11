"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ExternalLink, Eye, EyeOff, Loader2, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { HiddenPlansList, ModerationQueue } from "@/components/admin/moderation-controls";
import { hidePlanAction, unhidePlanAction } from "@/app/actions/admin";
import type { AdminControlCenterExtras } from "@/lib/admin/control-center";
import type { HiddenPlanItem, ModerationQueueItem } from "@/lib/moderation";
import { fmtKzDate, fmtNum } from "./shared";

export function ContentTab({
  extras,
  queue,
  hiddenPlans,
}: {
  extras: AdminControlCenterExtras;
  queue: ModerationQueueItem[];
  hiddenPlans: HiddenPlanItem[];
}) {
  const router = useRouter();
  const [planSearch, setPlanSearch] = useState("");
  const [plansState, setPlansState] = useState(extras.recentPlans);
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);

  const filteredPlans = useMemo(() => {
    const q = planSearch.trim().toLowerCase();
    if (!q) return plansState;
    return plansState.filter((p) =>
      [p.title, p.ownerEmail, p.ownerName, `${p.grade}`]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [plansState, planSearch]);

  async function togglePlanVisibility(planId: string, currentlyHidden: boolean) {
    setBusyPlanId(planId);
    try {
      const res = currentlyHidden
        ? await unhidePlanAction({ planId })
        : await hidePlanAction({ planId });
      if (res.ok) {
        setPlansState((prev) =>
          prev.map((p) => (p.id === planId ? { ...p, hidden: !currentlyHidden } : p)),
        );
        router.refresh();
      }
    } finally {
      setBusyPlanId(null);
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-border bg-surface p-5">
        <h2 className="text-xl font-bold">Модерация уроков, публичная библиотека и школы</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Управляйте жалобами, скрывайте/возвращайте любые планы из библиотеки в 1 клик и просматривайте подключённые организации.
        </p>
      </div>

      {/* Очередь жалоб и скрытые планы */}
      <div className="space-y-4 rounded-2xl border border-border bg-surface p-5">
        <h3 className="text-lg font-bold">
          Жалобы пользователей ({queue.length}) и скрытые уроки ({hiddenPlans.length})
        </h3>
        <ModerationQueue items={queue} />
        <HiddenPlansList items={hiddenPlans} />
      </div>

      {/* Все последние уроки с прямой модерацией в 1 клик */}
      <div className="space-y-4 rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold">Последние созданные КСП на платформе</h3>
            <p className="text-xs text-muted-foreground">
              Всего планов: {fmtNum(extras.counts.totalPlans)} · В публичной библиотеке:{" "}
              {fmtNum(extras.counts.publicPlans)}
            </p>
          </div>
          <div className="relative w-72 max-w-full">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={planSearch}
              onChange={(e) => setPlanSearch(e.target.value)}
              placeholder="Фильтр по теме или автору…"
              className="pl-9"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <th className="p-3">Тема урока</th>
                <th className="p-3">Автор</th>
                <th className="p-3">Доступ</th>
                <th className="p-3">Создан</th>
                <th className="p-3 text-right">Действия</th>
              </tr>
            </thead>
            <tbody>
              {filteredPlans.map((p) => (
                <tr key={p.id} className="border-b border-border last:border-0">
                  <td className="p-3">
                    <Link
                      href={`/plans/${p.id}`}
                      target="_blank"
                      className="inline-flex items-center gap-1 font-semibold hover:text-primary hover:underline"
                    >
                      {p.title}
                      <ExternalLink className="size-3 shrink-0" />
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {p.grade} кл. · {p.language === "kz" ? "ҚАЗ" : "РУС"} · просмотров{" "}
                      {p.viewsCount} · ★ {p.likesCount}
                    </div>
                  </td>
                  <td className="p-3 text-xs">
                    <div className="font-medium">{p.ownerName || "—"}</div>
                    <div className="text-muted-foreground">{p.ownerEmail || p.ownerId}</div>
                  </td>
                  <td className="p-3 text-xs">
                    {p.hidden ? (
                      <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 font-semibold text-rose-700 dark:text-rose-300">
                        Скрыт модератором
                      </span>
                    ) : p.visibility === "public" ? (
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                        В библиотеке
                      </span>
                    ) : (
                      <span className="rounded-full bg-muted px-2.5 py-0.5 text-muted-foreground">
                        Личный
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-xs text-muted-foreground">
                    {fmtKzDate(p.createdAt)}
                  </td>
                  <td className="p-3 text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyPlanId === p.id}
                      onClick={() => void togglePlanVisibility(p.id, p.hidden)}
                    >
                      {busyPlanId === p.id ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : p.hidden ? (
                        <Eye className="size-3.5 text-emerald-600" />
                      ) : (
                        <EyeOff className="size-3.5 text-rose-500" />
                      )}
                      {p.hidden ? "Вернуть" : "Скрыть"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Зарегистрированные школы */}
      <div className="space-y-4 rounded-2xl border border-border bg-surface p-5">
        <h3 className="text-lg font-bold">
          Зарегистрированные школы ({extras.schools.length})
        </h3>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <th className="p-3">Школа</th>
                <th className="p-3">Город / Регион</th>
                <th className="p-3">Код приглашения</th>
                <th className="p-3">Педагогов</th>
                <th className="p-3">Учеников</th>
                <th className="p-3">Дата создания</th>
              </tr>
            </thead>
            <tbody>
              {extras.schools.map((sch) => (
                <tr key={sch.id} className="border-b border-border last:border-0">
                  <td className="p-3 font-semibold">{sch.name}</td>
                  <td className="p-3 text-xs text-muted-foreground">
                    {sch.city}, {sch.region} ({sch.academicYear})
                  </td>
                  <td className="p-3">
                    <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs font-bold">
                      {sch.code}
                    </code>
                  </td>
                  <td className="p-3 tabular-nums font-medium">{sch.membersCount}</td>
                  <td className="p-3 tabular-nums">{sch.studentsCount}</td>
                  <td className="p-3 text-xs text-muted-foreground">
                    {fmtKzDate(sch.createdAt, false)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {extras.schools.length === 0 && (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Организации ещё не создавались.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
