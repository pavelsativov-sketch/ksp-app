"use client";

import Link from "next/link";
import { Download, Presentation, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { KitLessonContext } from "@/lib/materials/kit-requests";
import { CrosswordButton, MemosButton, WorksheetButton } from "./handouts-button";
import { GroupWorkButton } from "./group-work";
import { InteractiveButton, TeacherSpeechButton } from "./materials-buttons";
import s from "./kit-panel.module.css";

const HINTS = {
  ru: {
    title: "Создать или настроить материал",
    lead: "Всё созданное здесь сохраняется в уроке и появляется в «Моих материалах».",
    worksheet: "Лист A4 с баллами и версией ООП: печать, PDF, Word.",
    flashcards: "Карточки-памятки: печатаются и вклеиваются в тетрадь.",
    crossword: "Из терминов темы или из ваших слов.",
    group: "Карточки для групп или пар: ситуация, задания, ценность урока.",
    interactive: "Live-квиз, пропуски, пары, порядок: задания добавятся в урок.",
    deck: "Слайды по КСП, правка и PowerPoint с анимацией.",
    deckOpen: "Конструктор",
    speech: "Живая речь учителя по этапам, в Word.",
    live: "Live-квиз",
  },
  kz: {
    title: "Материал жасау немесе баптау",
    lead: "Мұнда жасалғанның бәрі сабақта сақталып, «Менің материалдарымда» көрінеді.",
    worksheet: "Баллы және ЕБҚ нұсқасы бар A4 парақ: басып шығару, PDF, Word.",
    flashcards: "Жаднама карточкалар: басып шығарып, дәптерге жапсырылады.",
    crossword: "Тақырып терминдерінен немесе өз сөздеріңізден.",
    group: "Топқа немесе жұпқа карточкалар: жағдаят, тапсырмалар, сабақ құндылығы.",
    interactive: "Live-квиз, бос орын, сәйкестендіру, рет: тапсырмалар сабаққа қосылады.",
    deck: "ҚМЖ бойынша слайдтар, түзету және анимациясы бар PowerPoint.",
    deckOpen: "Конструктор",
    speech: "Мұғалімнің кезеңдер бойынша сөзі, Word форматында.",
    live: "Live-квиз",
  },
} as const;

/**
 * Отдельные материалы урока внутри комплекта. Раньше это были плитки под панелью:
 * третий путь к тому же рабочему листу. Теперь всё создаётся в одном месте,
 * а кнопки сами сохраняют результат в урок (панель подхватит его по событию).
 */
export function KitPanelTools({ ctx, footer, hasTasks }: { ctx: KitLessonContext; footer?: string; hasTasks?: boolean }) {
  const h = HINTS[ctx.language === "kz" ? "kz" : "ru"];
  const base = { planId: ctx.planId, topic: ctx.topic, subject: ctx.subject, grade: ctx.grade, language: ctx.language, kspContext: ctx.kspContext };
  return (
    <section className={s.tools} aria-labelledby="kit-tools-title">
      <div>
        <h4 id="kit-tools-title" className={s.toolsTitle}>{h.title}</h4>
        <p className={s.lead}>{h.lead}</p>
      </div>
      <ul className={s.toolGrid}>
        <li id="material-worksheet" className={s.tool}><WorksheetButton {...base} footer={footer} /><p>{h.worksheet}</p></li>
        <li className={s.tool}><MemosButton {...base} footer={footer} /><p>{h.flashcards}</p></li>
        <li id="material-crossword" className={s.tool}><CrosswordButton {...base} /><p>{h.crossword}</p></li>
        <li className={s.tool}>
          <GroupWorkButton {...base} learningObjectives={ctx.kspContext?.learningObjectives} values={ctx.values} />
          <p>{h.group}</p>
        </li>
        <li id="material-interactive" className={s.tool}>
          <InteractiveButton planId={ctx.planId} />
          <p>{h.interactive}</p>
          {hasTasks && (
            <span className={s.toolLinks}>
              <Button asChild variant="ghost" size="sm"><Link href={`/quiz/host/${ctx.planId}`}><Radio /> {h.live}</Link></Button>
              <Button asChild variant="ghost" size="sm"><a href={`/api/offline/export?planId=${ctx.planId}`} download><Download /> HTML</a></Button>
            </span>
          )}
        </li>
        <li id="material-deck" className={s.tool}>
          <Button asChild variant="outline"><Link href={`/plans/${ctx.planId}/presentation`}><Presentation /> {h.deckOpen}</Link></Button>
          <p>{h.deck}</p>
        </li>
        <li id="material-speech" className={s.tool}><TeacherSpeechButton planId={ctx.planId} /><p>{h.speech}</p></li>
      </ul>
    </section>
  );
}
