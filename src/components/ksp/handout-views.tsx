"use client";

import type { Crossword, FlashcardSet, Worksheet } from "@/lib/handouts/types";
import { worksheetAnswerLines } from "@/lib/handouts/answers";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { CardsSheet, WorksheetSheet } from "@/components/ksp/print-sheet";
import { MathText } from "@/lib/math/render-math";
import { DEFAULT_SETTINGS, type PreviewSettings } from "./handout-preview-settings";
import { TaskBody } from "./handout-task-body";

export function WorksheetView({
  sheet,
  onRegenerate,
  regenBusyIndex,
  onLinkChange,
  settings = DEFAULT_SETTINGS,
  meta,
  withKey = false,
}: {
  meta?: { grade: number; subject: string; footer?: string };
  withKey?: boolean;
  sheet: Worksheet;
  /** Точечная замена задания (тот же тип/этап/баллы). */
  onRegenerate?: (index: number) => void;
  regenBusyIndex?: number | null;
  onLinkChange?: (index: number, link: string) => void;
  settings?: PreviewSettings;
}) {
  const { locale, t } = useUiLocale();
  const h = t.handouts;
  const contentLanguage = sheet.language ?? (locale === "kk" ? "kz" : "ru");
  const kazakh = contentLanguage === "kz";
  const copy = kazakh
    ? { task: "Тапсырма", criterion: "Бағалау критерийі", descriptor: "Дескриптор", student: "Оқушының аты-жөні: ____", classDate: `Сынып: ____ Күні: ____`, answers: "Мұғалімге жауаптар", groups: ["1-топ", "2-топ"] as [string, string], taskN: "Тапсырма №", descriptors: "Бағалау дескрипторлары", answerDetails: "Жауаптар мен бағалау дескрипторларын көрсету" }
    : { task: "Задание", criterion: "Критерий оценивания", descriptor: "Дескриптор", student: "ФИО ученика: ____", classDate: "Класс: ____ Дата: ____", answers: "Ответы", groups: ["Группа 1", "Группа 2"] as [string, string], taskN: "Задание №", descriptors: h.descriptorsH, answerDetails: h.answersDetails };
  return (
    <div>
      {sheet.degraded && (
        <p className="mb-3 text-xs text-warning bg-warning-soft border border-warning/40 rounded px-3 py-2">
          {kazakh
            ? "AI қолжетімсіз болғандықтан, парақ жергілікті әдістемелік құрылыммен жасалды. Басып шығармас бұрын тапсырмаларды оқулық пен сабақ мақсаттарына сәйкестендіріңіз."
            : "ИИ сейчас недоступен, поэтому лист собран по локальной методической структуре. Перед печатью сверьте задания с учебником и целями урока."}
        </p>
      )}
      {sheet.imagesFailed && <DegradedNote text={IMAGES_FAILED_NOTE} />}
      <WorksheetSheet
        sheet={sheet}
        grade={meta?.grade}
        subject={meta?.subject}
        footer={meta?.footer}
        withKey={withKey}
        onRegenerate={onRegenerate}
        regeneratingIndex={regenBusyIndex}
        onLinkChange={onLinkChange}
        fallback={(task) => <TaskBody task={task} language={contentLanguage} fontSize={settings.fontSize} />}
      />

      {(settings.showAnswers || settings.showDescriptors) && (
      <details className="mt-8 border border-border rounded-lg overflow-hidden group print:hidden">
        <summary className="bg-muted text-foreground px-4 py-2 font-bold text-sm cursor-pointer hover:bg-muted">
          {copy.answerDetails}
        </summary>
        <div className="space-y-4 bg-surface p-4 text-foreground">
          {settings.showAnswers && (
          <div>
          <h4 className="font-bold text-sm mb-2 text-ink">{copy.answers}</h4>
            <div className="text-sm space-y-1">
              {worksheetAnswerLines(sheet.tasks, contentLanguage).map((line, i) => (
                <div key={i}><MathText text={line} /></div>
              ))}
            </div>
          </div>
          )}
          {settings.showDescriptors && (
          <div>
            <h4 className="font-bold text-sm mb-2 text-ink">{copy.descriptors}</h4>
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-muted border-b border-border">
                  <th className="p-2 font-bold border-r border-border">{kazakh ? "Тапсырма" : h.thTask}</th>
                  <th className="p-2 font-bold border-r border-border">{kazakh ? "Критерий" : h.thCriterion}</th>
                  <th className="p-2 font-bold">{kazakh ? "Дескриптор" : h.thDescriptor}</th>
                </tr>
              </thead>
              <tbody>
                {sheet.tasks.map((task, i) => (
                  <tr key={i} className="border-b border-border">
                    <td className="p-2 border-r border-border">{copy.taskN}{i + 1} ({task.points}б)</td>
                    <td className="p-2 border-r border-border"><MathText text={task.criterion ?? ""} /></td>
                    <td className="p-2"><MathText text={task.descriptor ?? ""} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </div>
      </details>
      )}
    </div>
  );
}

/**
 * Пометка о материале, собранном без AI.
 *
 * Формулировки таких карточек и кроссворда — заготовки по словам темы, а не
 * готовый ответ. Учитель должен видеть это до печати, иначе он раздаёт
 * ученикам непроверенный текст.
 */
const IMAGES_FAILED_NOTE = "Сервис картинок сейчас не ответил, поэтому материал собран без иллюстраций. Его можно печатать и так или создать заново позже.";

function DegradedNote({ text }: { text: string }) {
  return (
    <p className="mb-3 print:hidden text-xs text-warning bg-warning-soft border border-warning/40 rounded px-3 py-2">
      {text}
    </p>
  );
}

export function FlashcardsView({ set }: { set: FlashcardSet }) {
  return (
    <div>
      {set.degraded && (
        <DegradedNote text={set.language === "kz"
          ? "ЖИ қолжетімсіз болғандықтық, карточкалар тақырыптағы сөздерден құрастырылды. Мәтіндерді оқулық бойынша тексеріп, нақтылаңыз."
          : "ИИ сейчас недоступен, поэтому карточки собраны из слов темы. Проверьте формулировки по учебнику и дополните их перед печатью."} />
      )}
      {set.imagesFailed && <DegradedNote text={IMAGES_FAILED_NOTE} />}
      <CardsSheet set={set} />
    </div>
  );
}

export function CrosswordView({ puzzle }: { puzzle: Crossword }) {
  const { t } = useUiLocale();
  const h = t.handouts;
  const label = puzzle.language === "kz"
    ? { across: "Көлденеңінен", down: "Тігінен", answers: "Мұғалімге жауаптар (көрсету үшін басыңыз)", unplaced: "Торға сыймады:", letters: "әріп" }
    : { across: h.across, down: h.down, answers: h.crosswordAnswers, unplaced: h.unplaced, letters: h.letters };
  // Ученическая сетка: клетки пустые, буквы — только в ответах для учителя.
  const filled = new Set(puzzle.numbers.map((n) => `${n.row},${n.col}`));
  return (
    <div>
      {puzzle.degraded && (
        <DegradedNote text={puzzle.language === "kz"
          ? "ЖИ қолжетімсіз болғандықтық, сөздер тақырыптан алынды. Оқулықтағы терминдермен алмастырыңыз."
          : "ИИ сейчас недоступен, поэтому слова взяты из темы урока. Замените их на термины из учебника, если это нужно."} />
      )}
      <h3 className="text-lg font-bold text-center">{puzzle.title}</h3>
      {puzzle.intro && <p className="mt-1 text-sm text-center text-muted-foreground">{puzzle.intro}</p>}
      <div className="mt-4 overflow-x-auto">
        <table className="border-collapse mx-auto">
          <tbody>
            {puzzle.grid.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td
                    key={c}
                    className={`w-7 h-7 border text-center text-sm font-bold ${cell ? "border-ink bg-surface text-foreground" : "border-transparent"}`}
                  >
                    {cell && filled.has(`${r},${c}`) ? (
                      <span className="text-[10px] text-muted-foreground">{puzzle.numbers.find((n) => n.row === r && n.col === c)?.number}</span>
                    ) : (
                      ""
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
        <div>
          <div className="font-bold mb-1 text-ink">{label.across}</div>
          <ol className="list-decimal list-inside space-y-1">
            {puzzle.placed.filter((w) => w.direction === "across").map((w) => (
              <li key={`a${w.number}`}>
                <b>{w.number}.</b> <MathText text={w.clue} /> ({w.word.length} {label.letters})
              </li>
            ))}
          </ol>
        </div>
        <div>
          <div className="font-bold mb-1 text-ink">{label.down}</div>
          <ol className="list-decimal list-inside space-y-1">
            {puzzle.placed.filter((w) => w.direction === "down").map((w) => (
              <li key={`d${w.number}`}>
                <b>{w.number}.</b> <MathText text={w.clue} /> ({w.word.length} {label.letters})
              </li>
            ))}
          </ol>
        </div>
      </div>
      {puzzle.unplaced.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          {label.unplaced} {puzzle.unplaced.map((w) => w.word).join(", ")}
        </p>
      )}
      <details className="mt-4 border border-border rounded-lg overflow-hidden print:hidden">
        <summary className="bg-muted text-foreground px-4 py-2 font-bold text-sm cursor-pointer hover:bg-muted">
          {label.answers}
        </summary>
        <div className="space-y-1 bg-surface p-4 text-sm text-foreground">
          {puzzle.placed.map((w) => (
            <div key={`${w.direction}${w.number}`}>
              <b>{w.number}.</b> {w.word} — {w.clue}
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}
