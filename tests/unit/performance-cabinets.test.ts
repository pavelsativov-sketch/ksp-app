import { describe, expect, it, vi, beforeEach } from "vitest";
import JSZip from "jszip";
import type { PerformanceRecord } from "@/lib/performance/types";

const store: Record<string, unknown>[] = [];
vi.mock("@/lib/mongo", () => ({
  COL: { performanceStudentLinks: "performance_student_links" },
  getDb: async () => ({
    collection: () => ({
      findOne: async (q: Record<string, unknown>) =>
        store.find((d) => Object.entries(q).every(([k, v]) => d[k] === v)) ?? null,
      updateOne: async (q: Record<string, unknown>, u: { $set: Record<string, unknown> }, opts?: { upsert?: boolean }) => {
        const doc = store.find((d) => Object.entries(q).every(([k, v]) => d[k] === v));
        if (doc) Object.assign(doc, u.$set);
        else if (opts?.upsert) store.push({ ...q, ...u.$set });
        return { modifiedCount: doc ? 1 : 0 };
      },
    }),
  }),
}));

const { createOrRotateLinkWithMeta, resolveLinkWithMeta, revokeLink, hashStudentToken, isWellFormedStudentToken } = await import("@/lib/performance/student-links");
const { buildStudentView, adviceFor } = await import("@/lib/performance/student-view");
const { schoolPerformanceSummary } = await import("@/lib/performance/school-summary");
const { buildExportSheets, sheetsToCsvRows } = await import("@/lib/performance/export-report");
const { buildXlsx, columnName, safeSheetName } = await import("@/lib/performance/xlsx");

function rec(p: Partial<PerformanceRecord> & { studentName: string; topic: string; scorePct: number; date: string }): PerformanceRecord {
  return {
    ownerId: "t1",
    schoolId: "s1",
    className: "7А",
    subject: "Алгебра",
    studentKey: p.studentName.toLowerCase(),
    kind: "current",
    source: "demo",
    ...p,
  };
}

const createOrRotateLink = async (o: string, c: string, k: string) => (await createOrRotateLinkWithMeta(o, c, k)).token;
const resolveLink = async (token: string) => {
  const m = await resolveLinkWithMeta(token);
  return m && { ownerId: m.ownerId, className: m.className, studentKey: m.studentKey };
};

const records: PerformanceRecord[] = [
  rec({ studentName: "Айгерим", topic: "Дроби", scorePct: 42, date: "2026-09-07" }),
  rec({ studentName: "Айгерим", topic: "Уравнения", scorePct: 65, date: "2026-09-14" }),
  rec({ studentName: "Данияр", topic: "Дроби", scorePct: 90, date: "2026-09-07" }),
  rec({ studentName: "Данияр", topic: "Уравнения", scorePct: 30, date: "2026-09-14" }),
  rec({ studentName: "Данияр", topic: "Слова", scorePct: 80, date: "2026-09-14", subject: "Русский язык" }),
];

describe("student links", () => {
  beforeEach(() => void store.splice(0));

  it("stores only the sha256 hash and resolves the raw token", async () => {
    const token = await createOrRotateLink("t1", "7А", "айгерим");
    expect(isWellFormedStudentToken(token)).toBe(true);
    expect(JSON.stringify(store)).not.toContain(token);
    expect(store[0]!.token_hash).toBe(hashStudentToken(token));
    expect(await resolveLink(token)).toEqual({ ownerId: "t1", className: "7А", studentKey: "айгерим" });
  });

  it("rotation invalidates the previous token, revoke invalidates the current one", async () => {
    const first = await createOrRotateLink("t1", "7А", "айгерим");
    const second = await createOrRotateLink("t1", "7А", "айгерим");
    expect(store).toHaveLength(1);
    expect(await resolveLink(first)).toBeNull();
    expect(await resolveLink(second)).not.toBeNull();
    expect(await revokeLink("t1", "7А", "айгерим")).toBe(true);
    expect(await resolveLink(second)).toBeNull();
  });

  it("rejects malformed tokens without a lookup", async () => {
    expect(await resolveLink("short")).toBeNull();
    expect(await resolveLink("../../etc")).toBeNull();
  });
});

describe("student view", () => {
  it("shows only the student's own data, never classmates' names", () => {
    const view = buildStudentView(records, "7А", "айгерим")!;
    expect(view.studentName).toBe("Айгерим");
    expect(view.subjects.map((s) => s.subject)).toEqual(["Алгебра"]);
    expect(view.subjects[0]!.weak.map((w) => w.topic)).toEqual(["Дроби", "Уравнения"]);
    expect(view.subjects[0]!.classAvg).not.toBeNull();
    expect(JSON.stringify(view)).not.toContain("Данияр");
  });

  it("returns null for an unknown student and gives localized advice", () => {
    expect(buildStudentView(records, "7А", "нет такого")).toBeNull();
    expect(adviceFor("Дроби", "gap", "ru")).toContain("Дроби");
    expect(adviceFor("Дроби", "attention", "kk")).toContain("Дроби");
  });
});

describe("school summary", () => {
  it("aggregates class × subject without student names and counts teachers", () => {
    const other = rec({ ownerId: "t2", className: "8Б", studentName: "Айгерим", topic: "Дроби", scorePct: 100, date: "2026-09-07" });
    const s = schoolPerformanceSummary([...records, other]);
    expect(s.teachers).toBe(2);
    expect(s.classes).toEqual(["7А", "8Б"]);
    const algebra7 = s.cells.find((c) => c.className === "7А" && c.subject === "Алгебра")!;
    expect(algebra7.students).toBe(2);
    // Меньше 5 учеников — проценты скрыты («мало данных»), трудные темы не показываются.
    expect(algebra7).toMatchObject({ lowData: true, avgPct: null, qualityShare: null, gapShare: null });
    expect(s.hardTopics).toEqual([]);
    const json = JSON.stringify(s);
    expect(json).not.toContain("Айгерим");
    expect(json).not.toContain("Данияр");
  });
});

describe("school summary privacy threshold", () => {
  it("shows percentages from 5 students; same names in different classes stay distinct", () => {
    const names = ["А1", "А2", "А3", "А4"];
    const many = [
      ...names.map((n) => rec({ studentName: n, topic: "Дроби", scorePct: 40, date: "2026-09-07" })),
      rec({ className: "8Б", studentName: "А1", topic: "Дроби", scorePct: 40, date: "2026-09-07" }),
    ];
    const s = schoolPerformanceSummary(many);
    expect(s.cells.find((c) => c.className === "7А")!.lowData).toBe(true);
    // Одноимённые ученики разных классов не сливаются в одного: 4 + 1 = 5.
    expect(s.hardTopics.find((h) => h.topic === "Дроби")!.students).toBe(5);
    const s5 = schoolPerformanceSummary([...many, rec({ studentName: "А5", topic: "Дроби", scorePct: 40, date: "2026-09-07" })]);
    expect(s5.cells.find((c) => c.className === "7А")).toMatchObject({ lowData: false, avgPct: 40 });
  });
});

describe("export", () => {
  it("builds class sheets and a real xlsx archive", async () => {
    const sheets = buildExportSheets(records.filter((r) => r.subject === "Алгебра"), { className: "7А", subject: "Алгебра" }, "ru")!;
    expect(sheets.map((s) => s.name)).toEqual(["Сводка", "Темы", "Ученики"]);
    expect(sheets[2]!.rows[0]).toEqual(["Ученик", "Итог %", "Дроби", "Уравнения"]);
    const zip = await JSZip.loadAsync(await buildXlsx(sheets));
    expect(Object.keys(zip.files)).toEqual(expect.arrayContaining(["[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet3.xml"]));
    const sheet3 = await zip.file("xl/worksheets/sheet3.xml")!.async("string");
    expect(sheet3).toContain("Айгерим");
    expect(sheetsToCsvRows(sheets)[0]).toEqual(["Сводка"]);
  });

  it("builds student sheets with evidence and null for unknown student", () => {
    const sheets = buildExportSheets(records, { className: "7А", studentKey: "айгерим" }, "kk")!;
    expect(sheets.map((s) => s.name)).toEqual(["Жиынтық", "Тақырыптар", "Бағалар"]);
    expect(sheets[2]!.rows).toHaveLength(3);
    expect(buildExportSheets(records, { className: "7А", studentKey: "нет" }, "ru")).toBeNull();
  });

  it("escapes XML and names columns/sheets safely", async () => {
    expect(columnName(0)).toBe("A");
    expect(columnName(26)).toBe("AA");
    const used = new Set<string>();
    expect(safeSheetName("a/b:c", used)).toBe("a b c");
    expect(safeSheetName("a/b:c", used)).toBe("a b c 2");
    const zip = await JSZip.loadAsync(await buildXlsx([{ name: "S", rows: [["<b>&\u0001", 5]] }]));
    const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
    expect(xml).toContain("&lt;b&gt;&amp;");
    expect(xml).toContain("<v>5</v>");
  });
});
