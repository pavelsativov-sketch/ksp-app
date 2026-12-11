import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/api-auth";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { reserveQuotaOrResponse } from "@/lib/billing/quota";
import { generateTasks } from "@/lib/ai/tasks";
import { analyzeOutputSafety, guardAiRequest, guardErrorResponse, sanitizeUntrustedDataText } from "@/lib/ai/guard";
import { createDirectAssignment } from "@/lib/assignments";
import { practiceTitle, tagPracticeAssignment } from "@/lib/performance/from-assignments";
import { interactiveTaskSchema } from "@/lib/validation/ksp";
import type { InteractiveTask } from "@/lib/ksp/tasks";
import { isEmergencyDisabled, logSecurityEvent } from "@/lib/security/emergency";

export const runtime = "nodejs";
// Каскад провайдеров для заданий в тесте шёл 37 с; 60 с впритык.
export const maxDuration = 120;

const previewSchema = z.object({
  mode: z.literal("preview").optional().default("preview"),
  className: z.string().trim().min(1).max(40),
  subject: z.string().trim().min(1).max(120),
  topic: z.string().trim().min(1).max(240),
  locale: z.enum(["ru", "kk"]).default("ru"),
});

const publishSchema = z.object({
  mode: z.literal("publish"),
  confirmed: z.literal(true),
  className: z.string().trim().min(1).max(40),
  subject: z.string().trim().min(1).max(120),
  topic: z.string().trim().min(1).max(240),
  title: z.string().trim().min(1).max(200).optional(),
  locale: z.enum(["ru", "kk"]).default("ru"),
  tasks: z.array(interactiveTaskSchema).min(1).max(20),
});

const bodySchema = z.union([publishSchema, previewSchema]);

const PRACTICE_TASKS = 5;
const DEFAULT_GRADE = 6;

function taskTextForSafetyCheck(task: InteractiveTask): string {
  const parts: string[] = [task.question];
  if (task.hint) parts.push(task.hint);
  if (task.criterionTexts) parts.push(...task.criterionTexts);
  if (task.type === "MCQ") parts.push(...task.options);
  if (task.type === "SHORT_ANSWER") parts.push(...task.acceptedAnswers);
  if (task.type === "FILL_BLANK") parts.push(task.template, ...task.answers);
  if (task.type === "MATCHING") parts.push(...task.left, ...task.right);
  if (task.type === "ORDERING") parts.push(...task.items);
  return parts.join(" ");
}

/**
 * «Назначить доп. задания» — строго двухшаговый поток (Шаг 3.4 / P0.4):
 * 1) mode: "preview" — ИИ генерирует 5 заданий и возвращает их учителю на проверку (ничего не выдаётся).
 * 2) mode: "publish" + confirmed: true — после проверки/правки учителем создаётся онлайн-выдача с кодом.
 */
export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  const rl = await checkRateLimitAsync(`performance:assign:${auth.user.id}`, 15, 60_000);
  if (!rl.ok) return NextResponse.json({ error: "Слишком много запросов. Подождите минуту." }, { status: 429 });

  const rawBody = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Для выдачи заданий требуется предпросмотр и явное подтверждение учителя." },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const { className, subject, topic, locale } = data;
  const gradeMatch = Number(className.match(/^\d{1,2}/)?.[0]);
  const grade = gradeMatch >= 1 && gradeMatch <= 11 ? gradeMatch : null;

  // Защита от prompt injection на обоих этапах (preview и publish).
  const guardText =
    data.mode === "publish"
      ? `${className} ${subject} ${topic} ${data.tasks.map(taskTextForSafetyCheck).join(" ")}`
      : `${className} ${subject} ${topic}`;
  const guard = await guardAiRequest({
    userId: auth.user.id,
    text: guardText,
    endpoint: "/api/performance/assign-practice",
    lang: locale,
  });
  if (!guard.allowed) return guardErrorResponse(guard);

  // ── Шаг 2: подтверждённая публикация учителем ──────────────────────────
  if (data.mode === "publish") {
    const unsafe = data.tasks.find((t) => !analyzeOutputSafety(taskTextForSafetyCheck(t), locale).safe);
    if (unsafe) {
      void logSecurityEvent({
        eventType: "ai_output_blocked",
        severity: "warn",
        actorId: auth.user.id,
        endpoint: "/api/performance/assign-practice",
        meta: { stage: "publish" },
      });
      return NextResponse.json(
        { error: locale === "kk" ? "Тапсырмалардың бірі қауіпсіздік тексерісінен өтпеді." : "Одно из заданий не прошло проверку безопасности." },
        { status: 400 },
      );
    }

    const title = data.title?.trim() || practiceTitle(topic, className, locale);
    const reviewedTasks = data.tasks.map((t) => ({ ...t, aiReviewed: true }));
    try {
      const created = await createDirectAssignment(auth.user.id, {
        title,
        subject,
        grade,
        tasks: reviewedTasks,
      });
      // Класс и тема — в явных полях выдачи: результат попадёт в аналитику, даже если учитель переименовал выдачу.
      await tagPracticeAssignment(auth.user.id, created.id, { className, topic });
      void logSecurityEvent({
        eventType: "practice_assigned",
        severity: "info",
        actorId: auth.user.id,
        targetUserId: auth.user.id,
        endpoint: "/api/performance/assign-practice",
        meta: { taskCount: data.tasks.length, confirmedByTeacher: true },
      });
      return NextResponse.json({
        mode: "publish",
        ...created,
        taskCount: data.tasks.length,
        studentUrl: `/a/${created.code}`,
        resultsUrl: `/assignments/${created.id}`,
      });
    } catch (error) {
      console.error("[performance] publish practice failed:", error instanceof Error ? error.message : error);
      return NextResponse.json(
        { error: locale === "kk" ? "Тапсырманы жариялау мүмкін болмады." : "Не удалось опубликовать задания." },
        { status: 500 },
      );
    }
  }

  // ── Шаг 1: предпросмотр сгенерированных заданий (без создания выдачи) ──
  if (await isEmergencyDisabled("aiAnalytics")) {
    return NextResponse.json(
      { error: locale === "kk" ? "ЖИ тапсырмаларын құру уақытша өшірілген." : "ИИ-генерация заданий временно отключена администратором." },
      { status: 503 },
    );
  }

  const safeTopic = sanitizeUntrustedDataText(topic, 240);
  if (!safeTopic.text || safeTopic.text.includes("скрыт фильтром безопасности")) {
    return NextResponse.json({ error: "Некорректная тема для генерации заданий." }, { status: 400 });
  }

  const quota = await reserveQuotaOrResponse(auth.user, "assist");
  if (!quota.ok) return quota.response;
  try {
    const tasks = await generateTasks({
      topic: safeTopic.text,
      subject,
      grade: grade ?? DEFAULT_GRADE,
      stage: "middle",
      language: locale === "kk" ? "kz" : "ru",
      count: PRACTICE_TASKS,
    });
    const title = practiceTitle(safeTopic.text, className, locale);
    const valid = tasks
      .filter((t) => interactiveTaskSchema.safeParse(t).success)
      .filter((t) => analyzeOutputSafety(taskTextForSafetyCheck(t), locale).safe)
      .slice(0, 20);
    if (!valid.length) throw new Error("AI returned no valid safe tasks");
    await quota.reservation.finalize(true).catch(() => {});
    return NextResponse.json({
      mode: "preview",
      title,
      subject,
      grade,
      tasks: valid,
    });
  } catch (error) {
    await quota.reservation.finalize(false).catch(() => {});
    console.error("[performance] assign practice preview failed:", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: locale === "kk" ? "Тапсырмалар жасалмады. Қайталап көріңіз." : "Не удалось создать задания. Попробуйте ещё раз." },
      { status: 502 },
    );
  }
}
