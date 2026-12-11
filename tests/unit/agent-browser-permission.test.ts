/**
 * Подтверждения в браузерных инструментах: пульс, «Стоп» и срок передаются в
 * requestPermission, как у runCommand. Иначе учитель, думающий дольше 3 минут,
 * «убивал» задачу (lease 180 с), а «Стоп» не прерывал ожидание.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  click: vi.fn(),
  type: vi.fn(),
  press: vi.fn(),
  requestPermission: vi.fn(),
  label: "Удалить запись",
  url: "https://www.bilimclass.kz/2026/control/journal/groups",
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/providers", () => ({ executeWithFallback: vi.fn() }));
vi.mock("@/lib/agents/permissions", () => ({ requestPermission: mock.requestPermission }));
vi.mock("@/lib/agents/ssrf", () => ({ checkPublicUrl: vi.fn(), installRequestGuard: vi.fn() }));
vi.mock("@/lib/agents/browser-dom", () => ({
  detectPageAuthBarrier: vi.fn(async () => ({ requiresUserAction: false, kind: null, reason: "" })),
}));
vi.mock("@/lib/agents/computer/screen", () => ({
  SCREEN_WIDTH: 1280,
  SCREEN_HEIGHT: 800,
  denormalize: (v: number) => v,
  normalize: (v: number) => v,
  probeElement: vi.fn(async () => ({ label: mock.label, type: "text" })),
  readInteractables: vi.fn(async () => ""),
}));
vi.mock("@/lib/agents/browser-session", () => {
  const page = {
    url: () => mock.url,
    title: async () => "Журнал",
    evaluate: async () => "",
    mouse: { click: mock.click },
    keyboard: { type: mock.type, press: mock.press },
    waitForTimeout: async () => undefined,
  };
  const session = { page };
  return {
    getAgentBrowserSession: async () => session,
    persistAgentBrowserSession: async () => undefined,
    withBrowserSession: async (_userId: string, run: (s: typeof session) => Promise<unknown>) => run(session),
  };
});

import { browserTools } from "@/lib/agents/tools/browser";
import { batchApprovalTools, grantApproval, revokeApproval } from "@/lib/agents/tools/batch-approval";

beforeEach(() => {
  vi.clearAllMocks();
  mock.label = "Удалить запись";
  mock.url = "https://www.bilimclass.kz/2026/control/journal/groups";
});

function ctxWith(signal = new AbortController().signal) {
  return { taskId: "t1", userId: "u1", signal, beat: vi.fn(async () => undefined), deadline: Date.now() + 60_000 };
}

describe("browserClick: рискованная кнопка", () => {
  it("передаёт signal, пульс и срок в requestPermission", async () => {
    mock.requestPermission.mockResolvedValue(true);
    const ctx = ctxWith();
    const result = await browserTools.browserClick({ x: 10, y: 10 }, ctx);
    expect(mock.requestPermission).toHaveBeenCalledWith("u1", expect.any(String), "high", {
      signal: ctx.signal,
      onWait: ctx.beat,
      deadline: ctx.deadline,
    });
    expect(result).toMatchObject({ success: true });
    expect(mock.click).toHaveBeenCalled();
  });

  it("после «Стоп» не кликает и не помечает действие отклонённым", async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await browserTools.browserClick({ x: 10, y: 10 }, ctxWith(controller.signal));
    expect(mock.requestPermission).not.toHaveBeenCalled();
    expect(mock.click).not.toHaveBeenCalled();
    expect(result).toMatchObject({ success: false, error: "Задача остановлена пользователем" });
  });
});

describe("browserType: Enter в школьной системе", () => {
  it("спрашивает учителя и ничего не вводит при отказе", async () => {
    mock.label = "Поиск";
    mock.requestPermission.mockResolvedValue(false);
    const result = await browserTools.browserType({ x: 1, y: 1, text: "Иванов", pressEnter: true }, ctxWith());
    expect(mock.requestPermission).toHaveBeenCalledTimes(1);
    expect(String(mock.requestPermission.mock.calls[0][1])).toContain("Enter");
    expect(result).toMatchObject({ success: false, denied: true });
    expect(mock.type).not.toHaveBeenCalled();
    expect(mock.press).not.toHaveBeenCalled();
  });

  it("на обычном сайте Enter не требует подтверждения", async () => {
    mock.label = "Поиск";
    mock.url = "https://example.org/";
    const result = await browserTools.browserType({ x: 1, y: 1, text: "дроби", pressEnter: true }, ctxWith());
    expect(mock.requestPermission).not.toHaveBeenCalled();
    expect(result).toMatchObject({ success: true });
    expect(mock.press).toHaveBeenCalledWith("Enter");
  });
});

describe("одно подтверждение на пакет журнала", () => {
  it("requestBatchApproval показывает таблицу и после согласия ячейки вводятся без вопросов", async () => {
    mock.label = "Оценка";
    mock.requestPermission.mockResolvedValueOnce(true);
    const ctx = ctxWith();
    const approved = await batchApprovalTools.requestBatchApproval({
      title: "7А, математика, 08.12",
      rows: [{ studentName: "Иванов Иван", date: "08.12", value: "8" }, { studentName: "Ахметова Айгерим", date: "08.12", value: "Н" }],
    }, ctx);
    expect(approved).toMatchObject({ success: true, approved: 2 });
    expect(String(mock.requestPermission.mock.calls[0][1])).toContain("Иванов Иван — 08.12 — 8");

    await browserTools.browserType({ x: 1, y: 1, text: "8", pressEnter: true }, ctx);
    await browserTools.browserType({ x: 1, y: 1, text: "Н", pressEnter: true }, ctx);
    expect(mock.requestPermission).toHaveBeenCalledTimes(1);
    expect(mock.type).toHaveBeenCalledTimes(2);

    // Значение не из пакета (или уже потраченное) снова спрашивается.
    mock.requestPermission.mockResolvedValueOnce(false);
    const extra = await browserTools.browserType({ x: 1, y: 1, text: "8", pressEnter: true }, ctx);
    expect(extra).toMatchObject({ success: false, denied: true });
    expect(mock.requestPermission).toHaveBeenCalledTimes(2);
    revokeApproval(ctx.taskId);
  });

  it("разрешённая заранее кнопка нажимается один раз без второго вопроса", async () => {
    mock.label = "Провести урок";
    const ctx = ctxWith();
    grantApproval(ctx.taskId, { clicks: ["Провести урок"] });
    expect(await browserTools.browserClick({ x: 5, y: 5 }, ctx)).toMatchObject({ success: true });
    expect(mock.requestPermission).not.toHaveBeenCalled();
    mock.requestPermission.mockResolvedValueOnce(false);
    expect(await browserTools.browserClick({ x: 5, y: 5 }, ctx)).toMatchObject({ success: false, denied: true });
    revokeApproval(ctx.taskId);
  });

  it("пароль не покрывается пакетом", async () => {
    mock.label = "Пароль";
    const ctx = ctxWith();
    grantApproval(ctx.taskId, { typed: ["secret1"] });
    mock.requestPermission.mockResolvedValueOnce(false);
    const res = await browserTools.browserType({ x: 1, y: 1, text: "secret1" }, ctx);
    expect(res).toMatchObject({ success: false });
    expect(mock.type).not.toHaveBeenCalled();
    revokeApproval(ctx.taskId);
  });
});
