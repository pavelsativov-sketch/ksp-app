// @vitest-environment jsdom
import * as React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/school",
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => ({
    id: "507f1f77bcf86cd799439011",
    email: "teacher@school.kz",
    fullName: "Учитель",
  })),
}));

vi.mock("@/lib/school/sys-info", () => ({
  sysInfo: vi.fn(async () => "ready"),
}));

import { clientPointToRemote, remoteBoxToOverlay } from "@/lib/agents/viewport-coords";
import { browserFailure } from "@/lib/agents/browser-failure";
import { redirect } from "next/navigation";
import { useOsShellStore } from "@/lib/store/os-shell";
import { SchoolWorkspace } from "@/components/school/school-workspace";
import SchoolPage from "@/app/school/page";
import LegacyWorkspacePage from "@/app/school/workspace/page";
import {
  clearActiveAgentTask,
  invalidateSharedTasksCache,
  setActiveAgentTask,
} from "@/components/agents/agent-dock";
import { useActiveTaskStatus } from "@/components/agents/use-task-status";

class StubResizeObserver {
  observe() {}
  disconnect() {}
  unobserve() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", StubResizeObserver);
  useOsShellStore.setState({ tab: "os" });
  clearActiveAgentTask();
  invalidateSharedTasksCache();
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  clearActiveAgentTask();
});

describe("viewport-coords (object-fit: contain)", () => {
  it("maps center and letterbox margins accurately in wide panes", () => {
    const rect = { left: 100, top: 20, width: 1000, height: 500 };
    // scale = min(1000/1280, 500/800) = 0.625 => rendered 800x500, offsetX = 100
    expect(clientPointToRemote({ clientX: 600, clientY: 270, rect })).toEqual({
      x: 640,
      y: 400,
      localX: 500,
      localY: 250,
    });
    // Click inside left black bar -> null
    expect(clientPointToRemote({ clientX: 120, clientY: 270, rect })).toBeNull();
  });

  it("maps remote active field boxes to overlay CSS coords in narrow panes", () => {
    const overlay = remoteBoxToOverlay({
      box: { x: 100, y: 200, width: 200, height: 60 },
      containerW: 640,
      containerH: 600,
    });
    // scale = 0.5 => rendered 640x400, offsetY = 100
    expect(overlay).toEqual({ left: 50, top: 200, width: 100, height: 30 });

    // Small remote inputs stay clamped to clickable minimum 80x26
    expect(
      remoteBoxToOverlay({
        box: { x: 100, y: 200, width: 100, height: 40 },
        containerW: 640,
        containerH: 600,
      }),
    ).toEqual({ left: 50, top: 200, width: 80, height: 26 });
  });
});

describe("SchoolWorkspace & /school/workspace routing", () => {
  it("makes zero /api/agents/control polls when idle and opens the files tab on request", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/agents/sandbox")) {
        return { ok: true, status: 200, json: async () => ({ files: [{ name: "lesson.md" }], content: "# Урок" }) } as Response;
      }
      return { ok: true, status: 200, json: async () => ({ control: "user", pendingCount: 0, files: [], tasks: [] }) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<SchoolWorkspace />);
    await act(async () => {
      await Promise.resolve();
    });

    const controlCalls = fetchMock.mock.calls.filter((c) => String(c[0]).includes("/api/agents/control"));
    expect(controlCalls).toHaveLength(0);

    act(() => {
      window.dispatchEvent(new CustomEvent("mekty:open-workspace-tab", { detail: { tab: "files" } }));
    });
    expect(useOsShellStore.getState().tab).toBe("files");
  });

  it("/school renders the tabbed workspace; old /school/workspace links redirect with their query", async () => {
    const defaultEl = (await SchoolPage({ searchParams: Promise.resolve({}) })) as React.ReactElement<{ initialTab?: string; initialUrl?: string }>;
    expect(defaultEl.type).toBe(SchoolWorkspace);
    expect(defaultEl.props.initialTab).toBe("os");

    const splitEl = (await SchoolPage({
      searchParams: Promise.resolve({ tab: "browser", url: "https://example.com" }),
    })) as React.ReactElement<{ initialTab?: string; initialUrl?: string }>;
    expect(splitEl.props.initialTab).toBe("browser");
    expect(splitEl.props.initialUrl).toBe("https://example.com");

    const unsafe = (await SchoolPage({ searchParams: Promise.resolve({ url: "javascript:alert(1)" }) })) as React.ReactElement<{ initialTab?: string; initialUrl?: string }>;
    expect(unsafe.props.initialUrl).toBeUndefined();

    await LegacyWorkspacePage({ searchParams: Promise.resolve({ tab: "browser", url: "https://bilimclass.kz/a?b=1" }) });
    expect(redirect).toHaveBeenLastCalledWith("/school?tab=browser&url=https%3A%2F%2Fbilimclass.kz%2Fa%3Fb%3D1");
    await LegacyWorkspacePage({ searchParams: Promise.resolve({}) });
    expect(redirect).toHaveBeenLastCalledWith("/school");
  });

  it("marks fullscreen OS surfaces with data-os-fullscreen so AppShell header does not block pointer clicks", () => {
    render(<SchoolWorkspace />);
    const osRegion = screen.getByRole("region", { name: "Рабочая область ОС" });
    expect(osRegion.getAttribute("data-os-fullscreen")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Развернуть ОС" }));
    expect(osRegion.getAttribute("data-os-fullscreen")).toBe("true");
  });
});

function TaskStatusProbe() {
  const { status } = useActiveTaskStatus();
  return <span data-testid="task-status">{status}</span>;
}

describe("useActiveTaskStatus terminal stop", () => {
  it("stops polling once the task reaches completed status", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        tasks: [{ id: "task-done-1", status: "completed", createdAt: new Date().toISOString() }],
      }),
    }) as Response);
    vi.stubGlobal("fetch", fetchMock);

    act(() => {
      setActiveAgentTask("task-done-1", "Готовая задача");
    });

    render(<TaskStatusProbe />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId("task-status").textContent).toBe("completed");
    const initialCalls = fetchMock.mock.calls.length;
    expect(initialCalls).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
    expect(fetchMock.mock.calls.length).toBe(initialCalls);
  });
});

describe("browserFailure error vs warmup classification", () => {
  it("returns 503 for permanent install failures and 202 for warmup", () => {
    const failed = browserFailure({ message: "Браузер рабочей области не установился.", status: 503 });
    expect(failed.status).toBe(503);

    const warming = browserFailure({ message: "Браузер прогревается", status: 202 });
    expect(warming.status).toBe(202);
    expect(warming.starting).toBe(true);
  });
});
