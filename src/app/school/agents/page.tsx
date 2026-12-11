"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleCheck, CircleX, Loader2 } from "lucide-react";
import { setActiveAgentTask } from "@/components/agents/agent-dock";
import { Button } from "@/components/ui/button";
import { useUiLocale } from "@/components/i18n/use-ui-locale";

const T = {
  ru: {
    loadFailed: "Не удалось загрузить задачи.", kicker: "ИИ-агент", title: "История задач агента", newTask: "+ Новая задача",
    loading: "Загрузка…", empty: "Задач пока нет.", first: "Дайте первую задачу", open: "Открыть сессию", back: "← К рабочей области",
    status: { queued: "в очереди", running: "выполняется", completed: "готово", failed: "ошибка", stopped: "остановлена" } as Record<string, string>,
  },
  kk: {
    loadFailed: "Тапсырмаларды жүктеу мүмкін болмады.", kicker: "ЖИ-агент", title: "Агент тапсырмаларының тарихы", newTask: "+ Жаңа тапсырма",
    loading: "Жүктелуде…", empty: "Әзірге тапсырма жоқ.", first: "Алғашқы тапсырманы беріңіз", open: "Сессияны ашу", back: "← Жұмыс кеңістігіне",
    status: { queued: "кезекте", running: "орындалуда", completed: "дайын", failed: "қате", stopped: "тоқтатылды" } as Record<string, string>,
  },
};

interface TaskRow {
  id: string;
  title: string;
  prompt?: string;
  status: string;
  result: string | null;
  error: string | null;
  createdAt: string;
}

/** История задач агента: клик по задаче снова открывает живое окно сессии. */
export default function AgentHistoryPage() {
  const router = useRouter();
  const { locale } = useUiLocale();
  const t = T[locale === "kk" ? "kk" : "ru"];
  const [tasks, setTasks] = useState<TaskRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/agents/task")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: { tasks: TaskRow[] }) => { if (alive) setTasks(data.tasks ?? []); })
      .catch((e: Error) => {
        if (e.message === "401") { router.push("/login?next=/school/agents"); return; }
        if (alive) setError(t.loadFailed);
      });
    return () => { alive = false; };
  }, [router, t.loadFailed]);

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 md:px-6">
      <header className="mb-6 flex items-start justify-between gap-4 flex-wrap">
        <div>
          <p className="editorial-kicker">{t.kicker}</p>
          <h1 className="editorial-display mt-2 text-3xl">{t.title}</h1>
        </div>
        <Link href="/school" className="shrink-0 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90">
          {t.newTask}
        </Link>
      </header>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {tasks === null && !error && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> {t.loading}</p>
      )}

      {tasks?.length === 0 && (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          {t.empty} <Link href="/school" className="editorial-link font-semibold">{t.first}</Link>.
        </p>
      )}

      <ul className="space-y-2">
        {tasks?.map((task) => (
          <li key={task.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{task.title}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {new Date(task.createdAt).toLocaleString(locale === "kk" ? "kk-KZ" : "ru-RU")}
                {task.status === "completed" && task.result ? ` — ${task.result.slice(0, 80)}` : ""}
                {task.status === "failed" && task.error ? ` — ${task.error.slice(0, 80)}` : ""}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {task.status === "queued" && <Loader2 className="size-4 text-violet-500" aria-label={t.status.queued} />}
              {task.status === "running" && <Loader2 className="size-4 animate-spin text-warning" aria-label={t.status.running} />}
              {task.status === "completed" && <CircleCheck className="size-4 text-emerald-500" aria-label={t.status.completed} />}
              {task.status === "failed" && <CircleX className="size-4 text-red-500" aria-label={t.status.failed} />}
              {task.status === "stopped" && <CircleX className="size-4 text-muted-foreground" aria-label={t.status.stopped} />}
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setActiveAgentTask(task.id, task.title, task.prompt ?? task.title);
                  router.push("/school");
                }}
              >
                {t.open}
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-6">
        <Link href="/school" className="text-sm text-muted-foreground hover:text-foreground">{t.back}</Link>
      </div>
    </main>
  );
}
