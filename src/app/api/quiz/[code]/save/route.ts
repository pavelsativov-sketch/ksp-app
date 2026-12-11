import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/api-auth";
import { log } from "@/lib/logger";
import { COL, getDb } from "@/lib/mongo";
import { quizAnswersToRecords, type QuizResultsInput } from "@/lib/ksp/live-quiz-results";
import { ingestRecords, schoolIdFor } from "@/lib/performance/ingest";
import { logImport, newImportId } from "@/lib/performance/imports";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { isEmergencyDisabled, logSecurityEvent } from "@/lib/security/emergency";

export const runtime = "nodejs";

const bodySchema = z.object({
  className: z.string().trim().min(1).max(40),
  subject: z.string().trim().min(1).max(120),
  topic: z.string().trim().min(1).max(240),
  /** Та же галочка, что и при загрузке оценок из файла (CONSENT_TEXT). */
  consent: z.literal(true),
});

interface RoomDoc {
  code: string;
  ownerId?: string | null;
  students?: QuizResultsInput["students"];
  answers?: QuizResultsInput["answers"];
}

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/**
 * POST /api/quiz/[code]/save — «Сохранить результаты в аналитику».
 * Только ведущий комнаты: каждый ответ ученика на вопрос → запись «тест» (100% / 0%).
 */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^\d{6}$/.test(code)) return fail("Invalid code");
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  if (await isEmergencyDisabled("performanceImport")) {
    return fail("Импорт оценок временно отключён администратором.", 503);
  }
  const rl = await checkRateLimitAsync(`quiz:save:${auth.user.id}`, 20, 3600_000);
  if (!rl.ok) return fail("Слишком много сохранений, попробуйте позже", 429);

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return fail("Укажите класс, предмет, тему и подтвердите право загружать данные учеников");
  }

  try {
    const db = await getDb();
    const room = await db
      .collection<RoomDoc>(COL.quizRooms)
      .findOne({ code }, { projection: { code: 1, ownerId: 1, students: 1, answers: 1 } });
    if (!room) return fail("Комната не найдена", 404);
    if (room.ownerId !== auth.user.id) return fail("Доступ только для ведущего квиза", 403);

    const schoolId = await schoolIdFor(auth.user.id);
    const records = quizAnswersToRecords(
      { code, students: room.students ?? {}, answers: room.answers ?? {} },
      { ownerId: auth.user.id, schoolId, ...parsed.data, date: new Date().toISOString().slice(0, 10) },
    );
    if (!records.length) return fail("Нет ответов для сохранения", 422);

    const importId = newImportId();
    const saved = await ingestRecords(auth.user.id, records, importId);
    const students = new Set(records.map((r) => r.studentKey)).size;
    await logImport(auth.user.id, {
      id: importId,
      source: "quiz",
      fileName: `Live-квиз ${code}`,
      rows: records.length,
      records: records.length,
      errors: 0,
      consent: true,
    });
    void logSecurityEvent({
      eventType: "performance_import",
      severity: "info",
      actorId: auth.user.id,
      targetUserId: auth.user.id,
      endpoint: "/api/quiz/[code]/save",
      meta: { source: "quiz", recordCount: records.length, studentsCount: students },
    });
    return NextResponse.json({ total: records.length, students, ...saved, importId });
  } catch (error) {
    log.error("[quiz/save] POST", { error: error instanceof Error ? error.message : String(error) });
    return fail("Не удалось сохранить результаты. Попробуйте позже.", 500);
  }
}
