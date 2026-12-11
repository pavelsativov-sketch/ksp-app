"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import { MailDiagnosticsCard } from "@/components/admin/mail-diagnostics-card";
import type { AdminControlCenterExtras } from "@/lib/admin/control-center";
import { fmtKzDate, fmtNum } from "./shared";

export function AiTab({ extras }: { extras: AdminControlCenterExtras }) {
  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-border bg-surface p-5">
        <h2 className="text-xl font-bold">Статус ИИ-провайдеров и ключей окружения</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Безопасная диагностика подключённых сервисов (значения секретных ключей скрыты) и реальная статистика ответов каждой нейросети за последние 30 дней.
        </p>
      </div>

      {/* Карта подключённых переменных окружения */}
      <div className="grid gap-4 lg:grid-cols-3">
        {(
          [
            ["text_ai", "Текстовые ИИ-модели (КСП, СОР/СОЧ)"],
            ["media_ai", "Картинки и презентации (.pptx)"],
            ["infra", "Поиск учебников (RAG) и почта"],
          ] as const
        ).map(([groupKey, groupTitle]) => (
          <div
            key={groupKey}
            className="space-y-3 rounded-2xl border border-border bg-surface p-4"
          >
            <h3 className="text-sm font-bold">{groupTitle}</h3>
            <div className="space-y-2.5">
              {extras.envStatuses
                .filter((item) => item.group === groupKey)
                .map((item) => (
                  <div
                    key={item.key}
                    className="rounded-xl border border-border/80 bg-muted/25 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{item.name}</span>
                      {item.configured ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="size-3" /> Активен
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 font-medium text-muted-foreground">
                          <XCircle className="size-3" /> Не задан
                        </span>
                      )}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-muted-foreground">
                      {item.key}
                    </div>
                    <p className="mt-1 text-muted-foreground">{item.hint}</p>
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>

      {/* Живая диагностика и тест почты / Telegram / колокольчика */}
      <MailDiagnosticsCard
        resendConfigured={extras.envStatuses.some((e) => e.key === "RESEND_API_KEY" && e.configured)}
        telegramConfigured={extras.envStatuses.some((e) => e.key === "TELEGRAM_BOT_TOKEN" && e.configured)}
      />

      {/* Живая таблица телеметрии моделей */}
      <div className="space-y-3 rounded-2xl border border-border bg-surface p-5">
        <div>
          <h3 className="text-lg font-bold">Живая телеметрия моделей за 30 дней</h3>
          <p className="text-xs text-muted-foreground">
            Показывает, какие провайдеры реально отвечают быстрее всего, а какие упираются в квоту (429 / 402).
          </p>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <th className="p-3">Провайдер / Модель</th>
                <th className="p-3">Вызовов</th>
                <th className="p-3">Надёжность</th>
                <th className="p-3">Ср. время</th>
                <th className="p-3">Последний вызов</th>
                <th className="p-3">Последняя ошибка (если была)</th>
              </tr>
            </thead>
            <tbody>
              {extras.providerHealth.map((p) => (
                <tr
                  key={`${p.provider}:${p.model}`}
                  className="border-b border-border last:border-0"
                >
                  <td className="p-3">
                    <div className="font-semibold">{p.provider}</div>
                    <div className="font-mono text-xs text-muted-foreground">{p.model}</div>
                  </td>
                  <td className="p-3 tabular-nums">
                    <b>{fmtNum(p.calls)}</b>{" "}
                    <span className="text-xs text-muted-foreground">
                      (ок: {p.okCount}, сбоев: {p.failCount})
                    </span>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-20 overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full rounded-full ${
                            p.successRate >= 85
                              ? "bg-emerald-500"
                              : p.successRate >= 50
                                ? "bg-amber-500"
                                : "bg-rose-500"
                          }`}
                          style={{ width: `${p.successRate}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold tabular-nums">
                        {p.successRate}%
                      </span>
                    </div>
                  </td>
                  <td className="p-3 text-xs tabular-nums">
                    {(p.avgDurationMs / 1000).toFixed(2)} с
                  </td>
                  <td className="p-3 text-xs text-muted-foreground">
                    {fmtKzDate(p.lastSeenAt)}
                  </td>
                  <td className="p-3 text-xs text-rose-600 dark:text-rose-400 max-w-xs truncate">
                    {p.lastError || <span className="text-muted-foreground">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {extras.providerHealth.length === 0 && (
            <p className="p-6 text-center text-sm text-muted-foreground">
              За последние 30 дней телеметрия ИИ-вызовов пока пуста.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
