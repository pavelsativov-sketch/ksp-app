"use client";

import type { WorksheetTask } from "@/lib/handouts/types";
import { optionLetter } from "@/lib/handouts/answers";
import { resolveErrorsCount, resolveTableRows } from "@/lib/handouts/layout";
// Сетка поиска слов берётся из того же модуля, что и печать: иначе на
// экране и на листе были бы разные головоломки.
import { buildWordSearchGrid } from "@/lib/handouts/word-search";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { MathText } from "@/lib/math/render-math";

/** Цветовая схема эталона РК (как в docx.ts): синие баннеры, персиковое облако, золото. */
export const NAVY = "text-ink";

/**
 * Тело задания с выбранным учителем размером шрифта.
 *
 * Размер применяется обёрткой, а не в каждом из 19 типов заданий: иначе
 * ползунок настроек не влиял бы на текст внутри заданий, потому что там
 * жёстко заданы классы `text-sm`. Учитель двигал ползунок и ничего не
 * происходило.
 */
export function TaskBody({ task, language, onLinkChange, fontSize }: {
  task: WorksheetTask;
  language: "ru" | "kz";
  onLinkChange?: (link: string) => void;
  fontSize?: number;
}) {
  return (
    <div style={fontSize ? { fontSize: `${fontSize}px` } : undefined}>
      <TaskBodyContent task={task} language={language} onLinkChange={onLinkChange} />
    </div>
  );
}

export function TaskBodyContent({ task, language, onLinkChange }: {
  task: WorksheetTask;
  language: "ru" | "kz";
  onLinkChange?: (link: string) => void;
}) {
  const { t } = useUiLocale();
  const h = t.handouts;
  const label = language === "kz"
    ? { trueLabel: "Дұрыс", falseLabel: "Бұрыс", wordBank: "Сөздер банкі: ", sortWords: "Таратылатын сөздер: ", ownExample: "Өз мысалыңызды жазыңыз", caseLabel: "Жағдаят: ", problem: "Мәселе:", solution: "Шешімі:", why: "Неліктен іске асады:", qrSuffix: "әзірге жоқ", link: "Сілтеме:", linkPlaceholder: "https://…", linkEmpty: "Мұғалім сілтемені қосады", result: "Менің нәтижем:", workField: "Жауабыңызды осы жерге жазыңыз немесе суретін салыңыз" }
    : { trueLabel: h.trueLabel, falseLabel: h.falseLabel, wordBank: h.wordBank, sortWords: h.sortWords, ownExample: h.ownExample, caseLabel: h.caseLabel, problem: h.problemL, solution: h.solutionL, why: h.whyL, qrSuffix: h.qrSuffix, link: h.linkLabel, linkPlaceholder: h.linkPlaceholder, linkEmpty: h.linkEmpty, result: h.myResult, workField: h.workField };
  switch (task.type) {
    case "multiple_choice":
      return (
        <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {(task.options ?? []).map((opt, i) => (
            <div key={i} className="flex items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm text-foreground">
              <span className={`font-bold ${NAVY}`}>{optionLetter(i)})</span>
              <span><MathText text={opt} /></span>
            </div>
          ))}
        </div>
      );
    case "true_false":
      return (
        <div className="mt-2 flex gap-4 text-sm">
          <span className="border border-border rounded px-3 py-1">☐ {label.trueLabel}</span>
          <span className="border border-border rounded px-3 py-1">☐ {label.falseLabel}</span>
        </div>
      );
    case "match": {
      const options = task.options ?? [];
      const pairs = task.pairs ?? [];
      return (
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          {options.map((opt, i) => (
            <div key={i} className="contents">
              <div className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-foreground">
                <b className={NAVY}>{i + 1}.</b> <MathText text={opt} />
              </div>
              <div className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-foreground">
                <b className={NAVY}>{optionLetter(i)})</b> <MathText text={pairs[i] ?? ""} />
              </div>
            </div>
          ))}
        </div>
      );
    }
    case "fill_bank":
      return (
        <>
          <div className="mt-2 rounded border border-border bg-primary-soft px-3 py-2 text-sm">
            <b className={NAVY}>{label.wordBank}</b>
            {(task.wordBank ?? []).join("  ·  ")}
          </div>
          <div className="mt-2 space-y-2">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="border-b-2 border-dashed border-border h-6" />
            ))}
          </div>
        </>
      );
    case "sort": {
      const items = task.items ?? [];
      const groups = task.groups ?? (language === "kz" ? ["1-топ", "2-топ"] : ["Группа 1", "Группа 2"]);
      return (
        <>
          <div className="mt-2 rounded border border-border bg-primary-soft px-3 py-2 text-sm">
            <b className={NAVY}>{label.sortWords}</b>
            {items.map((w, i) => `${i + 1}. ${w}`).join("  •  ")}
          </div>
          <table className="mt-2 w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className="border-2 border-ink bg-ink text-white px-2 py-1 text-left">{groups[0]}</th>
                <th className="border-2 border-ink bg-ink text-white px-2 py-1 text-left">{groups[1]}</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: Math.max(3, Math.ceil(items.length / 2)) }).map((_, i) => (
                <tr key={i}>
                  <td className="border-2 border-ink px-2 py-1 h-7 text-muted-foreground text-xs">&nbsp;</td>
                  <td className="border-2 border-ink px-2 py-1 h-7 text-muted-foreground text-xs">&nbsp;</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
    }
    case "checklist":
      return (
        <>
          <div className="mt-2 space-y-1.5">
            {(task.options ?? []).map((opt, i) => (
              <div key={i} className="flex items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm text-foreground">
                <span className={`font-bold ${NAVY}`}>☐</span>
                <span>{opt}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 border-b-2 border-dashed border-border h-6 text-xs text-muted-foreground">{label.ownExample}</div>
        </>
      );
    case "case_study":
      return (
        <>
          <div className="mt-2 rounded-2xl border-2 border-border bg-warning-soft px-4 py-3 text-sm leading-relaxed">
          <b className="text-warning">{label.caseLabel}</b>
            {task.situation}
          </div>
          <div className="mt-2 space-y-2 text-sm">
            <div className="border-b-2 border-dashed border-border h-6 text-xs text-muted-foreground">{label.problem}</div>
            <div className="border-b-2 border-dashed border-border h-6 text-xs text-muted-foreground">{label.solution}</div>
            <div className="border-b-2 border-dashed border-border h-6 text-xs text-muted-foreground">{label.why}</div>
          </div>
        </>
      );
    case "compare":
      return null;
    case "table_fix":
      return (
        <table className="mt-2 w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="border-2 border-ink bg-muted px-2 py-1 text-left">{task.tableHeaders?.[0] ?? (language === "kz" ? "Қате" : "Что сделано неправильно?")}</th>
              <th className="border-2 border-ink bg-muted px-2 py-1 text-left">{task.tableHeaders?.[1] ?? (language === "kz" ? "Түзету" : "Как исправить?")}</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: resolveTableRows(task.tableRows) }).map((_, i) => (
              <tr key={i}>
                <td className="border-2 border-ink px-2 py-1 h-7">&nbsp;</td>
                <td className="border-2 border-ink px-2 py-1 h-7">&nbsp;</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    case "scenario_fix":
      return (
        <>
          <div className="mt-2 rounded-2xl border-2 border-border bg-warning-soft px-4 py-3 text-sm leading-relaxed">
            {task.situation}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{language === "kz" ? `${resolveErrorsCount(task.errorsCount)} қатені тауып, «Қате → Түзету» жолдарын толтыр.` : `Ошибок найти: ${resolveErrorsCount(task.errorsCount)} — заполни строки «Ошибка → Исправление».`}</p>
          <table className="mt-1 w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className="border-2 border-ink bg-muted px-2 py-1 text-left">{language === "kz" ? "Қате" : "Ошибка"}</th>
                <th className="border-2 border-ink bg-muted px-2 py-1 text-left">{language === "kz" ? "Түзету" : "Исправление"}</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: resolveErrorsCount(task.errorsCount) }).map((_, i) => (
                <tr key={i}>
                  <td className="border-2 border-ink px-2 py-1 h-7">&nbsp;</td>
                  <td className="border-2 border-ink px-2 py-1 h-7">&nbsp;</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
    case "choice_buttons":
      return (
        <div className="mt-2 flex flex-wrap gap-2">
          {(task.choices ?? []).map((c, i) => (
            <span key={i} className="px-3 py-1 rounded-lg bg-ink text-white text-sm font-medium shadow-sm">
              ☐ {c}
            </span>
          ))}
        </div>
      );
    case "reflection":
      return (
        <div className="mt-2 flex flex-wrap gap-6 justify-center">
          {["😊", "😐", "🙁"].map((smile, i) => (
            <div key={i} className="text-center">
              <div className="text-3xl">{smile}</div>
              <div className="mt-1 rounded border border-border bg-surface px-2 py-0.5 text-xs text-foreground">
                ☐ {task.reflectionOptions?.[i] ?? (language === "kz" ? ["Барлығын түсіндім", "Сұрағым бар", "Көмек керек"][i] : ["Всё понял(а)", "Есть сомнения", "Нужна помощь"][i])}
              </div>
            </div>
          ))}
        </div>
      );
    case "interactive":
      return (
        <div className="mt-2 flex items-start gap-3">
          {/* Рамка под QR-код: печатается, ученик сканирует с листа */}
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded border-2 border-dashed border-ink bg-surface text-center text-[10px] text-muted-foreground">
            QR-код{task.link ? "" : ` ${label.qrSuffix}`}
          </div>
          <div className="text-sm flex-1">
            {onLinkChange ? (
              <label className="mt-1 block text-xs">
                <b className={NAVY}>{label.link}</b>
                <input
                  type="url"
                  value={task.link ?? ""}
                  onChange={(e) => onLinkChange(e.target.value)}
                  placeholder={label.linkPlaceholder}
                  className="mt-1 w-full rounded border border-border px-2 py-1 text-xs print:hidden"
                />
                <span className="mt-1 hidden break-all print:block">
                  {task.link || label.linkEmpty}
                </span>
              </label>
            ) : (
              <p className="mt-1 text-xs break-all">
                <b className={NAVY}>{label.link}</b> {task.link ?? label.linkEmpty}
              </p>
            )}
            <div className="mt-1 border-b-2 border-dashed border-border h-6 text-xs text-muted-foreground">{label.result}</div>
          </div>
        </div>
      );
    case "creative":
      return (
        <div className="mt-2 flex h-36 items-center justify-center rounded border-2 border-dashed border-ink bg-surface text-xs text-muted-foreground">
          {label.workField}
        </div>
      );
    // Дальше типы, которые печатаются в .docx, но в предпросмотре раньше
    // ничего не показывались: учитель видел заголовок задания с пустым
    // телом и решал, что материал не сгенерировался.
    case "word_search": {
      // Та же сетка, что и на печати: предпросмотр обязан совпадать с листом.
      const grid = buildWordSearchGrid(task.searchWords ?? []);
      return (
        <>
          <div className="mt-2 inline-block border border-ink">
            <table className="border-collapse">
              <tbody>
                {grid.cells.map((row, r) => (
                  <tr key={r}>
                    {row.map((letter, c) => (
                      <td
                        key={c}
                        className="w-7 h-7 border border-border text-center align-middle text-sm font-medium"
                      >
                        {letter}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {language === "kz" ? "Табылатын сөздер:" : "Найдите слова:"}{" "}
            {grid.placed.join(" · ")}
          </p>
          {grid.dropped.length > 0 && (
            <p className="mt-1 text-xs text-warning">
              {language === "kz"
                ? `Келесі сөздер торға сыймады: ${grid.dropped.join(", ")}`
                : `Следующие слова не поместились в сетку: ${grid.dropped.join(", ")}`}
            </p>
          )}
        </>
      );
    }
    case "ordering": {
      const items = task.orderItems ?? [];
      return (
        <>
          <div className="mt-2 rounded border border-border bg-primary-soft px-3 py-2 text-sm">
            {items.map((item, i) => (
              <div key={i} className="flex gap-2 py-0.5">
                <span className="w-6 shrink-0 rounded border border-border bg-surface text-center text-xs leading-5 text-foreground">
                  {i + 1}
                </span>
                <span>{item}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(0,1fr))] gap-1">
            {Array.from({ length: Math.max(4, items.length) }).map((_, i) => (
              <div key={i} className="border-b-2 border-dashed border-border h-6 text-xs text-muted-foreground">
                {i + 1}.
              </div>
            ))}
          </div>
        </>
      );
    }
    case "odd_one_out": {
      const items = task.oddItems ?? [];
      return (
        <>
          <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-sm">
            {items.map((item, i) => (
              <div key={i} className="flex items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-foreground">
                <span className={`font-bold ${NAVY}`}>☐</span>
                <span>{item}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {language === "kz" ? "Қай элемент артық? Неліктен?" : "Какой элемент лишний? Почему?"}
          </p>
          <div className="border-b-2 border-dashed border-border h-6" />
        </>
      );
    }
    case "categorize": {
      const categories = task.categories ?? [];
      const items = task.categoryItems ?? [];
      return (
        <>
          <div className="mt-2 rounded border border-border bg-primary-soft px-3 py-2 text-sm">
            <b className={NAVY}>{language === "kz" ? "Сипаттамалар:" : "Элементы:"}</b>{" "}
            {items.join("  ·  ")}
          </div>
          <table className="mt-2 w-full border-collapse text-sm">
            <thead>
              <tr>
                {categories.map((category) => (
                  <th key={category} className="border-2 border-ink bg-ink text-white px-2 py-1 text-left">
                    {category}
                  </th>
                ))}
                {categories.length === 0 && (
                  <th className="border-2 border-ink bg-ink text-white px-2 py-1 text-left">
                    {language === "kz" ? "Категория" : "Категория"}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: Math.max(3, Math.ceil(items.length / Math.max(1, categories.length))) }).map((_, i) => (
                <tr key={i}>
                  {(categories.length > 0 ? categories : [""]).map((category, c) => (
                    <td key={`${category}-${c}`} className="border-2 border-ink px-2 py-1 h-7">&nbsp;</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
    }
    default:
      return null;
  }
}
