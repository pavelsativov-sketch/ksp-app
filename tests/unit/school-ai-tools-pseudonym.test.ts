import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ prompts: [] as string[], reply: "" }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/api-auth", () => ({
  requireApiAuth: async () => ({ user: { id: "teacher-1", email: "t@example.invalid" }, response: null }),
}));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimitAsync: async () => ({ ok: true }) }));
vi.mock("@/lib/school-permissions", () => ({ isStudentOnlyUser: async () => false }));
vi.mock("@/lib/mongo", () => ({ COL: { schoolAiDocs: "school_ai_docs" }, isMongoConfigured: () => false, getDb: async () => ({}) }));
vi.mock("@/lib/billing/quota", () => ({
  reserveQuotaOrResponse: async () => ({ ok: true, reservation: { finalize: async () => undefined } }),
}));
vi.mock("@/lib/ai/guard", async (original) => ({
  ...(await original<typeof import("@/lib/ai/guard")>()),
  guardAiRequest: async ({ text }: { text: string }) => {
    state.prompts.push(text);
    return { allowed: true, role: "teacher", schoolIds: [] };
  },
}));
vi.mock("@/lib/ai/providers", () => ({
  executeWithFallback: async (_kind: string, run: (client: unknown, model: string) => Promise<string>) =>
    run(
      {
        chat: {
          completions: {
            create: async ({ messages }: { messages: { content: string }[] }) => {
              state.prompts.push(...messages.map((m) => m.content));
              return { choices: [{ message: { content: state.reply } }] };
            },
          },
        },
      },
      "test-model",
    ),
}));

import { POST } from "@/app/api/school/ai-tools/route";
import { redactStudentName, restoreStudentName } from "@/lib/school/student-pseudonym";

function post(tool: string, params: Record<string, unknown>) {
  return POST(new Request("http://test/api/school/ai-tools", { method: "POST", body: JSON.stringify({ tool, params }) }));
}

beforeEach(() => {
  state.prompts = [];
});

describe("school ai-tools: ФИО ученика не уходит к ИИ", () => {
  it("characteristic: в промпте нет ФИО, в ответе имя восстановлено", async () => {
    state.reply = "Характеристика на {{УЧЕНИК}}. {{УЧЕНИК}} учится старательно.";
    const res = await post("characteristic", {
      studentName: "Тлеубаев Ержан Маратович",
      grade: "8 «Б»",
      academic: "Ержан хорошо решает задачи, Тлеубаеву трудно с физикой",
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    const sent = state.prompts.join("\n");
    for (const part of ["Тлеубаев", "Ержан", "Маратович"]) expect(sent).not.toContain(part);
    expect(sent).toContain("{{УЧЕНИК}}");
    expect(body.result).toBe("Характеристика на Тлеубаев Ержан Маратович. Тлеубаев Ержан Маратович учится старательно.");
  });

  it("iom (kz): в промпте нет ФИО, используется метка {{ОҚУШЫ}}", async () => {
    state.reply = "{{ОҚУШЫ}} үшін бағдар";
    const res = await post("iom", { studentName: "Сапарова Әйгерім", gaps: "Әйгерім бөлшектерді шатастырады", language: "kz" });
    expect(res.status).toBe(200);
    const sent = state.prompts.join("\n");
    expect(sent).not.toContain("Сапарова");
    expect(sent).not.toContain("Әйгерім");
    expect((await res.json()).result).toBe("Сапарова Әйгерім үшін бағдар");
  });
});

describe("student-pseudonym helpers", () => {
  it("не трогает посторонние слова, но ловит падежные формы", () => {
    expect(redactStudentName("Арману нужна помощь, армия ни при чём", "Арман", "ru")).toBe("{{УЧЕНИК}} нужна помощь, армия ни при чём");
  });

  it("без имени подставляет нейтральное «Ученик»/«Оқушы»", () => {
    expect(restoreStudentName("{{ УЧЕНИК }} и {{STUDENT}}", "", "ru")).toBe("Ученик и Ученик");
    expect(restoreStudentName("{{ОҚУШЫ}}", "", "kz")).toBe("Оқушы");
  });
});
