/** savePerformanceRows: порция не больше MAX_ROWS_PER_CALL, строки уходят в ingestRecords с source «bilimclass». */
import { beforeEach, describe, expect, it, vi } from "vitest";

const ingest = vi.hoisted(() => ({ ingestRecords: vi.fn(), schoolIdFor: vi.fn() }));
vi.mock("@/lib/performance/ingest", () => ingest);

import { MAX_ROWS_PER_CALL, performanceTools } from "@/lib/agents/tools/performance";

const row = (i: number) => ({ studentName: `Ученик ${i}`, date: "01.12.2026", score: "8" });

beforeEach(() => {
  vi.clearAllMocks();
  ingest.schoolIdFor.mockResolvedValue(null);
  ingest.ingestRecords.mockResolvedValue({ inserted: 1, updated: 0 });
});

describe("savePerformanceRows", () => {
  it("порция — около 50 строк", () => {
    expect(MAX_ROWS_PER_CALL).toBe(50);
  });

  it("сохраняет порцию до лимита с источником bilimclass", async () => {
    const res = await performanceTools.savePerformanceRows(
      { className: "7А", subject: "Математика", rows: Array.from({ length: MAX_ROWS_PER_CALL }, (_, i) => row(i)) },
      { userId: "u1" },
    );
    expect(res).toMatchObject({ success: true, accepted: MAX_ROWS_PER_CALL });
    const records = ingest.ingestRecords.mock.calls[0]![1] as Array<{ source: string }>;
    expect(records).toHaveLength(MAX_ROWS_PER_CALL);
    expect(records[0]!.source).toBe("bilimclass");
  });

  it("порцию больше лимита отклоняет целиком и просит делить", async () => {
    const res = await performanceTools.savePerformanceRows(
      { className: "7А", subject: "Математика", rows: Array.from({ length: MAX_ROWS_PER_CALL + 1 }, (_, i) => row(i)) },
      { userId: "u1" },
    );
    expect(res).toMatchObject({ success: false });
    expect(ingest.ingestRecords).not.toHaveBeenCalled();
  });
});
