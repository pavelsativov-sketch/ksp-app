// @vitest-environment jsdom
import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/components/i18n/locale-provider";
import { PlanActionsMenu } from "@/components/ksp/plan-actions-menu";
import { QuickPlanForm } from "@/components/ksp/quick-plan-form";
import { TaskPlayer } from "@/components/ksp/task-player";
import { evaluateTask, taskTypeLabel } from "@/lib/ksp/tasks";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("closes the header menu on outside click and Escape, but not on clicks inside", () => {
  vi.stubGlobal("React", React);
  render(<PlanActionsMenu label="Скачать"><button type="button">Внутри</button></PlanActionsMenu>);
  const details = screen.getByText("Скачать").closest("details")!;
  details.open = true;
  fireEvent.pointerDown(screen.getByRole("button", { name: "Внутри" }));
  expect(details.open).toBe(true);
  fireEvent.pointerDown(document.body);
  expect(details.open).toBe(false);
  details.open = true;
  fireEvent.keyDown(document, { key: "Escape" });
  expect(details.open).toBe(false);
});

it("creates a plan from the short form and opens it", async () => {
  vi.stubGlobal("React", React);
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ planId: "p1" }) });
  vi.stubGlobal("fetch", fetchMock);
  render(<QuickPlanForm subjects={[{ name: "Математика", label: "Математика", min: 1, max: 6 }]} initial={{ grade: 5 }} />);

  fireEvent.click(screen.getByRole("button", { name: /Создать КСП с ИИ/ }));
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText("Тема или цель урока"), { target: { value: "Дроби" } });
  fireEvent.click(screen.getByRole("button", { name: /Создать КСП с ИИ/ }));
  await waitFor(() => expect(push).toHaveBeenCalledWith("/plans/p1"));
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ grade: 5, subject: "Математика", topic: "Дроби", language: "ru" });
});

it("shows the task player and its feedback in Kazakh", () => {
  vi.stubGlobal("React", React);
  const task = { id: "t1", type: "TRUE_FALSE" as const, question: "2 + 2 = 4", correct: true, points: 1 };
  render(<LocaleProvider initialLocale="kk"><TaskPlayer task={task} /></LocaleProvider>);
  expect(screen.getByText(/Дұрыс \/ қате/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Қате" }));
  fireEvent.click(screen.getByRole("button", { name: "Тексеру" }));
  expect(screen.getByText("Қате. Дұрыс жауап: «Дұрыс».")).toBeTruthy();
  expect(taskTypeLabel("MCQ")).toBe("Выбор одного ответа");
  expect(evaluateTask(task, { type: "TRUE_FALSE", selected: true }).feedback).toBe("Верно!");
});
