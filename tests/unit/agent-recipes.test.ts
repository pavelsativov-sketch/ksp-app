import { describe, expect, it } from "vitest";
import { matchRecipe, runRecipe } from "@/lib/agents/recipes";

describe("matchRecipe", () => {
  it("turns a language request into navigate, open the switcher, pick the language", () => {
    const recipe = matchRecipe("Открой BilimClass и переключи язык интерфейса на русский")!;
    expect(recipe.steps[0]).toEqual({ navigate: "https://www.bilimclass.kz/2026/schedule" });
    expect(recipe.steps.at(-2)).toEqual({ clickAny: ["Қазақша", "English", "Русский"] });
    expect(recipe.steps.at(-1)).toEqual({ clickAny: ["Русский"] });
    expect(matchRecipe("в билимкласс поставь қазақ тілі")?.summary).toContain("Қазақша");
  });

  it("opens a known section directly", () => {
    expect(matchRecipe("Открой журнал в BilimClass")?.steps[0]).toEqual({ navigate: "https://www.bilimclass.kz/2026/control/journal/groups" });
    expect(matchRecipe("зайди в чат bilimclass")?.steps[0]).toEqual({ navigate: "https://www.bilimclass.kz/2026/control/chat" });
  });

  it("leaves multi-step, unknown and non-BilimClass requests to the model", () => {
    expect(matchRecipe("Открой журнал в BilimClass и поставь оценку Алие")).toBeNull();
    expect(matchRecipe("Открой журнал")).toBeNull();
    expect(matchRecipe("Смени язык в BilimClass")).toBeNull();
    expect(matchRecipe("Переведи тему урока в BilimClass на казахский язык")).toBeNull();
    expect(matchRecipe("Составь в BilimClass отчёт по успеваемости")).toBeNull();
  });
});

describe("runRecipe", () => {
  const recipe = matchRecipe("переключи язык BilimClass на русский")!;
  const TOUR = ["Өткізіп жіберу", "Пропустить", "Skip"];
  const sameList = (args: Record<string, unknown>, list: string[]) => JSON.stringify(args.texts) === JSON.stringify(list);

  it("sends each group of labels as one browser call: tour, switcher, target", async () => {
    const calls: unknown[] = [];
    const ok = await runRecipe(recipe, async (name, args) => {
      calls.push(args.texts ?? args.url);
      return { success: !sameList(args, TOUR), authBarrier: { kind: null } }; // тура на экране нет
    });
    expect(ok).toBe(true);
    expect(calls.slice(1)).toEqual([TOUR, ["Қазақша", "English", "Русский"], ["Русский"]]);
  });

  it("hands over to the model when the page asks to sign in or the switcher is missing", async () => {
    expect(await runRecipe(recipe, async () => ({ success: true, authBarrier: { kind: "login" } }))).toBe(false);
    expect(await runRecipe(recipe, async (name) => ({ success: name !== "browserClickText" }))).toBe(false);
  });

  it("retries a required click while the page is still drawing its header", async () => {
    let attempts = 0;
    const ok = await runRecipe(recipe, async (name, args) => {
      if (name !== "browserClickText") return { success: true };
      if (sameList(args, TOUR)) return { success: false };
      return { success: ++attempts > 1 };
    });
    expect(ok).toBe(true);
  });
});

describe("рецепты BilimClass с чтением страницы", () => {
  const today = new Date(2026, 11, 10); // 10.12.2026
  const lesson = (over: Record<string, unknown>) => ({
    subject: "Математика", group: "7 Б РУС", date: "08.12", status: "Не проведен", conducted: false, topic: "Дроби",
    lessonHref: "https://www.bilimclass.kz/2026/schedule/08.12.2026/lesson/777/journal", lessonPoint: null, ...over,
  });
  function env(data: Record<string, unknown>, confirm = true) {
    const calls: Array<[string, Record<string, unknown>]> = [];
    const grants: unknown[] = [];
    const confirms: string[] = [];
    return {
      calls, grants, confirms,
      env: {
        today,
        call: async (name: string, args: Record<string, unknown>) => {
          calls.push([name, args]);
          if (name === "browserExtract") return { success: true, url: String(data.url ?? "https://www.bilimclass.kz/2026/frontoffice/dashboard"), data: data[String(args.kind)] };
          if (name === "savePerformanceRows") return { success: true, accepted: (args.rows as unknown[]).length };
          return { success: true };
        },
        confirm: async (text: string) => { confirms.push(text); return confirm; },
        grant: (g: unknown) => { grants.push(g); },
      },
    };
  }

  it("узнаёт поручения кнопок на русском и казахском", () => {
    for (const prompt of [
      "BilimClass: найди непроведённые уроки на этой неделе",
      "BilimClass: осы аптадағы өткізілмеген сабақтарды тап",
      "BilimClass: отметь урок проведённым",
      "BilimClass: сабақты өткізілді деп белгіле",
      "BilimClass: забери оценки и темы в аналитику",
      "BilimClass: бағалар мен тақырыптарды аналитикаға жина",
    ]) expect(matchRecipe(prompt)?.flow, prompt).toBeTypeOf("function");
    expect(matchRecipe("BilimClass журналын аш")?.steps[0]).toEqual({ navigate: "https://www.bilimclass.kz/2026/control/journal/groups" });
    // Конкретный урок с датой — работа для обычного агента.
    expect(matchRecipe("BilimClass: отметь урок 7Б за 08.12 проведённым")).toBeNull();
  });

  it("непроведённые: только наступившие уроки, будущие отдельно", async () => {
    const { env: e } = env({ dashboard: [lesson({}), lesson({ date: "12.12", subject: "Физика" }), lesson({ conducted: true, date: "09.12" })] });
    const summary = await matchRecipe("BilimClass: найди непроведённые уроки на этой неделе")!.flow!(e);
    expect(summary).toContain("(1)");
    expect(summary).toContain("Математика, 7 Б РУС, 08.12");
    expect(summary).not.toContain("Физика");
    expect(summary).toContain("ещё 1");
  });

  it("отметка проведения: одно подтверждение, затем нажатие без второго вопроса", async () => {
    const { env: e, confirms, grants, calls } = env({ dashboard: [lesson({})] });
    const summary = await matchRecipe("BilimClass: отметь урок проведённым")!.flow!(e);
    expect(confirms).toHaveLength(1);
    expect(grants).toEqual([{ clicks: ["Провести урок", "Сабақты өткізу"] }]);
    expect(calls).toContainEqual(["browserNavigate", { url: lesson({}).lessonHref }]);
    expect(calls.at(-1)).toEqual(["browserClickText", { texts: ["Провести урок", "Сабақты өткізу"] }]);
    expect(summary).toContain("Нажал «Провести урок»");
  });

  it("отметка проведения: отказ учителя ничего не нажимает, несколько уроков — спрашивает какой", async () => {
    const denied = env({ dashboard: [lesson({})] }, false);
    expect(await matchRecipe("BilimClass: отметь урок проведённым")!.flow!(denied.env)).toContain("отменена");
    expect(denied.calls.some(([name]) => name === "browserClickText" && JSON.stringify(denied.calls).includes("Провести"))).toBe(false);

    const many = env({ dashboard: [lesson({}), lesson({ date: "09.12", subject: "Физика" })] });
    expect(await matchRecipe("BilimClass: отметь урок проведённым")!.flow!(many.env)).toContain("несколько (2)");
    expect(many.confirms).toHaveLength(0);
  });

  it("оценки: таблица в подтверждении, затем сохранение порциями", async () => {
    const cells = Array.from({ length: 60 }, (_, i) => ({ studentName: `Ученик ${i}`, date: "01.12", score: "8" }));
    const { env: e, confirms, calls } = env({
      url: "https://www.bilimclass.kz/2026/control/journal/groups/5/11/current",
      journal: { heading: "", className: "7Б", subject: "Математика", students: 60, ktpHref: null, cells },
      ktp: [{ date: "01.12", topic: "Сложение дробей" }],
    });
    const summary = await matchRecipe("BilimClass: забери оценки и темы в аналитику")!.flow!(e);
    expect(confirms[0]).toContain("7Б, Математика — 60 записей");
    expect(confirms[0]).toContain("Ученик 0 — 01.12.2026 — 8");
    expect(calls).toContainEqual(["browserNavigate", { url: "https://www.bilimclass.kz/2026/backoffice/ktp/11/all" }]);
    const saves = calls.filter(([name]) => name === "savePerformanceRows");
    expect(saves.map(([, args]) => (args.rows as unknown[]).length)).toEqual([50, 10]);
    expect((saves[0]![1].rows as Array<{ topic?: string }>)[0]!.topic).toBe("Сложение дробей");
    expect(summary).toContain("Сохранено в аналитику: 60");
  });

  it("оценки: без открытого журнала группы просит его открыть", async () => {
    const { env: e, confirms } = env({ url: "https://www.bilimclass.kz/2026/schedule", journal: undefined });
    const summary = await matchRecipe("BilimClass: забери оценки и темы в аналитику")!.flow!(e);
    expect(summary).toContain("Откройте во вкладке «Браузер» журнал");
    expect(confirms).toHaveLength(0);
  });
});
