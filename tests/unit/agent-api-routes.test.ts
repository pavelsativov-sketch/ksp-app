import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  apiAuth: vi.fn(),
  rate: vi.fn(),
  startAgentTask: vi.fn(),
  listAgentTasks: vi.fn(),
  runtime: vi.fn(),
  reserve: vi.fn(),
  finalize: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({ requireApiAuth: mock.apiAuth }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimitAsync: mock.rate, clientIp: () => "203.0.113.7" }));
vi.mock("@/lib/billing/quota", () => ({ reserveQuotaOrResponse: mock.reserve }));
vi.mock("@/lib/agents/orchestrator", () => ({
  startAgentTask: mock.startAgentTask,
  listAgentTasks: mock.listAgentTasks,
  maybeDispatchQueuedFromRequest: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/workspace/runtime", () => ({
  getWorkspaceRuntime: mock.runtime,
}));

import { POST as taskPOST, GET as taskGET } from "@/app/api/agents/task/route";
import { PATCH as sandboxPATCH } from "@/app/api/agents/sandbox/route";

const userId = "a".repeat(24);

beforeEach(() => {
  vi.clearAllMocks();
  mock.apiAuth.mockResolvedValue({ user: { id: userId, email: "t@example.invalid" } });
  mock.rate.mockResolvedValue({ ok: true, remaining: 9, resetAt: Date.now() + 3600_000 });
  mock.reserve.mockResolvedValue({ ok: true, reservation: { remaining: 5, finalize: mock.finalize } });
});

const taskPost = (prompt: string) => taskPOST(new Request("http://x/api/agents/task", {
  method: "POST",
  body: JSON.stringify({ prompt }),
}));
/** Отказ только для ключа лимита с данным префиксом. */
const denyKey = (prefix: string) => mock.rate.mockImplementation(async (key: string) => ({
  ok: !key.startsWith(prefix), remaining: 0, resetAt: Date.now() + 1000,
}));

describe("H1: задачи агента расходуют квоту assist", () => {
  it("занимает слот assist и подтверждает его после старта", async () => {
    mock.startAgentTask.mockResolvedValue({ id: "6adf9c234d9f7a0e47ed46c7", status: "running" });
    const res = await taskPost("Напиши план урока");
    expect(res.status).toBe(201);
    expect(mock.reserve).toHaveBeenCalledWith(expect.objectContaining({ id: userId }), "assist");
    expect(mock.finalize).toHaveBeenCalledWith(true);
    expect(mock.finalize).not.toHaveBeenCalledWith(false);
  });

  it("возвращает слот, если задачу не удалось запустить", async () => {
    mock.startAgentTask.mockRejectedValue(new Error("db down"));
    const res = await taskPost("Напиши план урока");
    expect(res.status).toBe(500);
    expect(mock.finalize).toHaveBeenCalledWith(false);
  });

  it("при исчерпанной квоте не запускает задачу", async () => {
    mock.reserve.mockResolvedValue({ ok: false, response: new Response("{}", { status: 429 }) });
    const res = await taskPost("Напиши план урока");
    expect(res.status).toBe(429);
    expect(mock.startAgentTask).not.toHaveBeenCalled();
  });

  it("дневной лимит новых задач: 429 до резерва квоты", async () => {
    denyKey("agent:new:day:");
    const res = await taskPost("Напиши план урока");
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/Дневной лимит/);
    expect(mock.reserve).not.toHaveBeenCalled();
    expect(mock.rate).toHaveBeenCalledWith(`agent:new:day:${userId}`, 50, 86_400_000);
  });
});

describe("POST /api/agents/task", () => {
  it("401 без авторизации", async () => {
    mock.apiAuth.mockResolvedValue({ response: new Response("x", { status: 401 }) });
    const res = await taskPOST(new Request("http://x/api/agents/task", {
      method: "POST",
      body: JSON.stringify({ prompt: "Поручение" }),
    }));
    expect(res.status).toBe(401);
  });

  it("400 на короткий/пустой prompt", async () => {
    const res = await taskPOST(new Request("http://x/api/agents/task", {
      method: "POST",
      body: JSON.stringify({ prompt: "аб" }),
    }));
    expect(res.status).toBe(400);
  });

  it("201 и taskId при успешном старте", async () => {
    mock.startAgentTask.mockResolvedValue({ id: "6adf9c234d9f7a0e47ed46c7", status: "running" });
    const res = await taskPOST(new Request("http://x/api/agents/task", {
      method: "POST",
      body: JSON.stringify({ prompt: "Напиши план урока" }),
    }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.taskId).toBe("6adf9c234d9f7a0e47ed46c7");
    expect(mock.startAgentTask).toHaveBeenCalledWith(userId, null, "Напиши план урока");
  });

  it("202 и queued, когда задача встала в очередь", async () => {
    mock.startAgentTask.mockResolvedValue({ id: "6adf9c234d9f7a0e47ed46c8", status: "queued" });
    const res = await taskPOST(new Request("http://x/api/agents/task", {
      method: "POST",
      body: JSON.stringify({ prompt: "Второе поручение" }),
    }));
    expect(res.status).toBe(202);
  });

  it("409 при занятом слоте", async () => {
    mock.startAgentTask.mockRejectedValue(new Error("AGENT_TASK_ALREADY_RUNNING"));
    const res = await taskPOST(new Request("http://x/api/agents/task", {
      method: "POST",
      body: JSON.stringify({ prompt: "Поручение" }),
    }));
    expect(res.status).toBe(409);
  });
});

describe("GET /api/agents/task", () => {
  it("отдаёт список задач", async () => {
    mock.listAgentTasks.mockResolvedValue([{ id: "1", title: "T", status: "running", result: null, error: null, createdAt: "2026-01-01" }]);
    const res = await taskGET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.tasks).toHaveLength(1);
  });
});

describe("PATCH /api/agents/sandbox", () => {
  it("переименовывает файл внутри рабочей среды без отправки содержимого клиентом", async () => {
    const renameFile = vi.fn(async () => undefined);
    mock.runtime.mockResolvedValue({ renameFile });
    const res = await sandboxPATCH(new Request("http://x/api/agents/sandbox", {
      method: "PATCH",
      body: JSON.stringify({ from: "materials/source.md", to: "materials/final.md" }),
    }));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ ok: true, name: "materials/final.md" });
    expect(renameFile).toHaveBeenCalledWith("materials/source.md", "materials/final.md");
  });

  it("отклоняет запрос без пары имён", async () => {
    const res = await sandboxPATCH(new Request("http://x/api/agents/sandbox", {
      method: "PATCH",
      body: JSON.stringify({ from: "source.md" }),
    }));
    expect(res.status).toBe(400);
  });
});
