"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Copy,
  Play,
  Eye,
  ArrowRight,
  Trophy,
  Users,
  Loader2,
  Download,
  CheckCircle2,
  Save,
} from "lucide-react";
import confetti from "canvas-confetti";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { QrCodeSvg } from "@/components/ksp/qr-card";
import { ShareQrActions } from "@/components/share/share-toolbar";
import { quizShareMessage } from "@/lib/share/messengers";
import { MathText } from "@/lib/math/render-math";
import {
  type InteractiveTask,
} from "@/lib/ksp/tasks";
import {
  correctSummary,
  fetchQuizEvents,
  QUIZ_OFFLINE_AFTER_FAILURES,
  generateRoomCode,
  postQuizEvent,
  toPublicTask,
  type HostQuestionMsg,
  type HostResume,
  type HostState,
  type LiveLeaderboardEntry,
  type LivePhase,
  type StudentAnswerMsg,
  type StudentJoinMsg,
} from "@/lib/ksp/live-quiz";

type Tr = (ru: string, kk: string) => string;

/** Подсказки для сохранения в аналитику (из плана); ведущий может их поправить. */
export interface QuizSaveDefaults {
  className: string;
  subject: string;
  topic: string;
}

interface Props {
  saveDefaults?: QuizSaveDefaults;
  tasks: InteractiveTask[];
  planTitle: string;
  planId: string;
  /** Активная комната этого хоста — восстановление после F5. */
  resume?: HostResume | null;
}

export function LiveQuizHost({ tasks, planTitle, planId, resume = null, saveDefaults }: Props) {
  const { locale } = useUiLocale();
  const tr: Tr = (ru, kk) => (locale === "kk" ? kk : ru);
  const trRef = useRef(tr);
  trRef.current = tr;
  const [code] = useState(() => resume?.code ?? generateRoomCode());
  const [phase, setPhase] = useState<LivePhase>(resume?.phase ?? "lobby");
  const [currentIndex, setCurrentIndex] = useState(resume?.currentIndex ?? -1);
  const [students, setStudents] = useState<Map<string, LiveLeaderboardEntry>>(
    () => new Map((resume?.leaderboard ?? []).map((e) => [e.studentId, e])),
  );
  const [answersByQuestion, setAnswersByQuestion] = useState<Map<number, Map<string, true>>>(
    new Map(),
  );
  const [now, setNow] = useState(0);
  const [endsAt, setEndsAt] = useState<number | null>(resume?.endsAt ?? null);
  const lastSeqRef = useRef(0);
  const [offline, setOffline] = useState(false);
  const pollFailuresRef = useRef(0);
  const [joinUrl, setJoinUrl] = useState("");
  // Неотправленные события хоста: показываем баннер с повтором, чтобы ученики не зависли.
  const [failedEvents, setFailedEvents] = useState<Array<{ event: string; payload: unknown }>>([]);

  const send = useCallback((event: string, payload: unknown) => {
    postQuizEvent(code, event, payload).catch(() =>
      setFailedEvents((prev) => [...prev, { event, payload }]),
    );
  }, [code]);

  function retryFailed() {
    const pending = failedEvents;
    setFailedEvents([]);
    // Порядок важен (question → reveal → state), поэтому шлём последовательно.
    void pending.reduce<Promise<unknown>>(
      (chain, ev, i) =>
        chain.then(() =>
          postQuizEvent(code, ev.event, ev.payload).catch((err: unknown) => {
            setFailedEvents((prev) => [...pending.slice(i), ...prev]);
            throw err;
          }),
        ),
      Promise.resolve(),
    ).catch(() => {});
  }

  // tick for countdown
  useEffect(() => {
    if (phase !== "question") return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [phase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setJoinUrl(`${window.location.origin}/quiz/join?code=${code}`);
  }, [code]);

  // Сердцебиение лобби: создаёт комнату с planId сразу после открытия хостом.
  // Без него F5 хоста до первого вопроса не находил комнату по planId и
  // генерировал новый код, а ученики оставались в старой комнате.
  useEffect(() => {
    if (resume) return;
    send("host:state", {
      phase: "lobby",
      currentIndex: -1,
      leaderboard: [],
      planId,
    });
  }, [code, planId, resume, send]);

  // Polling входящих событий студентов (join/answer) каждые 1.5с.
  useEffect(() => {
    let alive = true;
    async function poll() {
      try {
        const events = await fetchQuizEvents(code, lastSeqRef.current);
        if (!alive) return;
        pollFailuresRef.current = 0;
        setOffline(false);
        if (events.length === 0) return;
        for (const ev of events) {
          lastSeqRef.current = Math.max(lastSeqRef.current, ev.seq);
          if (ev.event === "student:join") {
            const m = ev.payload as StudentJoinMsg;
            setStudents((prev) => {
              if (prev.has(m.studentId)) return prev;
              const next = new Map(prev);
              next.set(m.studentId, {
                studentId: m.studentId,
                name: m.name || trRef.current("Ученик", "Оқушы"),
                score: 0,
                answered: 0,
              });
              return next;
            });
          } else if (ev.event === "student:answer") {
            handleAnswerRef.current(ev.payload as StudentAnswerMsg);
          } else if (ev.event === "host:reveal" || ev.event === "host:state" || ev.event === "host:end") {
            // Лидерборд в этих событиях подменён сервером — он авторитетный.
            const lb = (ev.payload as { leaderboard?: LiveLeaderboardEntry[] }).leaderboard;
            if (Array.isArray(lb)) applyLeaderboardRef.current(lb);
          }
        }
      } catch {
        // polling продолжается; после нескольких сбоев подряд — видимое «нет связи»
        pollFailuresRef.current += 1;
        if (alive && pollFailuresRef.current >= QUIZ_OFFLINE_AFTER_FAILURES) setOffline(true);
      }
    }
    const t = setInterval(poll, 1500);
    void poll();
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [code]);

  // Хост сам ведёт state; студентам рассылаем события через /api/quiz.
  // Актуальные обработчики для polling (избегаем stale closure).
  const handleAnswerRef = useRef(handleAnswer);
  handleAnswerRef.current = handleAnswer;
  const applyLeaderboardRef = useRef(applyLeaderboard);
  applyLeaderboardRef.current = applyLeaderboard;

  function handleAnswer(m: StudentAnswerMsg) {
    // Очки считает сервер /api/quiz (время и оценивание — серверные).
    // Здесь — только локальный индикатор «сколько ответили».
    if (phase !== "question" || m.index !== currentIndex || (endsAt !== null && Date.now() > endsAt)) return;
    if (!students.has(m.studentId) || !Number.isFinite(m.ms) || m.ms < 0) return;
    const answered = answersByQuestion.get(m.index);
    if (answered?.has(m.studentId)) return;

    setAnswersByQuestion((prev) => {
      const next = new Map(prev);
      const nextInner = new Map(prev.get(m.index) ?? []);
      nextInner.set(m.studentId, true);
      next.set(m.index, nextInner);
      return next;
    });
  }

  /** Лидерборд с сервера — единственный авторитетный источник очков. */
  function applyLeaderboard(entries: LiveLeaderboardEntry[]) {
    setStudents(() => new Map(entries.map((e) => [e.studentId, e])));
  }

  function startQuiz() {
    if (tasks.length === 0) return;
    goToQuestion(0);
  }

  function goToQuestion(idx: number) {
    const task = tasks[idx];
    if (!task) {
      setPhase("ended");
      setCurrentIndex(idx);
      void confetti({ particleCount: 200, spread: 100, origin: { y: 0.4 } });
      const leaderboard = Array.from(students.values()).sort((a, b) => b.score - a.score);
      send("host:end", { leaderboard });
      return;
    }
    setCurrentIndex(idx);
    setPhase("question");
    const limit = task.timeLimitSec ?? 30;
    const e = Date.now() + limit * 1000;
    setEndsAt(e);

    const msg: HostQuestionMsg = {
      index: idx,
      task: toPublicTask(task),
      endsAt: e,
      // Полная задача с ответами — сервер сохранит её в комнате и не рассылает.
      secret: task,
      planId,
    };
    send("host:question", msg);
  }

  function reveal() {
    const task = tasks[currentIndex];
    if (!task) return;
    setPhase("reveal");
    setEndsAt(null);
    send("host:reveal", {
      index: currentIndex,
      correctSummary: correctSummary(task, locale),
    });
    const leaderboard = Array.from(students.values()).sort((a, b) => b.score - a.score);
    send("host:state", {
      phase: "reveal",
      currentIndex,
      total: tasks.length,
      leaderboard,
    } satisfies HostState);
  }

  function next() {
    goToQuestion(currentIndex + 1);
  }

  const currentTask = currentIndex >= 0 ? tasks[currentIndex] : null;
  const remainingMs = endsAt ? Math.max(0, endsAt - now) : null;
  const answeredCount = answersByQuestion.get(currentIndex)?.size ?? 0;
  const studentsList = useMemo(
    () => Array.from(students.values()).sort((a, b) => b.score - a.score),
    [students],
  );

  // Auto-reveal when timer expires
  useEffect(() => {
    if (phase !== "question" || remainingMs !== 0) return;
    const t = setTimeout(() => reveal(), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remainingMs, phase]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#191142] via-[#241963] to-[#1a224d] text-slate-50">
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-10">
        <div className="flex flex-wrap items-baseline justify-between gap-4 rounded-2xl border border-white/15 bg-white/8 px-6 py-5 backdrop-blur-sm">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-violet-200">{tr("Классный режим · ведущий", "Сынып режимі · жүргізуші")}</p>
            <h1 className="editorial-display mt-2 text-3xl text-white sm:text-4xl">{planTitle}</h1>
          </div>
          <div className="text-right">
            <p className="tabular-nums text-xs font-bold uppercase tracking-[0.12em] text-violet-200">{tr("Код для входа", "Кіру коды")}</p>
            <p className="mt-1 tabular-nums text-4xl font-extrabold tracking-[0.16em] text-white">{code}</p>
          </div>
        </div>

        {offline && (
          <div role="status" className="rounded-lg border border-amber-400 bg-amber-950/60 px-4 py-3 text-sm">
            {tr("Нет связи с квизом, пробуем снова…", "Квизбен байланыс жоқ, қайта қосылып жатырмыз…")}
          </div>
        )}

        {failedEvents.length > 0 && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-400 bg-red-950/60 px-4 py-3 text-sm">
            <span>
              {tr(
                `Часть событий не дошла до учеников (${failedEvents.length}) — проверьте интернет.`,
                `Кейбір оқиғалар оқушыларға жетпеді (${failedEvents.length}) — интернетті тексеріңіз.`,
              )}
            </span>
            <Button size="sm" variant="secondary" onClick={retryFailed}>{tr("Повторить", "Қайталау")}</Button>
          </div>
        )}

        {phase === "lobby" && (
          <Lobby
            joinUrl={joinUrl}
            code={code}
            planTitle={planTitle}
            students={studentsList}
            tasksCount={tasks.length}
            onStart={startQuiz}
            tr={tr}
          />
        )}

        {phase === "question" && currentTask && (
          <QuestionView
            task={currentTask}
            index={currentIndex}
            total={tasks.length}
            remainingMs={remainingMs}
            answered={answeredCount}
            connected={students.size}
            onReveal={reveal}
            tr={tr}
          />
        )}

        {phase === "reveal" && currentTask && (
          <RevealView
            task={currentTask}
            index={currentIndex}
            total={tasks.length}
            leaderboard={studentsList}
            isLast={currentIndex >= tasks.length - 1}
            onNext={next}
            locale={locale}
            tr={tr}
          />
        )}

        {phase === "ended" && <EndView code={code} leaderboard={studentsList} saveDefaults={saveDefaults} tr={tr} />}
      </div>
    </div>
  );
}

// ---------- Sub-views ----------

function Lobby({
  joinUrl,
  code,
  planTitle,
  students,
  tasksCount,
  onStart,
  tr,
}: {
  joinUrl: string;
  code: string;
  planTitle: string;
  students: LiveLeaderboardEntry[];
  tasksCount: number;
  onStart: () => void;
  tr: Tr;
}) {
  const [copied, setCopied] = useState(false);
  const effectiveUrl = joinUrl || `https://ksp-app-pi.vercel.app/quiz/join?code=${code}`;
  const shareText = quizShareMessage({ title: planTitle, url: effectiveUrl, code });
  async function copy() {
    try {
      await navigator.clipboard.writeText(effectiveUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div className="space-y-4 rounded-2xl border border-border bg-surface p-6 text-foreground shadow-lg">
        <h2 className="text-lg font-semibold">{tr("Как присоединиться", "Қалай қосылуға болады")}</h2>
        <ol className="text-sm space-y-2 text-foreground list-decimal list-inside">
          <li>
            {tr("Откройте на телефоне", "Телефонда ашыңыз")}{" "}
            <a href={effectiveUrl} className="editorial-link break-all">
              {effectiveUrl.replace(/^https?:\/\//, "")}
            </a>
          </li>
          <li>
            {tr("Или отсканируйте QR-код / введите код на", "Немесе QR-кодты сканерлеңіз / кодты мына бетте енгізіңіз:")}{" "}
            <span className="tabular-nums">/quiz/join</span>
          </li>
        </ol>
        <div className="flex flex-col items-center gap-4 border-y border-border bg-muted py-5 sm:flex-row sm:justify-around">
          <div className="w-[172px] shrink-0">
            <QrCodeSvg key={effectiveUrl} text={effectiveUrl} label={`QR: ${planTitle}`} />
          </div>
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">{tr("Код комнаты", "Бөлме коды")}</p>
            <p className="mt-1 tabular-nums text-5xl font-bold tracking-widest text-primary">{code}</p>
          </div>
        </div>
        <div className="space-y-2.5">
          <Button variant="outline" onClick={copy} className="w-full">
            <Copy className="w-4 h-4" />
            {copied ? tr("Скопировано!", "Көшірілді!") : tr("Скопировать ссылку", "Сілтемені көшіру")}
          </Button>
          <ShareQrActions
            url={effectiveUrl}
            title={planTitle}
            code={code}
            shareText={shareText}
            compact
          />
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-border bg-surface p-6 text-foreground shadow-lg">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Users className="w-5 h-5" /> {tr("Участники", "Қатысушылар")}: {students.length}
          </h2>
          <p className="text-xs text-muted-foreground">{tr(`Заданий: ${tasksCount}`, `Тапсырма: ${tasksCount}`)}</p>
        </div>
        {students.length === 0 ? (
          <div className="text-sm text-muted-foreground py-8 text-center flex flex-col items-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin" />
            {tr("Ждём учеников…", "Оқушыларды күтудеміз…")}
          </div>
        ) : (
          <ul className="space-y-1 max-h-64 overflow-y-auto">
            {students.map((s) => (
              <li
                key={s.studentId}
                className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-sm"
              >
                <span className="size-2 rounded-full bg-success"></span>
                {s.name}
              </li>
            ))}
          </ul>
        )}
        <Button onClick={onStart} disabled={tasksCount === 0} className="w-full">
          <Play className="w-4 h-4" />
          {tr(`Начать квиз (участников: ${students.length})`, `Квизді бастау (қатысушы: ${students.length})`)}
        </Button>
        {tasksCount === 0 && (
          <p className="text-xs text-warning">
            {tr(
              "В этом плане нет интерактивных заданий. Добавьте их в редакторе.",
              "Бұл жоспарда интерактивті тапсырмалар жоқ. Оларды редакторда қосыңыз.",
            )}
          </p>
        )}
      </div>
    </div>
  );
}

function QuestionView({
  task,
  index,
  total,
  remainingMs,
  answered,
  connected,
  onReveal,
  tr,
}: {
  task: InteractiveTask;
  index: number;
  total: number;
  remainingMs: number | null;
  answered: number;
  connected: number;
  onReveal: () => void;
  tr: Tr;
}) {
  const seconds = remainingMs !== null ? Math.ceil(remainingMs / 1000) : null;
  return (
    <div className="space-y-5 rounded-2xl border border-border bg-surface p-6 text-foreground shadow-xl">
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>{tr(`Вопрос ${index + 1} из ${total}`, `Сұрақ ${index + 1} / ${total}`)}</span>
        {seconds !== null && (
          <span
            className={
              "tabular-nums text-3xl font-bold " +
              (seconds <= 5 ? "text-primary animate-pulse" : "text-success")
            }
          >
            {seconds}
          </span>
        )}
      </div>
      <h2 className="text-2xl font-semibold leading-tight sm:text-3xl"><MathText text={task.question} /></h2>

      {task.type === "MCQ" && (
        <div className="grid grid-cols-1 gap-3 pt-3 sm:grid-cols-2">
          {task.options.map((opt, i) => (
            <div
              key={i}
              className="rounded-xl border border-border bg-muted/60 p-4 text-lg leading-snug text-foreground"
            >
              <span className="mr-2 font-bold text-primary">
                {String.fromCharCode(0x0410 + i)}.
              </span>
              <MathText text={opt} />
            </div>
          ))}
        </div>
      )}
      {task.type === "TRUE_FALSE" && (
        <div className="grid grid-cols-2 gap-3 pt-3 text-center text-2xl font-bold">
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-6 text-emerald-700 dark:text-emerald-300">
            {tr("Верно", "Дұрыс")}
          </div>
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-6 text-rose-700 dark:text-rose-300">
            {tr("Неверно", "Қате")}
          </div>
        </div>
      )}
      {task.type === "FILL_BLANK" && (
        <p className="text-xl text-muted-foreground italic"><MathText text={task.template} /></p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-sm text-muted-foreground">
          {tr("Ответили", "Жауап бергендер")}: <span className="font-bold text-foreground">{answered}</span> / {connected}
        </p>
        <Button variant="outline" onClick={onReveal}>
          <Eye className="w-4 h-4" />
          {tr("Показать ответ", "Жауапты көрсету")}
        </Button>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-border">
        <div
          className="h-full bg-primary transition-all"
          style={{ width: `${connected > 0 ? (answered / connected) * 100 : 0}%` }}
        />
      </div>
    </div>
  );
}

function RevealView({
  task,
  index,
  total,
  leaderboard,
  isLast,
  onNext,
  locale,
  tr,
}: {
  task: InteractiveTask;
  index: number;
  total: number;
  leaderboard: LiveLeaderboardEntry[];
  isLast: boolean;
  onNext: () => void;
  locale: "ru" | "kk";
  tr: Tr;
}) {
  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl border border-border bg-surface p-6 text-foreground shadow-xl">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">
          {tr(`Вопрос ${index + 1} из ${total}`, `Сұрақ ${index + 1} / ${total}`)}
        </p>
        <h2 className="text-2xl font-semibold"><MathText text={task.question} /></h2>
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-4 text-lg font-medium text-emerald-800 dark:text-emerald-200">
          <MathText text={correctSummary(task, locale)} />
        </div>
        <Button onClick={onNext} className="w-full">
          {isLast
            ? tr("Завершить и показать итоги", "Аяқтау және қорытындыны көрсету")
            : tr("Следующий вопрос", "Келесі сұрақ")}{" "}
          <ArrowRight className="w-4 h-4" />
        </Button>
      </div>

      <Leaderboard entries={leaderboard.slice(0, 5)} tr={tr} />
    </div>
  );
}

function EndView({
  code,
  leaderboard,
  saveDefaults,
  tr,
}: {
  code: string;
  leaderboard: LiveLeaderboardEntry[];
  saveDefaults?: QuizSaveDefaults;
  tr: Tr;
}) {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-gradient-to-r from-[#5a2cd0] to-[#7c53f5] p-8 text-center text-white shadow-xl">
        <Trophy className="mx-auto mb-2 h-12 w-12 text-amber-300" />
        <h2 className="mb-1 text-3xl font-bold text-white">{tr("Квиз завершён!", "Квиз аяқталды!")}</h2>
        <p className="text-violet-100">{tr("Поздравляем участников", "Қатысушыларды құттықтаймыз")}</p>
      </div>
      <Leaderboard entries={leaderboard} tr={tr} />
      <div className="flex justify-end">
        <Button asChild variant="outline">
          <a href={`/api/quiz/${code}/results`} download>
            <Download className="w-4 h-4" />
            {tr("Скачать результаты (CSV)", "Нәтижелерді жүктеу (CSV)")}
          </a>
        </Button>
      </div>
      {leaderboard.length > 0 && <SaveResultsCard code={code} defaults={saveDefaults} tr={tr} />}
    </div>
  );
}

/** «Сохранить результаты в аналитику»: ответы учеников → записи «тест» в Умной аналитике. */
function SaveResultsCard({ code, defaults, tr }: { code: string; defaults?: QuizSaveDefaults; tr: Tr }) {
  const [className, setClassName] = useState(defaults?.className ?? "");
  const [subject, setSubject] = useState(defaults?.subject ?? "");
  const [topic, setTopic] = useState(defaults?.topic ?? "");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const ready = Boolean(className.trim() && subject.trim() && topic.trim() && consent);

  async function save() {
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch(`/api/quiz/${code}/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ className, subject, topic, consent }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; total?: number; students?: number };
      if (!res.ok) {
        setResult({ ok: false, text: data.error ?? tr("Не удалось сохранить результаты", "Нәтижелерді сақтау мүмкін болмады") });
        return;
      }
      setResult({
        ok: true,
        text: tr(
          `Сохранено ответов: ${data.total ?? 0}, учеников: ${data.students ?? 0}.`,
          `Сақталған жауаптар: ${data.total ?? 0}, оқушылар: ${data.students ?? 0}.`,
        ),
      });
    } catch {
      setResult({ ok: false, text: tr("Сеть недоступна", "Желі қолжетімсіз") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-surface p-6 text-foreground shadow-lg" aria-labelledby="quiz-save-title">
      <div>
        <h2 id="quiz-save-title" className="text-lg font-semibold">
          {tr("Сохранить результаты в аналитику", "Нәтижелерді аналитикаға сақтау")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {tr(
            "Каждый ответ станет оценкой «тест»: верно — 100%, неверно — 0%. Ученики сопоставляются по имени, которое они ввели.",
            "Әр жауап «тест» бағасы болады: дұрыс — 100%, қате — 0%. Оқушылар өздері енгізген аты бойынша сәйкестендіріледі.",
          )}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="quiz-save-class">{tr("Класс", "Сынып")}</Label>
          <Input id="quiz-save-class" value={className} onChange={(e) => setClassName(e.target.value)} placeholder="7А" maxLength={40} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="quiz-save-subject">{tr("Предмет", "Пән")}</Label>
          <Input id="quiz-save-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="quiz-save-topic">{tr("Тема", "Тақырып")}</Label>
          <Input id="quiz-save-topic" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={240} />
        </div>
      </div>
      <label className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-primary"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        <span>
          {tr(
            "Я имею право загружать эти данные учеников и использую их только для обучения",
            "Мен осы оқушылардың деректерін жүктеуге құқылымын және оларды тек оқыту үшін пайдаланамын",
          )}
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={save} disabled={!ready || busy}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {tr("Сохранить в аналитику", "Аналитикаға сақтау")}
        </Button>
        {result && (
          <p role={result.ok ? "status" : "alert"} className={"flex items-center gap-1.5 text-sm " + (result.ok ? "text-success" : "text-destructive")}>
            {result.ok && <CheckCircle2 className="size-4" />}
            {result.text}
            {result.ok && (
              <a href="/analytics" className="editorial-link ml-1">
                {tr("Открыть аналитику", "Аналитиканы ашу")}
              </a>
            )}
          </p>
        )}
      </div>
    </section>
  );
}

function Leaderboard({ entries, tr }: { entries: LiveLeaderboardEntry[]; tr: Tr }) {
  if (entries.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-6 text-center text-sm text-muted-foreground">
        {tr("Пока нет ответов", "Әзірге жауап жоқ")}
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface text-foreground shadow-lg">
      <div className="px-4 py-2 text-sm font-semibold border-b border-border bg-muted">
        {tr("Лидерборд", "Көшбасшылар")}
      </div>
      <ul>
        {entries.map((s, i) => (
          <li
            key={s.studentId}
            className={
              "px-4 py-2 flex items-center gap-3 " +
              (i === 0
                ? "bg-warning-soft"
                : i === 1
                  ? "bg-muted"
                  : i === 2
                    ? "bg-warning-soft"
                    : "")
            }
          >
            <span className="w-6 text-right font-bold text-muted-foreground">{i + 1}.</span>
            <span className="flex-1 truncate">{s.name}</span>
            <span className="text-xs text-muted-foreground">{tr(`отв.: ${s.answered}`, `жауап: ${s.answered}`)}</span>
            <span className="tabular-nums font-bold text-lg w-16 text-right">{s.score}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
