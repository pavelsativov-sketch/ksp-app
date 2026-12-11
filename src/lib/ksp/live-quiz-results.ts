/**
 * Результаты live-квиза → записи «Умной аналитики» (PerformanceRecord).
 * Одна запись = один ученик × один вопрос: 100% — верно, 0% — неверно.
 * Чистая функция: сервер читает комнату и передаёт сюда её students/answers.
 */
import { normalizeRecord } from "@/lib/performance/repo";
import type { PerformanceRecord } from "@/lib/performance/types";

/** Отметка ответа в комнате: 1/0 — верно/неверно; `true` — комната старой версии, верность неизвестна. */
export type QuizAnswerMark = 0 | 1 | true;

export interface QuizResultsInput {
  code: string;
  students: Record<string, { name?: string }>;
  answers: Record<string, Record<string, QuizAnswerMark>>;
}

export interface QuizResultsOptions {
  ownerId: string;
  schoolId: string | null;
  className: string;
  subject: string;
  topic: string;
  /** YYYY-MM-DD */
  date: string;
}

export function quizAnswersToRecords(room: QuizResultsInput, opts: QuizResultsOptions): PerformanceRecord[] {
  const records: PerformanceRecord[] = [];
  for (const [index, byStudent] of Object.entries(room.answers)) {
    const questionNo = Number(index) + 1;
    if (!Number.isInteger(questionNo) || questionNo < 1) continue;
    for (const [studentId, mark] of Object.entries(byStudent ?? {})) {
      if (mark !== 0 && mark !== 1) continue;
      const name = room.students[studentId]?.name?.trim();
      if (!name) continue;
      const record = normalizeRecord({
        ownerId: opts.ownerId,
        schoolId: opts.schoolId,
        className: opts.className,
        subject: opts.subject,
        studentName: name,
        topic: opts.topic,
        kind: "test",
        scorePct: mark * 100,
        rawScore: mark,
        maxScore: 1,
        date: opts.date,
        source: "quiz",
        // Номер вопроса в ссылке: иначе ответы на разные вопросы одной темы слились бы в одну запись.
        sourceRef: `quiz:${room.code}:q${questionNo}`,
      });
      if (record) records.push(record);
    }
  }
  return records;
}
