import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/mongo", () => ({ COL: {}, getDb: vi.fn(), toObjectId: vi.fn() }));
vi.mock("./ingest", () => ({ schoolIdFor: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ enqueueNotifications: vi.fn() }));

import {
  journalEntryToRecord,
  lessonTopicIndex,
  NO_TOPIC,
  resolveTopic,
  schoolAttendanceToRecord,
  schoolGradeToRecord,
} from "./from-journal";

const STUDENT = { full_name: "Иванов  Иван", class_name: "7А" };
const TOPICS = lessonTopicIndex([
  {
    class_name: "7А",
    subject: "Математика",
    lessons: [
      { number: 1, topic: "Проценты", planned_date: "2026-10-05", status: "completed" },
      { number: 2, topic: "Дроби", planned_date: "2026-10-07", actual_date: "2026-10-08", status: "rescheduled" },
      { number: 3, topic: "Пропущенный", planned_date: "2026-10-09", status: "skipped" },
    ],
  },
]);

const entry = (patch: Record<string, unknown> = {}) => ({
  _id: "t1:s1:математика:2026-10-05",
  subject: "Математика",
  date: "2026-10-05",
  score: 7,
  attendance: null,
  ...patch,
});

describe("journal → performance records", () => {
  it("takes the lesson topic from the KTP by date, then the note, then a placeholder", () => {
    expect(resolveTopic(TOPICS, "7а", "математика", "2026-10-05")).toBe("Проценты");
    expect(resolveTopic(TOPICS, "7А", "Математика", "2026-10-08")).toBe("Дроби");
    expect(resolveTopic(TOPICS, "7А", "Математика", "2026-10-09", "из примечания")).toBe("из примечания");
    expect(resolveTopic(TOPICS, "7А", "Математика", "2026-10-10", "  ")).toBe(NO_TOPIC);
  });

  it("maps a 1–10 score to percent; homework when linked to an assignment", () => {
    const r = journalEntryToRecord("t1", "sch", entry(), STUDENT, TOPICS)!;
    expect(r).toMatchObject({ ownerId: "t1", schoolId: "sch", className: "7А", studentName: "Иванов Иван", topic: "Проценты", kind: "current", scorePct: 70, rawScore: 7, maxScore: 10, source: "manual", sourceRef: "journal:t1:s1:математика:2026-10-05" });
    expect(journalEntryToRecord("t1", null, entry({ assignment_id: "a1" }), STUDENT, TOPICS)!.kind).toBe("homework");
  });

  it("maps attendance marks and drops empty cells", () => {
    expect(journalEntryToRecord("t1", null, entry({ score: null, attendance: "unexcused" }), STUDENT, TOPICS)).toMatchObject({ kind: "attendance", attendance: "absent", scorePct: null });
    expect(journalEntryToRecord("t1", null, entry({ score: null, attendance: "excused" }), STUDENT, TOPICS)!.attendance).toBe("excused");
    expect(journalEntryToRecord("t1", null, entry({ score: null, attendance: "sick" }), STUDENT, TOPICS)!.attendance).toBe("sick");
    expect(journalEntryToRecord("t1", null, entry({ score: null }), STUDENT, TOPICS)).toBeNull();
  });
});

describe("school grades → performance records", () => {
  const grade = {
    school_id: "sch",
    student_id: "st1",
    student_name: "Старое Имя",
    class_name: "7А",
    subject: "Математика",
    type: "sor" as const,
    score: 14,
    max_score: 20,
    date: "2026-10-05",
  };

  it("uses the school student name, the grade topic or KTP, and links by student id", () => {
    const r = schoolGradeToRecord("t1", { ...grade, topic: "Уравнения" }, "Петров Пётр", TOPICS)!;
    expect(r).toMatchObject({ studentName: "Петров Пётр", topic: "Уравнения", kind: "sor", scorePct: 70, schoolId: "sch", source: "manual" });
    expect(r.sourceRef).toContain("student:st1");
    expect(schoolGradeToRecord("t1", grade, null, TOPICS)).toMatchObject({ studentName: "Старое Имя", topic: "Проценты" });
    expect(schoolGradeToRecord("t1", { ...grade, max_score: 0 }, null, TOPICS)).toBeNull();
  });

  it("keeps only absences and late marks from school attendance", () => {
    const a = { school_id: "sch", student_id: "st1", student_name: "Петров Пётр", class_name: "7А", subject: "Математика", date: "2026-10-05" };
    expect(schoolAttendanceToRecord("t1", { ...a, status: "absent_unexcused" }, null, TOPICS)).toMatchObject({ attendance: "absent", kind: "attendance" });
    expect(schoolAttendanceToRecord("t1", { ...a, status: "late" }, null, TOPICS)!.attendance).toBe("late");
    expect(schoolAttendanceToRecord("t1", { ...a, status: "present" }, null, TOPICS)).toBeNull();
  });
});
