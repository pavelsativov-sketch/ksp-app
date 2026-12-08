/**
 * Self-contained offline HTML generator for tests, homework, SOR/SOCH, ENT/MODO,
 * and lesson interactive tasks.
 *
 * Works via double-click (`file://`) with zero external dependencies or network.
 * Features:
 *  - Student Name / Full Name (ФИ / ФИО) + Class entry screen
 *  - Multi-student support on a single school PC (accumulates class results locally)
 *  - Built-in LaTeX math renderer ($...$, $$...$$, \frac, \sqrt, Greek, powers)
 *  - All 8 task types: MCQ, MULTI_SELECT (0/1/2 NCT RK), TRUE_FALSE, SHORT_ANSWER,
 *    FILL_BLANK, MATCHING (drag + click/select), ORDERING, NUMERIC
 *  - Context passages (ENT/MODO) & exam mode (feedbackMode: "none" vs "correct_only")
 *  - Automatic calculation of 10-point FO grade and knowledge gaps by objective/topic
 *  - Export of student result (.json), whole-PC class bundle (.json), CSV, or copyable code
 *    for automatic import back into Mekty (grades + gaps + journal).
 */

import type { LessonPlanRow } from "@/lib/types/ksp";
import type { InteractiveTask } from "@/lib/ksp/tasks";
import type { SorSochWork } from "@/lib/ai/sor-soch-generator";
import type { EntModoWork } from "@/lib/ai/ent-modo-models";

export type OfflineWorkKind = "test" | "homework" | "sor" | "soch" | "current";

export interface OfflineMultiSelectTask {
  id: string;
  type: "MULTI_SELECT";
  question: string;
  options: string[];
  correctIndices: number[];
  points: number;
  hint?: string;
  objectiveCode?: string;
  criterionTexts?: string[];
  timeLimitSec?: number;
}

export type OfflineTask = InteractiveTask | OfflineMultiSelectTask;

export interface OfflineWorkTaskItem {
  stageTitle?: string;
  topic?: string;
  contextTitle?: string;
  contextPassage?: string;
  task: OfflineTask;
}

export interface OfflineWorkSpec {
  workId?: string;
  assignmentId?: string;
  assignmentCode?: string;
  planId?: string;
  title: string;
  topic: string;
  subject: string;
  grade: number | null;
  className?: string;
  kind: OfflineWorkKind;
  language: "ru" | "kz";
  feedbackMode: "none" | "correct_only";
  durationMinutes?: number | null;
  tasks: OfflineWorkTaskItem[];
  watermark?: boolean;
}

function escapeHtml(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function jsonSafe(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function safeDownloadFileName(raw: string, ext: string): string {
  const cleaned = String(raw || "work")
    .trim()
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 90)
    .trim();
  return `${cleaned || "work"}.${ext.replace(/^\./, "")}`;
}

export function planToOfflineSpec(
  plan: LessonPlanRow,
  options?: { subject?: string; watermark?: boolean },
): OfflineWorkSpec {
  const stages = plan.content.stages;
  const isKz = plan.language === "kz";
  const stageLabels: Array<["beginning" | "middle" | "end", string]> = isKz
    ? [
        ["beginning", "Сабақтың басы"],
        ["middle", "Сабақтың ортасы"],
        ["end", "Сабақтың соңы"],
      ]
    : [
        ["beginning", "Начало урока"],
        ["middle", "Середина урока"],
        ["end", "Конец урока"],
      ];

  const tasks: OfflineWorkTaskItem[] = [];
  for (const [key, label] of stageLabels) {
    for (const task of stages[key]?.tasks ?? []) {
      tasks.push({
        stageTitle: label,
        topic: task.objectiveCode || plan.content.topic || plan.title,
        task,
      });
    }
  }

  return {
    planId: plan.id,
    workId: `plan:${plan.id}`,
    title: plan.title || plan.content.topic || "Интерактивные задания",
    topic: plan.content.topic || plan.title,
    subject: options?.subject || "Предмет",
    grade: plan.grade ?? null,
    className: plan.content.header?.grade || (plan.grade ? `${plan.grade} класс` : ""),
    kind: "homework",
    language: isKz ? "kz" : "ru",
    feedbackMode: "correct_only",
    tasks,
    watermark: options?.watermark ?? false,
  };
}

export function sorSochVariantToOfflineSpec(
  work: SorSochWork,
  variant: 1 | 2,
  options?: {
    workId?: string;
    assignmentId?: string;
    assignmentCode?: string;
    watermark?: boolean;
  },
): OfflineWorkSpec {
  const isKz = work.language === "kz";
  const variantTasks = variant === 1 ? work.variant1 : work.variant2;
  const descriptorByNum = new Map(work.descriptors.map((d) => [d.taskNumber, d]));
  const isSoch = /соч|тжб/i.test(work.workType);
  const varLabel = isKz ? `${variant}-нұсқа` : `Вариант ${variant}`;

  const tasks: OfflineWorkTaskItem[] = variantTasks.map((t, idx) => {
    const desc = descriptorByNum.get(t.number);
    const rawKey = (variant === 1 ? desc?.answerVariant1 : desc?.answerVariant2) ?? "";
    const objectiveLine = work.learningObjectives[idx % Math.max(1, work.learningObjectives.length)] ?? "";
    const codeMatch = objectiveLine.match(/\b\d+\.\d+\.\d+\.\d+\b/);
    const objectiveCode = codeMatch ? codeMatch[0] : undefined;
    const criterion = desc?.criterion?.trim();
    const levelLabel =
      t.level === "knowledge"
        ? isKz ? "Білу және түсіну" : "Знание и понимание"
        : t.level === "application"
          ? isKz ? "Қолдану" : "Применение"
          : isKz ? "Жоғары деңгей дағдылары" : "Навыки высокого порядка";

    const cleanOptions = (t.options ?? []).map((o) => o.trim()).filter(Boolean);
    if (t.taskType === "mcq" && cleanOptions.length >= 2) {
      let correctIndex = 0;
      const letterMatch = rawKey.trim().match(/^([АБВГДЕABCDEF])\b/i);
      if (letterMatch) {
        const idxMap: Record<string, number> = {
          А: 0, Б: 1, В: 2, Г: 3, Д: 4, Е: 5,
          A: 0, B: 1, C: 2, D: 3, E: 4, F: 5,
        };
        const found = idxMap[letterMatch[1]!.toUpperCase()];
        if (found !== undefined && found < cleanOptions.length) correctIndex = found;
      } else if (rawKey.trim()) {
        const lowerKey = rawKey.trim().toLowerCase();
        const byText = cleanOptions.findIndex(
          (o) => lowerKey.includes(o.toLowerCase()) || o.toLowerCase().includes(lowerKey),
        );
        if (byText >= 0) correctIndex = byText;
      }
      return {
        stageTitle: levelLabel,
        topic: criterion || objectiveLine || work.sectionOrTopic || work.title,
        task: {
          id: `sor-v${variant}-${t.number}`,
          type: "MCQ",
          question: t.prompt,
          options: cleanOptions,
          correctIndex,
          points: t.points,
          ...(objectiveCode ? { objectiveCode } : {}),
          ...(criterion ? { criterionTexts: [criterion] } : {}),
        },
      };
    }

    const numericMatch = rawKey.trim().match(/^-?\d+(?:[.,]\d+)?$/);
    if (numericMatch) {
      return {
        stageTitle: levelLabel,
        topic: criterion || objectiveLine || work.sectionOrTopic || work.title,
        task: {
          id: `sor-v${variant}-${t.number}`,
          type: "NUMERIC",
          question: t.prompt,
          answer: Number(numericMatch[0].replace(",", ".")),
          tolerance: 0.01,
          points: t.points,
          ...(objectiveCode ? { objectiveCode } : {}),
          ...(criterion ? { criterionTexts: [criterion] } : {}),
        },
      };
    }

    const accepted = rawKey
      .split(/\s*[;|]\s*/)
      .map((s) => s.trim())
      .filter(Boolean);

    return {
      stageTitle: levelLabel,
      topic: criterion || objectiveLine || work.sectionOrTopic || work.title,
      task: {
        id: `sor-v${variant}-${t.number}`,
        type: "SHORT_ANSWER",
        question: t.prompt,
        acceptedAnswers: accepted.length > 0 ? accepted : [rawKey.trim() || "—"],
        points: t.points,
        ...(objectiveCode ? { objectiveCode } : {}),
        ...(criterion ? { criterionTexts: [criterion] } : {}),
      },
    };
  });

  return {
    workId: options?.workId ? `${options.workId}:v${variant}` : `sor:${work.subject}:${work.grade}:v${variant}`,
    assignmentId: options?.assignmentId,
    assignmentCode: options?.assignmentCode,
    title: `${work.workType}: ${work.subject} (${work.grade} ${isKz ? "сынып" : "класс"}) — ${varLabel}`,
    topic: work.sectionOrTopic || work.title,
    subject: work.subject,
    grade: work.grade,
    className: `${work.grade} ${isKz ? "сынып" : "класс"}`,
    kind: isSoch ? "soch" : "sor",
    language: work.language,
    feedbackMode: "none",
    durationMinutes: work.durationMinutes,
    tasks,
    watermark: options?.watermark ?? false,
  };
}

export function entModoToOfflineSpec(
  work: EntModoWork,
  options?: {
    workId?: string;
    assignmentId?: string;
    assignmentCode?: string;
    watermark?: boolean;
  },
): OfflineWorkSpec {
  const isKz = work.language === "kz";
  const tasks: OfflineWorkTaskItem[] = [];

  for (const q of work.partA) {
    tasks.push({
      stageTitle: isKz ? "А бөлімі (1 жауап)" : "Часть А (1 из 4)",
      topic: q.objectiveCode || work.subject,
      task: {
        id: `ent-a-${q.number}`,
        type: "MCQ",
        question: q.prompt,
        options: q.options,
        correctIndex: q.correctIndex,
        points: 1,
        ...(q.objectiveCode ? { objectiveCode: q.objectiveCode } : {}),
        ...(q.explanation ? { hint: q.explanation } : {}),
      },
    });
  }

  for (const q of work.contextBlock.questions) {
    tasks.push({
      stageTitle: isKz ? "Б бөлімі (Контекст)" : "Часть Б (Контекст)",
      topic: q.objectiveCode || work.contextBlock.title,
      contextTitle: work.contextBlock.title,
      contextPassage: work.contextBlock.passage,
      task: {
        id: `ent-b-${q.number}`,
        type: "MCQ",
        question: q.prompt,
        options: q.options,
        correctIndex: q.correctIndex,
        points: 1,
        ...(q.objectiveCode ? { objectiveCode: q.objectiveCode } : {}),
        ...(q.explanation ? { hint: q.explanation } : {}),
      },
    });
  }

  for (const q of work.partC) {
    tasks.push({
      stageTitle: isKz ? "С бөлімі (1–3 жауап, 2 б.)" : "Часть В (1–3 ответа, 2 б.)",
      topic: q.objectiveCode || work.subject,
      task: {
        id: `ent-c-${q.number}`,
        type: "MULTI_SELECT",
        question: q.prompt,
        options: q.options,
        correctIndices: q.correctIndices,
        points: 2,
        ...(q.objectiveCode ? { objectiveCode: q.objectiveCode } : {}),
        ...(q.explanation ? { hint: q.explanation } : {}),
      },
    });
  }

  return {
    workId: options?.workId || `ent:${work.examKind}:${work.subject}:${work.grade}`,
    assignmentId: options?.assignmentId,
    assignmentCode: options?.assignmentCode,
    title: work.title,
    topic: work.title,
    subject: work.subject,
    grade: work.grade,
    className: `${work.grade} ${isKz ? "сынып" : "класс"}`,
    kind: "test",
    language: work.language,
    feedbackMode: "correct_only",
    durationMinutes: work.durationMinutes,
    tasks,
    watermark: options?.watermark ?? false,
  };
}

export function buildOfflineWorkHtml(spec: OfflineWorkSpec): string {
  const lang = spec.language === "kz" ? "kk" : "ru";
  const maxScore = spec.tasks.reduce((sum, item) => sum + Math.max(1, item.task.points || 1), 0);
  const payload = {
    work: {
      workId: spec.workId || spec.assignmentId || spec.planId || "offline-work",
      assignmentId: spec.assignmentId || null,
      assignmentCode: spec.assignmentCode || null,
      planId: spec.planId || null,
      title: spec.title,
      topic: spec.topic || spec.title,
      subject: spec.subject || (lang === "kk" ? "Пән" : "Предмет"),
      grade: spec.grade ?? null,
      className: spec.className || (spec.grade ? `${spec.grade} ${lang === "kk" ? "сынып" : "класс"}` : ""),
      kind: spec.kind,
      language: spec.language,
      feedbackMode: spec.feedbackMode,
      durationMinutes: spec.durationMinutes ?? null,
      maxScore,
    },
    tasks: spec.tasks.map((item, index) => ({
      n: index + 1,
      stageTitle: item.stageTitle || (lang === "kk" ? "Тапсырмалар" : "Задания"),
      topic: item.topic || item.task.objectiveCode || spec.topic || spec.title,
      contextTitle: item.contextTitle || null,
      contextPassage: item.contextPassage || null,
      task: item.task,
    })),
  };

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(spec.title)} — Mekty Офлайн</title>
<style>${OFFLINE_CSS}</style>
</head>
<body>
<div class="shell">
  <header class="hdr">
    <div class="hdr-main">
      <div class="eyebrow">${lang === "kk" ? "ОФЛАЙН ЖҰМЫС · ИНТЕРНЕТСІЗ ЖҰМЫС ІСТЕЙДІ" : "ОФЛАЙН-РАБОТА · РАБОТАЕТ БЕЗ ИНТЕРНЕТА"}</div>
      <h1>${escapeHtml(spec.title)}</h1>
      <div class="sub">${escapeHtml([spec.subject, spec.grade ? `${spec.grade} ${lang === "kk" ? "сынып" : "класс"}` : "", spec.topic && spec.topic !== spec.title ? spec.topic : ""].filter(Boolean).join(" · "))}</div>
    </div>
    <div class="hdr-right">
      <div class="pill" id="student-pill" hidden></div>
      <div class="pill pill-timer" id="work-timer" hidden></div>
      <div class="score-box" id="score-box" hidden>
        <div class="score-label">${lang === "kk" ? "Балл" : "Баллы"}</div>
        <div class="score-val"><span id="score-cur">0</span> / <span id="score-max">${maxScore}</span></div>
      </div>
    </div>
  </header>

  <main id="app"></main>

  <footer class="ftr">
    <span class="ftr-note">${lang === "kk" ? "Жауаптар құрылғыда сақталады. Аяқтаған соң нәтиже файлын (.json) жүктеп мұғалімге жіберіңіз." : "Ответы сохраняются локально на устройстве. После завершения скачайте файл результата (.json) и передайте учителю."}</span>
    ${spec.watermark ? '<span class="wm">Mekty · офлайн-версия</span>' : ""}
  </footer>
</div>
<div id="confetti-layer"></div>
<script>window.__MEKTY_WORK__ = ${jsonSafe(payload)};</script>
<script>${OFFLINE_RUNTIME_JS}</script>
</body>
</html>`;
}

const OFFLINE_CSS = `
*,*::before,*::after{box-sizing:border-box}
:root{
  --bg:#f4f2fc;--surface:#ffffff;--muted:#f0edfb;--text:#1c1738;--sub:#5a547d;
  --border:#dfd9f7;--border-strong:#b5a9e8;--primary:#5f30dc;--primary-hover:#4e22c2;
  --primary-soft:#efe9ff;--ok:#177a52;--ok-soft:#e6f6ee;--ok-border:#9adbb9;
  --warn:#a85d12;--warn-soft:#fff5e4;--warn-border:#f3cc86;
  --err:#b82e2e;--err-soft:#fdecec;--err-border:#f4b0b0;
  --radius:16px;--shadow:0 8px 28px rgba(48,30,120,.08);
}
html,body{margin:0;padding:0;min-height:100%;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Noto Sans",Arial,sans-serif;color:var(--text);background:var(--bg);line-height:1.55;-webkit-font-smoothing:antialiased}
.shell{min-height:100vh;display:flex;flex-direction:column}
.hdr{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:16px;padding:20px 28px;background:linear-gradient(118deg,#4f25c9 0%,#6c47ec 55%,#7c93f8 100%);color:#fff;box-shadow:0 8px 26px rgba(79,37,201,.22)}
.hdr-main{min-width:220px;flex:1}
.eyebrow{font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#e7e0ff;margin-bottom:4px}
.hdr h1{margin:0;font-size:clamp(20px,2.8vw,28px);font-weight:800;line-height:1.2;letter-spacing:-.02em}
.sub{margin-top:4px;font-size:14px;color:#efeaff}
.hdr-right{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.pill{padding:8px 14px;border-radius:999px;background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.28);font-size:13px;font-weight:700;color:#fff;backdrop-filter:blur(4px)}
.pill-timer{font-variant-numeric:tabular-nums}
.pill-timer.urgent{background:#dc2626;border-color:#fca5a5}
.score-box{background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.28);border-radius:14px;padding:8px 16px;text-align:right}
.score-label{font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:#e7e0ff;font-weight:700}
.score-val{font-size:22px;font-weight:800;font-variant-numeric:tabular-nums;line-height:1.1}

main#app{flex:1;width:min(1080px,100%);margin:0 auto;padding:24px 18px 36px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:24px;box-shadow:var(--shadow)}
.start-wrap{max-width:560px;margin:18px auto 0;display:grid;gap:18px}
.field{display:grid;gap:6px}
.field label{font-size:13px;font-weight:700;color:var(--sub)}
.input{width:100%;font:inherit;font-size:15px;padding:11px 14px;border:1.5px solid var(--border-strong);border-radius:12px;background:#fff;color:var(--text);transition:border-color .15s,box-shadow .15s}
.input:focus{outline:none;border-color:var(--primary);box-shadow:0 0 0 3px rgba(95,48,220,.16)}
.meta-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.meta-tile{background:var(--muted);border:1px solid var(--border);border-radius:12px;padding:12px;text-align:center}
.meta-tile b{display:block;font-size:18px;font-weight:800;color:var(--primary)}
.meta-tile span{font-size:12px;color:var(--sub);font-weight:600}

.work-layout{display:grid;grid-template-columns:250px minmax(0,1fr);gap:20px;align-items:start}
@media(max-width:820px){.work-layout{grid-template-columns:1fr}}
.sidebar{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:14px;box-shadow:var(--shadow)}
.sidebar-title{font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:var(--sub);margin:0 0 10px 4px}
.nav-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(42px,1fr));gap:6px;margin-bottom:12px}
.nav-dot{all:unset;box-sizing:border-box;cursor:pointer;height:38px;border-radius:10px;border:1.5px solid var(--border);background:var(--muted);color:var(--text);font-size:13px;font-weight:800;display:grid;place-items:center;transition:all .15s}
.nav-dot:hover{border-color:var(--primary)}
.nav-dot.active{background:var(--primary);border-color:var(--primary);color:#fff;box-shadow:0 4px 12px rgba(95,48,220,.28)}
.nav-dot.answered{background:var(--primary-soft);border-color:var(--primary);color:var(--primary)}
.nav-dot.ok{background:var(--ok-soft);border-color:var(--ok);color:var(--ok)}
.nav-dot.err{background:var(--err-soft);border-color:var(--err);color:var(--err)}
.progress-bar{height:8px;border-radius:999px;background:var(--muted);overflow:hidden;margin:10px 0 8px}
.progress-bar>span{display:block;height:100%;background:linear-gradient(90deg,#6d3bea,#4f7cf7);border-radius:inherit;transition:width .25s}
.small-muted{font-size:12.5px;color:var(--sub)}

.context-box{margin-bottom:16px;padding:16px 18px;border-radius:14px;border-left:4px solid var(--primary);background:var(--primary-soft);font-size:14.5px;line-height:1.6}
.context-box h3{margin:0 0 6px;font-size:15px;color:var(--primary)}
.context-box p{margin:0;white-space:pre-wrap}

.task-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:14px}
.task-badges{display:flex;flex-wrap:wrap;gap:6px}
.badge{display:inline-flex;align-items:center;padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:700;background:var(--primary-soft);color:var(--primary)}
.badge-neutral{background:var(--muted);color:var(--sub)}
.task-q{font-size:18px;font-weight:700;line-height:1.45;margin:10px 0 18px;white-space:pre-wrap}

.opt-list{display:grid;gap:10px;list-style:none;padding:0;margin:0}
.opt{display:flex;align-items:flex-start;gap:12px;padding:13px 15px;border-radius:12px;border:1.5px solid var(--border);background:#fff;cursor:pointer;font-size:15px;line-height:1.45;transition:all .15s}
.opt:hover{border-color:var(--border-strong);background:var(--muted)}
.opt.sel{border-color:var(--primary);background:var(--primary-soft);box-shadow:0 0 0 1px var(--primary)}
.opt input{margin-top:3px;width:17px;height:17px;accent-color:var(--primary);pointer-events:none;flex:none}
.opt-letter{font-weight:800;color:var(--primary);min-width:20px}

.tf-row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.tf-btn{padding:16px;border-radius:12px;border:1.5px solid var(--border);background:#fff;font:inherit;font-size:16px;font-weight:700;cursor:pointer;color:var(--text);transition:all .15s}
.tf-btn:hover{border-color:var(--border-strong);background:var(--muted)}
.tf-btn.sel{border-color:var(--primary);background:var(--primary-soft);color:var(--primary)}

.fill-box{font-size:16px;line-height:2.2}
.fill-input{font:inherit;padding:3px 10px;margin:0 4px;border:none;border-bottom:2px solid var(--primary);background:var(--primary-soft);border-radius:6px 6px 0 0;min-width:130px;max-width:220px;color:var(--text)}
.fill-input:focus{outline:none;background:#fff;box-shadow:0 2px 0 var(--primary)}

.match-list{display:grid;gap:10px}
.match-row{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:10px;align-items:center;padding:10px 12px;border-radius:12px;border:1px solid var(--border);background:var(--muted)}
@media(max-width:600px){.match-row{grid-template-columns:1fr}.match-arrow{display:none}}
.match-left{font-size:14.5px;font-weight:600}
.match-arrow{color:var(--primary);font-weight:800}
.match-select{font:inherit;font-size:14px;padding:9px 10px;border-radius:10px;border:1.5px solid var(--border-strong);background:#fff;color:var(--text);width:100%}

.ord-list{display:grid;gap:8px}
.ord-item{display:flex;align-items:center;gap:10px;padding:11px 14px;border-radius:12px;border:1.5px solid var(--border);background:#fff;font-size:15px}
.ord-num{width:26px;height:26px;border-radius:8px;background:var(--primary-soft);color:var(--primary);font-weight:800;font-size:13px;display:grid;place-items:center;flex:none}
.ord-text{flex:1}
.ord-btns{display:flex;gap:4px}
.ord-btns button{width:32px;height:32px;border-radius:8px;border:1px solid var(--border-strong);background:#fff;cursor:pointer;font-size:15px;font-weight:700;color:var(--text)}
.ord-btns button:hover:not(:disabled){background:var(--primary-soft);border-color:var(--primary)}
.ord-btns button:disabled{opacity:.35;cursor:not-allowed}

.hint-box{margin-top:14px;padding:12px 14px;border-radius:12px;background:var(--warn-soft);border:1px solid var(--warn-border);color:var(--warn);font-size:14px}
.fb{margin-top:14px;padding:13px 16px;border-radius:12px;font-size:14px;font-weight:600}
.fb.ok{background:var(--ok-soft);border:1px solid var(--ok-border);color:var(--ok)}
.fb.err{background:var(--err-soft);border:1px solid var(--err-border);color:var(--err)}

.actions{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-top:20px;padding-top:16px;border-top:1px solid var(--border)}
.btn-group{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.btn{font:inherit;font-size:14px;font-weight:700;padding:10px 18px;border-radius:11px;border:1.5px solid transparent;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;transition:all .15s}
.btn-primary{background:var(--primary);color:#fff;box-shadow:0 6px 16px rgba(95,48,220,.24)}
.btn-primary:hover:not(:disabled){background:var(--primary-hover)}
.btn-success{background:var(--ok);color:#fff;box-shadow:0 6px 16px rgba(23,122,82,.24)}
.btn-success:hover:not(:disabled){filter:brightness(.94)}
.btn-outline{background:#fff;color:var(--text);border-color:var(--border-strong)}
.btn-outline:hover:not(:disabled){background:var(--primary-soft);border-color:var(--primary);color:var(--primary)}
.btn-ghost{background:transparent;color:var(--sub)}
.btn-ghost:hover:not(:disabled){background:var(--muted);color:var(--text)}
.btn:disabled{opacity:.45;cursor:not-allowed}

.result-hero{text-align:center;padding:28px 20px;border-radius:18px;background:linear-gradient(140deg,#f2edff,#e9f1ff);border:1.5px solid var(--border)}
.result-score{font-size:clamp(34px,6vw,48px);font-weight:900;color:var(--primary);line-height:1.1;margin:8px 0}
.result-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:18px 0 0}
.kpi{background:#fff;border:1px solid var(--border);border-radius:12px;padding:12px;text-align:center}
.kpi b{display:block;font-size:20px;font-weight:800}
.kpi span{font-size:12px;color:var(--sub);font-weight:600}

.export-box{margin-top:20px;padding:18px 20px;border-radius:16px;border:2px solid var(--ok-border);background:var(--ok-soft)}
.export-box h3{margin:0 0 6px;font-size:16px;color:var(--ok)}
.export-box p{margin:0 0 14px;font-size:13.5px;color:#1b4d37}

.gap-list{display:grid;gap:8px;margin-top:12px}
.gap-row{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:10px 14px;border-radius:12px;border:1px solid var(--border);background:#fff;font-size:13.5px}
.gap-tag{padding:3px 10px;border-radius:999px;font-size:12px;font-weight:800}
.gap-tag.gap{background:var(--err-soft);color:var(--err)}
.gap-tag.attention{background:var(--warn-soft);color:var(--warn)}
.gap-tag.ok{background:var(--ok-soft);color:var(--ok)}

.history-list{display:grid;gap:8px;margin-top:10px}
.history-row{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:var(--muted);font-size:13.5px}

.math-frac{display:inline-flex;flex-direction:column;align-items:center;vertical-align:-.35em;margin:0 2px;line-height:1.1}
.math-frac .num{border-bottom:1px solid currentColor;padding:0 3px 1px;font-size:.86em}
.math-frac .den{padding:1px 3px 0;font-size:.86em}
.math-sqrt{display:inline-flex;align-items:baseline}
.math-sqrt .rad{border-top:1px solid currentColor;padding:0 2px}
.math-inline{font-family:Georgia,"Times New Roman",serif;font-style:italic}
.math-block{display:block;margin:10px 0;padding:10px 14px;border-radius:10px;background:var(--muted);text-align:center;font-family:Georgia,"Times New Roman",serif;font-size:1.08em}

.ftr{padding:14px 24px;border-top:1px solid var(--border);background:#fff;display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;font-size:12.5px;color:var(--sub)}
.wm{font-weight:700;color:var(--primary)}
#confetti-layer{position:fixed;inset:0;pointer-events:none;z-index:200}
.toast{position:fixed;bottom:20px;right:20px;z-index:300;background:#1c1738;color:#fff;padding:11px 16px;border-radius:12px;font-size:13.5px;font-weight:600;box-shadow:0 12px 30px rgba(0,0,0,.25)}
`;

const OFFLINE_RUNTIME_JS = `
(function(){
  "use strict";
  var PAYLOAD = window.__MEKTY_WORK__;
  var WORK = PAYLOAD.work;
  var TASKS = PAYLOAD.tasks || [];
  var IS_KK = WORK.language === "kz";
  var EXAM_MODE = WORK.feedbackMode === "none";
  var SUBMISSIONS_KEY = "mekty-offline-subs:" + WORK.workId;
  var DRAFT_KEY = "mekty-offline-draft:" + WORK.workId;
  var LETTERS_RU = ["А","Б","В","Г","Д","Е"];
  var LETTERS_EN = ["A","B","C","D","E","F"];

  var T = IS_KK ? {
    startTitle: "Жұмысты бастау үшін деректерді енгізіңіз",
    nameLabel: "Оқушының аты-жөні (ТАӘ) *",
    namePh: "Мысалы: Ахметов Әлихан",
    classLabel: "Сынып",
    classPh: "Мысалы: 8А",
    startBtn: "Жұмысты бастау →",
    tasksCount: "Тапсырма",
    maxPts: "Макс. балл",
    timeMin: "Уақыт (мин)",
    modeExam: "Бақылау режимі",
    modeTrain: "Тексеру режимі",
    prevSaved: "Осы құрылғыда аяқтаған оқушылар",
    downloadAllPc: "Барлық нәтижелерді жүктеу (.json)",
    clearPc: "Тізімді тазалау",
    navTitle: "Тапсырмалар",
    answered: "Жауап берілді",
    back: "← Артқа",
    next: "Келесі →",
    check: "Тексеру",
    hint: "Ишара",
    finish: "Аяқтау және нәтижені сақтау",
    confirmUnanswered: "Барлық тапсырмаға жауап берілмеген. Жұмысты аяқтайсыз ба?",
    resultTitle: "Жұмыс аяқталды!",
    scoreWord: "Балл",
    pctWord: "Пайыз",
    grade10Word: "Баға (10 б.)",
    correctWord: "Дұрыс",
    exportTitle: "Нәтижені мұғалімге сақтау",
    exportDesc: "Төмендегі файлды жүктеп мұғалімге жіберіңіз (WhatsApp, Telegram, флешка). Мұғалім оны Mekty жүйесіне жүктегенде бағалар мен білім олқылықтары автоматты түрде толтырылады.",
    downloadMine: "Оқушы нәтижесін жүктеу (.json)",
    downloadCsv: "Кесте (.csv)",
    copyCode: "Нәтиже кодын көшіру",
    copied: "Нәтиже коды көшірілді!",
    nextStudent: "Келесі оқушы (жаңа өту)",
    reviewTasks: "Тапсырмаларды талдау",
    gapsTitle: "Оқу мақсаттары мен тақырыптар бойынша талдау",
    gapLabel: "Олқылық",
    attLabel: "Назар аудару",
    okLabel: "Меңгерілді",
    trueLbl: "Дұрыс",
    falseLbl: "Бұрыс",
    selectPh: "— таңдаңыз —",
    shortPh: "Жауабыңызды жазыңыз…",
    numPh: "Сан енгізіңіз…",
    multiHint: "1-ден 3-ке дейін дұрыс жауап таңдаңыз (ҰБТ шкаласы: 0 / 1 / 2 балл)",
    contextLbl: "Контекстік мәтін",
    examHidden: "Бақылау режимінде дұрыс жауаптар жасырылған. Нәтиже файлға сақталды.",
    noTasks: "Бұл жұмыста тапсырмалар жоқ."
  } : {
    startTitle: "Введите ФИО или имя перед началом работы",
    nameLabel: "Фамилия и имя ученика *",
    namePh: "Например: Иванов Иван",
    classLabel: "Класс",
    classPh: "Например: 8А",
    startBtn: "Начать работу →",
    tasksCount: "Заданий",
    maxPts: "Макс. балл",
    timeMin: "Время (мин)",
    modeExam: "Контрольный режим",
    modeTrain: "Обучающий режим",
    prevSaved: "Уже пройденные на этом устройстве",
    downloadAllPc: "Скачать все результаты с этого ПК (.json)",
    clearPc: "Очистить список",
    navTitle: "Навигация",
    answered: "Отвечено",
    back: "← Назад",
    next: "Далее →",
    check: "Проверить",
    hint: "Подсказка",
    finish: "Завершить и сохранить результат",
    confirmUnanswered: "Есть задания без ответа. Всё равно завершить работу?",
    resultTitle: "Работа завершена!",
    scoreWord: "Баллы",
    pctWord: "Процент",
    grade10Word: "Оценка (ФО 1–10)",
    correctWord: "Верно",
    exportTitle: "Сохранить результат для учителя",
    exportDesc: "Скачайте файл результата (.json) и отправьте учителю (WhatsApp, Telegram, флешка). Учитель загрузит файл в Mekty — оценки и пробелы по темам заполнятся автоматически.",
    downloadMine: "Скачать результат (.json)",
    downloadCsv: "Таблица (.csv)",
    copyCode: "Скопировать код результата",
    copied: "Код результата скопирован!",
    nextStudent: "Следующий ученик",
    reviewTasks: "Разбор заданий",
    gapsTitle: "Освоение тем и выявленные пробелы",
    gapLabel: "Пробел",
    attLabel: "Повторить",
    okLabel: "Освоено",
    trueLbl: "Верно",
    falseLbl: "Неверно",
    selectPh: "— выберите —",
    shortPh: "Введите ответ…",
    numPh: "Введите число…",
    multiHint: "Выберите от 1 до 3 верных ответов (шкала НЦТ РК: 0 / 1 / 2 балла)",
    contextLbl: "Контекстный текст",
    examHidden: "В контрольном режиме правильные ответы скрыты. Все данные сохранены в файле результата.",
    noTasks: "В этой работе пока нет заданий."
  };

  // ---- Math renderer (safe, no innerHTML of raw user input) ----
  var SYM = {
    alpha:"α",beta:"β",gamma:"γ",delta:"δ",epsilon:"ε",varepsilon:"ε",zeta:"ζ",eta:"η",theta:"θ",
    iota:"ι",kappa:"κ",lambda:"λ",mu:"μ",nu:"ν",xi:"ξ",pi:"π",rho:"ρ",sigma:"σ",tau:"τ",
    upsilon:"υ",phi:"φ",varphi:"φ",chi:"χ",psi:"ψ",omega:"ω",Gamma:"Γ",Delta:"Δ",Theta:"Θ",
    Lambda:"Λ",Xi:"Ξ",Pi:"Π",Sigma:"Σ",Phi:"Φ",Psi:"Ψ",Omega:"Ω",
    cdot:"·",times:"×",div:"÷",pm:"±",mp:"∓",leq:"≤",le:"≤",geq:"≥",ge:"≥",neq:"≠",ne:"≠",
    approx:"≈",equiv:"≡",sim:"∼",infty:"∞",partial:"∂",nabla:"∇",forall:"∀",exists:"∃",
    in:"∈",notin:"∉",subset:"⊂",subseteq:"⊆",cup:"∪",cap:"∩",emptyset:"∅",
    rightarrow:"→",to:"→",leftarrow:"←",leftrightarrow:"↔",Rightarrow:"⇒",Leftrightarrow:"⇔",
    angle:"∠",triangle:"△",perp:"⊥",parallel:"∥",circ:"°",degree:"°",sum:"∑",prod:"∏",int:"∫",
    quad:"  ",qquad:"    ",",":" ",";":" ","%":"%"
  };
  function esc(s){
    return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
  }
  function readBraced(src, pos){
    while(pos<src.length && src[pos]===" ") pos++;
    if(src[pos]!=="{") return null;
    var depth=1, i=pos+1;
    while(i<src.length && depth>0){
      if(src[i]==="\\" && i+1<src.length){ i+=2; continue; }
      if(src[i]==="{") depth++; else if(src[i]==="}") depth--;
      i++;
    }
    return depth===0 ? { content: src.slice(pos+1, i-1), next: i } : null;
  }
  function readAtom(src, pos){
    if(pos>=src.length) return { content:"", next:pos };
    if(src[pos]==="{"){ var b=readBraced(src,pos); if(b) return b; }
    if(src[pos]==="\\"){
      var e=pos+1; while(e<src.length && /[A-Za-z]/.test(src[e])) e++;
      if(e===pos+1 && e<src.length) e++;
      return { content: src.slice(pos,e), next: e };
    }
    return { content: src[pos], next: pos+1 };
  }
  function renderExprHtml(expr){
    var out="", i=0;
    while(i<expr.length){
      var ch=expr[i];
      if(ch==="\\"){
        var end=i+1;
        while(end<expr.length && /[A-Za-z]/.test(expr[end])) end++;
        if(end===i+1 && end<expr.length){
          var single=expr[end];
          out += esc(SYM[single] != null ? SYM[single] : single);
          i=end+1; continue;
        }
        var cmd=expr.slice(i+1,end);
        if(cmd==="frac"||cmd==="dfrac"||cmd==="tfrac"){
          var num=readBraced(expr,end);
          var den=num?readBraced(expr,num.next):null;
          if(num&&den){
            out+='<span class="math-frac"><span class="num">'+renderExprHtml(num.content)+'</span><span class="den">'+renderExprHtml(den.content)+'</span></span>';
            i=den.next; continue;
          }
        }
        if(cmd==="sqrt"){
          var rad=readBraced(expr,end)||readAtom(expr,end);
          out+='<span class="math-sqrt"><span>√</span><span class="rad">'+renderExprHtml(rad.content)+'</span></span>';
          i=rad.next; continue;
        }
        if(cmd==="text"||cmd==="mathrm"||cmd==="mathbf"||cmd==="textbf"){
          var arg=readBraced(expr,end);
          if(arg){ out+='<span style="font-style:normal">'+esc(arg.content)+'</span>'; i=arg.next; continue; }
        }
        if(cmd==="left"||cmd==="right"){ i=end; continue; }
        if(SYM[cmd]!=null){ out+=esc(SYM[cmd]); i=end; continue; }
        out+=esc(cmd); i=end; continue;
      }
      if(ch==="^"||ch==="_"){
        var atom=readAtom(expr,i+1);
        if(atom.content){
          var tag=ch==="^"?"sup":"sub";
          out+="<"+tag+">"+renderExprHtml(atom.content)+"</"+tag+">";
          i=atom.next; continue;
        }
      }
      if(ch==="{"||ch==="}"){ i++; continue; }
      if(ch==="-"){ out+="−"; i++; continue; }
      out+=esc(ch); i++;
    }
    return out;
  }
  function mathHtml(input){
    var s=String(input==null?"":input);
    if(s.indexOf("$")<0 && s.indexOf("\\(")<0 && s.indexOf("\\[")<0) return esc(s);
    var re=/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^\n$]+?)\$/g;
    var out="", last=0, m;
    while((m=re.exec(s))!==null){
      if(m[4]!==undefined){
        var tr=m[4];
        if((/^\s|\s$/.test(tr)&&!/[\\^_=+/]/.test(tr))||/^\d+\s+[а-яёa-z]/i.test(tr)) continue;
      }
      if(m.index>last) out+=esc(s.slice(last,m.index));
      if(m[1]!==undefined||m[2]!==undefined){
        out+='<span class="math-block">'+renderExprHtml((m[1]||m[2]||"").trim())+'</span>';
      } else {
        out+='<span class="math-inline">'+renderExprHtml((m[3]||m[4]||"").trim())+'</span>';
      }
      last=m.index+m[0].length;
    }
    if(last<s.length) out+=esc(s.slice(last));
    return out;
  }

  // ---- Persistence ----
  function loadSubmissions(){
    try{
      var raw=localStorage.getItem(SUBMISSIONS_KEY);
      var arr=raw?JSON.parse(raw):[];
      return Array.isArray(arr)?arr:[];
    }catch(e){ return []; }
  }
  function saveSubmissions(list){
    try{ localStorage.setItem(SUBMISSIONS_KEY, JSON.stringify(list)); }catch(e){}
  }
  function emptyAnswer(task){
    switch(task.type){
      case "MCQ": return { type:"MCQ", selectedIndex:null };
      case "MULTI_SELECT": return { type:"MULTI_SELECT", selectedIndices:[] };
      case "TRUE_FALSE": return { type:"TRUE_FALSE", selected:null };
      case "SHORT_ANSWER": return { type:"SHORT_ANSWER", text:"" };
      case "FILL_BLANK": {
        var count=(task.answers||[]).length || Math.max(1,(task.template||"").split("___").length-1);
        var arr=[]; for(var i=0;i<count;i++) arr.push("");
        return { type:"FILL_BLANK", fillers:arr };
      }
      case "MATCHING": return { type:"MATCHING", pairs:[] };
      case "ORDERING": {
        var ord=(task.items||[]).map(function(_,i){return i;});
        if(ord.length>1) ord.reverse();
        return { type:"ORDERING", order:ord };
      }
      case "NUMERIC": return { type:"NUMERIC", value:null };
    }
    return null;
  }
  function isAnswered(ans){
    if(!ans) return false;
    switch(ans.type){
      case "MCQ": return ans.selectedIndex!==null;
      case "MULTI_SELECT": return (ans.selectedIndices||[]).length>0;
      case "TRUE_FALSE": return ans.selected!==null;
      case "SHORT_ANSWER": return String(ans.text||"").trim().length>0;
      case "FILL_BLANK": return (ans.fillers||[]).some(function(x){return String(x||"").trim().length>0;});
      case "MATCHING": return (ans.pairs||[]).length>0;
      case "ORDERING": return (ans.order||[]).length>0;
      case "NUMERIC": return ans.value!==null && !isNaN(ans.value);
    }
    return false;
  }

  var state = {
    phase: "start", // start | work | result
    studentName: "",
    className: WORK.className || "",
    current: 0,
    answers: TASKS.map(function(it){ return emptyAnswer(it.task); }),
    checked: TASKS.map(function(){ return null; }),
    hintsUsed: TASKS.map(function(){ return false; }),
    startedAt: null,
    submission: null
  };

  function saveDraft(){
    try{
      if(state.phase==="work"){
        localStorage.setItem(DRAFT_KEY, JSON.stringify({
          studentName: state.studentName,
          className: state.className,
          current: state.current,
          answers: state.answers,
          checked: state.checked,
          hintsUsed: state.hintsUsed,
          startedAt: state.startedAt
        }));
      } else {
        localStorage.removeItem(DRAFT_KEY);
      }
    }catch(e){}
  }

  // ---- Evaluation ----
  function norm(s){
    return String(s||"").trim().toLowerCase().replace(/ё/g,"е").replace(/\s+/g," ");
  }
  function scoreMulti(selected, correct){
    var sSet={}, cSet={}, sArr=[], cArr=[];
    (selected||[]).forEach(function(v){ if(!sSet[v]){ sSet[v]=1; sArr.push(v); } });
    (correct||[]).forEach(function(v){ if(!cSet[v]){ cSet[v]=1; cArr.push(v); } });
    if(sArr.length===0 || sArr.length>3 || cArr.length===0) return 0;
    var missing=0, extra=0;
    cArr.forEach(function(c){ if(!sSet[c]) missing++; });
    sArr.forEach(function(s){ if(!cSet[s]) extra++; });
    var mistakes=missing+extra;
    return mistakes===0 ? 2 : mistakes===1 ? 1 : 0;
  }
  function evaluateTask(task, ans){
    var maxScore=Math.max(1, task.points|0);
    if(!ans || !isAnswered(ans)) return { ok:false, score:0, maxScore:maxScore, omitted:true, feedback:IS_KK?"Жауап берілмеді":"Ответ не дан" };
    switch(task.type){
      case "MCQ": {
        var ok = ans.selectedIndex === task.correctIndex;
        return { ok:ok, score:ok?maxScore:0, maxScore:maxScore, omitted:false, feedback: ok ? (IS_KK?"Дұрыс!":"Верно!") : (IS_KK?"Қате":"Неверно") };
      }
      case "MULTI_SELECT": {
        var sc = scoreMulti(ans.selectedIndices, task.correctIndices);
        var okM = sc === 2;
        return { ok:okM, score:sc, maxScore:2, omitted:false, feedback: okM ? (IS_KK?"Толық дұрыс (2/2)!":"Полностью верно (2/2)!") : sc===1 ? (IS_KK?"Ішінара дұрыс (1/2)":"Частично верно (1/2)") : (IS_KK?"Қате (0/2)":"Неверно (0/2)") };
      }
      case "TRUE_FALSE": {
        var ok2 = ans.selected === task.correct;
        return { ok:ok2, score:ok2?maxScore:0, maxScore:maxScore, omitted:false, feedback: ok2 ? (IS_KK?"Дұрыс!":"Верно!") : (IS_KK?"Қате":"Неверно") };
      }
      case "SHORT_ANSWER": {
        var u = norm(ans.text);
        var ok3 = (task.acceptedAnswers||[]).some(function(x){ return norm(x)===u; });
        return { ok:ok3, score:ok3?maxScore:0, maxScore:maxScore, omitted:false, feedback: ok3 ? (IS_KK?"Дұрыс!":"Верно!") : (IS_KK?"Қате":"Неверно") };
      }
      case "FILL_BLANK": {
        var fills = ans.fillers||[];
        var exp = task.answers||[];
        var c=0;
        for(var i=0;i<exp.length;i++) if(norm(exp[i])===norm(fills[i]||"")) c++;
        var ok4 = exp.length>0 && c===exp.length;
        var sc4 = exp.length>0 ? Math.round((c/exp.length)*maxScore) : 0;
        return { ok:ok4, score:sc4, maxScore:maxScore, omitted:false, feedback: ok4 ? (IS_KK?"Барлық бос орын дұрыс!":"Все пропуски верны!") : ((IS_KK?"Дұрысы: ":"Верно: ")+c+"/"+exp.length) };
      }
      case "MATCHING": {
        var pairs = ans.pairs||[];
        var expMap={};
        (task.pairs||[]).forEach(function(p){ expMap[p.leftIndex]=p.rightIndex; });
        var matched = pairs.filter(function(p){ return expMap[p.leftIndex]===p.rightIndex; }).length;
        var totalP = Math.max(1,(task.pairs||[]).length);
        var ok5 = matched===totalP && pairs.length===totalP;
        var sc5 = Math.round((matched/totalP)*maxScore);
        return { ok:ok5, score:sc5, maxScore:maxScore, omitted:false, feedback: ok5 ? (IS_KK?"Барлық жұп дұрыс!":"Все пары верны!") : ((IS_KK?"Сәйкес келгені: ":"Верно пар: ")+matched+"/"+totalP) };
      }
      case "ORDERING": {
        var ord = ans.order||[];
        var expO = task.correctOrder||[];
        var c6=0;
        expO.forEach(function(v,i){ if(ord[i]===v) c6++; });
        var ok6 = expO.length>0 && c6===expO.length;
        var sc6 = expO.length>0 ? Math.round((c6/expO.length)*maxScore) : 0;
        return { ok:ok6, score:sc6, maxScore:maxScore, omitted:false, feedback: ok6 ? (IS_KK?"Дұрыс рет!":"Верный порядок!") : ((IS_KK?"Өз орнында: ":"На местах: ")+c6+"/"+expO.length) };
      }
      case "NUMERIC": {
        var v = Number(ans.value);
        if(isNaN(v)) return { ok:false, score:0, maxScore:maxScore, omitted:true, feedback:IS_KK?"Сан енгізіңіз":"Введите число" };
        var tol = Math.abs(task.tolerance||0);
        var ok7 = Math.abs(v - task.answer) <= tol;
        return { ok:ok7, score:ok7?maxScore:0, maxScore:maxScore, omitted:false, feedback: ok7 ? (IS_KK?"Дұрыс!":"Верно!") : (IS_KK?"Қате":"Неверно") };
      }
    }
    return { ok:false, score:0, maxScore:maxScore, omitted:true, feedback:"" };
  }
  function scaleTen(score, maxScore){
    var m = Math.max(1, maxScore);
    return Math.min(10, Math.max(1, Math.round((Math.max(0, score)/m)*10)));
  }

  // ---- Work timer ----
  var workTimerHandle = null;
  function clearWorkTimer(){ if(workTimerHandle){ clearInterval(workTimerHandle); workTimerHandle=null; } }
  function startWorkTimer(){
    clearWorkTimer();
    var el = document.getElementById("work-timer");
    if(!WORK.durationMinutes || WORK.durationMinutes <= 0 || state.phase !== "work"){
      el.hidden = true; return;
    }
    el.hidden = false;
    var limitSec = WORK.durationMinutes * 60;
    function tick(){
      var elapsed = Math.floor((Date.now() - state.startedAt)/1000);
      var rem = Math.max(0, limitSec - elapsed);
      var m = Math.floor(rem/60), s = rem%60;
      el.textContent = "⏱ " + m + ":" + (s<10?"0":"") + s;
      if(rem <= 60) el.classList.add("urgent"); else el.classList.remove("urgent");
      if(rem <= 0){ clearWorkTimer(); finishWork(true); }
    }
    tick();
    workTimerHandle = setInterval(tick, 1000);
  }

  function finishWork(auto){
    if(!auto){
      var unanswered = state.answers.filter(function(a){ return !isAnswered(a); }).length;
      if(unanswered > 0 && !confirm(T.confirmUnanswered)) return;
    }
    clearWorkTimer();
    var taskResults = TASKS.map(function(item, idx){
      var r = evaluateTask(item.task, state.answers[idx]);
      var penalty = (!EXAM_MODE && state.hintsUsed[idx] && r.maxScore > 1) ? 1 : 0;
      var eff = Math.max(0, r.score - penalty);
      return {
        index: idx,
        id: item.task.id,
        question: item.task.question,
        type: item.task.type,
        topic: item.topic || item.task.objectiveCode || WORK.topic,
        objectiveCode: item.task.objectiveCode || null,
        criterion: (item.task.criterionTexts && item.task.criterionTexts[0]) || null,
        correct: r.ok,
        omitted: r.omitted,
        score: eff,
        maxScore: r.maxScore,
        answer: state.answers[idx]
      };
    });
    var totalScore = taskResults.reduce(function(s,t){ return s+t.score; }, 0);
    var maxScore = taskResults.reduce(function(s,t){ return s+t.maxScore; }, 0);
    var scorePct = maxScore > 0 ? Math.round((totalScore/maxScore)*1000)/10 : 0;
    var grade10 = scaleTen(totalScore, maxScore);

    // Group gaps by objectiveCode or topic
    var topicMap = {};
    taskResults.forEach(function(tr){
      var key = tr.objectiveCode ? (tr.objectiveCode + (tr.criterion ? " — " + tr.criterion : "")) : (tr.topic || WORK.topic);
      if(!topicMap[key]) topicMap[key] = { topic: key, objectiveCode: tr.objectiveCode, earned: 0, max: 0 };
      topicMap[key].earned += tr.score;
      topicMap[key].max += tr.maxScore;
    });
    var gaps = Object.keys(topicMap).map(function(k){
      var g = topicMap[k];
      var pct = g.max > 0 ? Math.round((g.earned/g.max)*100) : 0;
      return { topic: g.topic, objectiveCode: g.objectiveCode, earned: g.earned, max: g.max, pct: pct };
    }).sort(function(a,b){ return a.pct - b.pct; });

    var submission = {
      studentName: state.studentName.trim(),
      className: (state.className || WORK.className || "").trim(),
      submittedAt: new Date().toISOString(),
      score: totalScore,
      maxScore: maxScore,
      scorePct: scorePct,
      grade10: grade10,
      tasks: taskResults,
      gaps: gaps
    };

    var allSubs = loadSubmissions();
    // Keep latest or best per studentName on this PC (replace same studentName)
    var normName = norm(submission.studentName);
    var replaced = false;
    for(var i=0;i<allSubs.length;i++){
      if(norm(allSubs[i].studentName) === normName){
        allSubs[i] = submission;
        replaced = true;
        break;
      }
    }
    if(!replaced) allSubs.push(submission);
    saveSubmissions(allSubs);

    state.submission = submission;
    state.phase = "result";
    saveDraft();
    render();
    if(scorePct >= 80) fireConfetti(100);
  }

  function makeBundle(subs){
    return {
      format: "mekty-offline-result",
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      work: {
        workId: WORK.workId,
        assignmentId: WORK.assignmentId,
        assignmentCode: WORK.assignmentCode,
        planId: WORK.planId,
        title: WORK.title,
        topic: WORK.topic,
        subject: WORK.subject,
        grade: WORK.grade,
        className: WORK.className,
        kind: WORK.kind,
        maxScore: WORK.maxScore,
        language: WORK.language
      },
      submissions: subs
    };
  }
  function sanitizeName(s){
    return String(s||"result").trim().replace(/[\\\\/:*?"<>|]+/g," ").replace(/\s+/g,"_").slice(0,50);
  }
  function downloadBlob(content, mime, filename){
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(url); }, 1000);
  }
  function downloadJson(subs, label){
    var day = new Date().toISOString().slice(0,10);
    var name = "Результат_" + sanitizeName(label) + "_" + sanitizeName(WORK.title) + "_" + day + ".json";
    downloadBlob(JSON.stringify(makeBundle(subs), null, 2), "application/json;charset=utf-8", name);
  }
  function downloadCsv(subs){
    var q = function(v){ return '"' + String(v==null?"":v).replace(/"/g,'""') + '"'; };
    var rows = [["ФИО","Класс","Предмет","Работа","Балл","Максимум","Процент","Оценка (1-10)","Пробелы","Дата"].map(q).join(",")];
    subs.forEach(function(s){
      var weak = (s.gaps||[]).filter(function(g){ return g.pct < 70; }).map(function(g){ return g.topic + " ("+g.pct+"%)"; }).join("; ");
      rows.push([s.studentName, s.className, WORK.subject, WORK.title, s.score, s.maxScore, s.scorePct+"%", s.grade10, weak, s.submittedAt.slice(0,10)].map(q).join(","));
    });
    var day = new Date().toISOString().slice(0,10);
    downloadBlob("\\uFEFF" + rows.join("\\r\\n"), "text/csv;charset=utf-8", "Результаты_" + sanitizeName(WORK.title) + "_" + day + ".csv");
  }
  function showToast(msg){
    var el = document.createElement("div");
    el.className = "toast"; el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function(){ if(el.parentNode) el.parentNode.removeChild(el); }, 2600);
  }

  // ---- Confetti ----
  function fireConfetti(n){
    var layer = document.getElementById("confetti-layer");
    var c = document.createElement("canvas");
    c.width = window.innerWidth; c.height = window.innerHeight;
    c.style.cssText = "width:100vw;height:100vh;display:block";
    layer.innerHTML = ""; layer.appendChild(c);
    var ctx = c.getContext("2d");
    var colors = ["#5f30dc","#177a52","#f59e0b","#2563eb","#ec4899"];
    var parts = [];
    for(var i=0;i<n;i++){
      parts.push({ x:c.width/2, y:c.height/3, vx:(Math.random()-.5)*14, vy:-Math.random()*10-4, g:.28, life:0, max:100+Math.random()*50, color:colors[i%colors.length], s:5+Math.random()*5, r:Math.random()*6, vr:(Math.random()-.5)*.2 });
    }
    function step(){
      ctx.clearRect(0,0,c.width,c.height);
      parts = parts.filter(function(p){
        p.vy+=p.g; p.x+=p.vx; p.y+=p.vy; p.life++; p.r+=p.vr;
        ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(p.r);
        ctx.fillStyle=p.color; ctx.globalAlpha=Math.max(0,1-p.life/p.max);
        ctx.fillRect(-p.s/2,-p.s/2,p.s,p.s); ctx.restore();
        return p.life<p.max && p.y<c.height+40;
      });
      if(parts.length) requestAnimationFrame(step); else layer.innerHTML="";
    }
    requestAnimationFrame(step);
  }

  // ---- Renderers ----
  function updateHeader(){
    var pill = document.getElementById("student-pill");
    var scoreBox = document.getElementById("score-box");
    if(state.phase !== "start" && state.studentName){
      pill.hidden = false;
      pill.textContent = "👤 " + state.studentName + (state.className ? " · " + state.className : "");
    } else {
      pill.hidden = true;
    }
    if(state.phase === "result" && state.submission){
      scoreBox.hidden = false;
      document.getElementById("score-cur").textContent = String(state.submission.score);
      document.getElementById("score-max").textContent = String(state.submission.maxScore);
    } else if(state.phase === "work" && !EXAM_MODE){
      scoreBox.hidden = false;
      var cur = state.checked.reduce(function(s,r){ return s + (r ? r.score : 0); }, 0);
      document.getElementById("score-cur").textContent = String(cur);
      document.getElementById("score-max").textContent = String(WORK.maxScore);
    } else {
      scoreBox.hidden = true;
    }
  }

  function render(){
    updateHeader();
    var app = document.getElementById("app");
    if(!TASKS.length){
      app.innerHTML = '<div class="card" style="text-align:center;padding:48px 20px"><p class="small-muted">'+esc(T.noTasks)+'</p></div>';
      return;
    }
    if(state.phase === "start") renderStart(app);
    else if(state.phase === "work") renderWork(app);
    else renderResult(app);
  }

  function renderStart(app){
    clearWorkTimer();
    document.getElementById("work-timer").hidden = true;
    var subs = loadSubmissions();
    var html = '<div class="start-wrap">'
      + '<div class="card">'
      + '<h2 style="margin:0 0 14px;font-size:20px;font-weight:800">'+esc(T.startTitle)+'</h2>'
      + '<div class="meta-grid" style="margin-bottom:18px">'
      + '<div class="meta-tile"><b>'+TASKS.length+'</b><span>'+esc(T.tasksCount)+'</span></div>'
      + '<div class="meta-tile"><b>'+WORK.maxScore+'</b><span>'+esc(T.maxPts)+'</span></div>'
      + (WORK.durationMinutes ? '<div class="meta-tile"><b>'+WORK.durationMinutes+'</b><span>'+esc(T.timeMin)+'</span></div>' : '')
      + '<div class="meta-tile"><b style="font-size:14px">'+(EXAM_MODE?esc(T.modeExam):esc(T.modeTrain))+'</b><span>'+(IS_KK?"Режим":"Режим")+'</span></div>'
      + '</div>'
      + '<div style="display:grid;gap:14px">'
      + '<div class="field"><label for="st-name">'+esc(T.nameLabel)+'</label><input id="st-name" class="input" type="text" maxlength="100" placeholder="'+esc(T.namePh)+'" value="'+esc(state.studentName)+'"></div>'
      + '<div class="field"><label for="st-class">'+esc(T.classLabel)+'</label><input id="st-class" class="input" type="text" maxlength="40" placeholder="'+esc(T.classPh)+'" value="'+esc(state.className)+'"></div>'
      + '<button id="btn-start" type="button" class="btn btn-primary" style="width:100%;padding:13px 18px;font-size:16px">'+esc(T.startBtn)+'</button>'
      + '</div></div>';

    if(subs.length > 0){
      html += '<div class="card">'
        + '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">'
        + '<strong style="font-size:15px">'+esc(T.prevSaved)+' ('+subs.length+')</strong>'
        + '<div class="btn-group">'
        + '<button id="btn-dl-all-start" type="button" class="btn btn-success" style="padding:7px 12px;font-size:12.5px">⬇ '+esc(T.downloadAllPc)+'</button>'
        + '<button id="btn-clear-subs" type="button" class="btn btn-ghost" style="padding:7px 10px;font-size:12.5px">'+esc(T.clearPc)+'</button>'
        + '</div></div>'
        + '<div class="history-list">';
      subs.forEach(function(s){
        html += '<div class="history-row"><span><strong>'+esc(s.studentName)+'</strong>'+(s.className?' · '+esc(s.className):'')+'</span><span><strong>'+s.score+'/'+s.maxScore+'</strong> ('+s.scorePct+'%, ФО: '+s.grade10+')</span></div>';
      });
      html += '</div></div>';
    }
    html += '</div>';
    app.innerHTML = html;

    var nameEl = document.getElementById("st-name");
    var classEl = document.getElementById("st-class");
    var startBtn = document.getElementById("btn-start");
    function doStart(){
      var nm = nameEl.value.trim();
      if(!nm){ nameEl.focus(); return; }
      state.studentName = nm;
      state.className = classEl.value.trim() || WORK.className || "";
      state.current = 0;
      state.answers = TASKS.map(function(it){ return emptyAnswer(it.task); });
      state.checked = TASKS.map(function(){ return null; });
      state.hintsUsed = TASKS.map(function(){ return false; });
      state.startedAt = Date.now();
      state.submission = null;
      state.phase = "work";
      saveDraft();
      render();
      startWorkTimer();
    }
    startBtn.addEventListener("click", doStart);
    nameEl.addEventListener("keydown", function(e){ if(e.key==="Enter") doStart(); });
    nameEl.focus();

    var dlAll = document.getElementById("btn-dl-all-start");
    if(dlAll) dlAll.addEventListener("click", function(){ downloadJson(loadSubmissions(), "Класс_" + subs.length + "уч"); });
    var clr = document.getElementById("btn-clear-subs");
    if(clr) clr.addEventListener("click", function(){
      if(confirm(IS_KK?"Сақталған тізімді өшіресіз бе?":"Очистить сохранённые результаты на этом устройстве?")){
        saveSubmissions([]); render();
      }
    });
  }

  function renderWork(app){
    var idx = state.current;
    var item = TASKS[idx];
    var task = item.task;
    var ans = state.answers[idx];
    var checkedRes = state.checked[idx];
    var answeredTotal = state.answers.filter(isAnswered).length;
    var pctDone = Math.round((answeredTotal / TASKS.length) * 100);

    var wrap = document.createElement("div");
    wrap.className = "work-layout";

    // Sidebar
    var side = document.createElement("aside");
    side.className = "sidebar";
    var sideHtml = '<div class="sidebar-title">'+esc(T.navTitle)+'</div><div class="nav-grid" id="nav-grid"></div>'
      + '<div class="progress-bar"><span style="width:'+pctDone+'%"></span></div>'
      + '<div class="small-muted">'+esc(T.answered)+': <strong>'+answeredTotal+' / '+TASKS.length+'</strong></div>'
      + '<div style="margin-top:14px"><button type="button" class="btn btn-success" id="btn-finish-side" style="width:100%;font-size:13px">✓ '+esc(T.finish)+'</button></div>';
    side.innerHTML = sideHtml;

    var grid = side.querySelector("#nav-grid");
    TASKS.forEach(function(_, i){
      var b = document.createElement("button");
      b.type = "button";
      var cls = "nav-dot";
      if(i === idx) cls += " active";
      else if(state.checked[i]) cls += state.checked[i].ok ? " ok" : " err";
      else if(isAnswered(state.answers[i])) cls += " answered";
      b.className = cls;
      b.textContent = String(i+1);
      b.addEventListener("click", function(){ state.current = i; saveDraft(); render(); });
      grid.appendChild(b);
    });
    side.querySelector("#btn-finish-side").addEventListener("click", function(){ finishWork(false); });
    wrap.appendChild(side);

    // Stage
    var card = document.createElement("section");
    card.className = "card";

    if(item.contextPassage){
      var ctxEl = document.createElement("div");
      ctxEl.className = "context-box";
      ctxEl.innerHTML = '<div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:var(--primary);margin-bottom:4px">'+esc(T.contextLbl)+'</div>'
        + (item.contextTitle ? '<h3>'+mathHtml(item.contextTitle)+'</h3>' : '')
        + '<p>'+mathHtml(item.contextPassage)+'</p>';
      card.appendChild(ctxEl);
    }

    var head = document.createElement("div");
    head.className = "task-head";
    head.innerHTML = '<div class="task-badges">'
      + '<span class="badge">'+(IS_KK?"Тапсырма ":"Задание ")+(idx+1)+' / '+TASKS.length+'</span>'
      + '<span class="badge badge-neutral">'+esc(item.stageTitle)+'</span>'
      + '<span class="badge badge-neutral">'+task.points+' '+(IS_KK?"б.":"б.")+'</span>'
      + (task.objectiveCode ? '<span class="badge badge-neutral">'+esc(task.objectiveCode)+'</span>' : '')
      + '</div>';
    card.appendChild(head);

    var qEl = document.createElement("div");
    qEl.className = "task-q";
    qEl.innerHTML = mathHtml(task.question || "");
    card.appendChild(qEl);

    var body = document.createElement("div");
    var disabled = Boolean(!EXAM_MODE && checkedRes);
    renderTaskInput(task, body, ans, disabled, function(nextAns){
      state.answers[idx] = nextAns;
      saveDraft();
      // Update dot answered indicator without losing input focus
      var dot = grid.children[idx];
      if(dot && idx !== state.current) dot.classList.toggle("answered", isAnswered(nextAns));
    });
    card.appendChild(body);

    if(!EXAM_MODE && state.hintsUsed[idx] && task.hint){
      var hb = document.createElement("div");
      hb.className = "hint-box";
      hb.innerHTML = "💡 " + mathHtml(task.hint);
      card.appendChild(hb);
    }

    if(!EXAM_MODE && checkedRes){
      var fb = document.createElement("div");
      fb.className = "fb " + (checkedRes.ok ? "ok" : "err");
      fb.innerHTML = esc(checkedRes.score + " / " + checkedRes.maxScore + " — " + checkedRes.feedback);
      card.appendChild(fb);
    }

    var act = document.createElement("div");
    act.className = "actions";
    var left = document.createElement("div"); left.className = "btn-group";
    var right = document.createElement("div"); right.className = "btn-group";

    var backBtn = document.createElement("button");
    backBtn.type = "button"; backBtn.className = "btn btn-outline";
    backBtn.textContent = T.back; backBtn.disabled = idx === 0;
    backBtn.addEventListener("click", function(){ state.current = Math.max(0, idx-1); saveDraft(); render(); });
    left.appendChild(backBtn);

    if(!EXAM_MODE && task.hint && !state.hintsUsed[idx] && !checkedRes){
      var hBtn = document.createElement("button");
      hBtn.type = "button"; hBtn.className = "btn btn-ghost";
      hBtn.textContent = "💡 " + T.hint;
      hBtn.addEventListener("click", function(){ state.hintsUsed[idx]=true; saveDraft(); render(); });
      left.appendChild(hBtn);
    }

    if(!EXAM_MODE && !checkedRes){
      var chk = document.createElement("button");
      chk.type = "button"; chk.className = "btn btn-outline";
      chk.textContent = T.check;
      chk.addEventListener("click", function(){
        var r = evaluateTask(task, state.answers[idx]);
        var pen = (state.hintsUsed[idx] && r.maxScore > 1) ? 1 : 0;
        r.score = Math.max(0, r.score - pen);
        state.checked[idx] = r;
        saveDraft();
        render();
      });
      right.appendChild(chk);
    }

    if(idx < TASKS.length - 1){
      var nextBtn = document.createElement("button");
      nextBtn.type = "button"; nextBtn.className = "btn btn-primary";
      nextBtn.textContent = T.next;
      nextBtn.addEventListener("click", function(){ state.current = idx+1; saveDraft(); render(); });
      right.appendChild(nextBtn);
    } else {
      var finBtn = document.createElement("button");
      finBtn.type = "button"; finBtn.className = "btn btn-success";
      finBtn.textContent = "✓ " + T.finish;
      finBtn.addEventListener("click", function(){ finishWork(false); });
      right.appendChild(finBtn);
    }

    act.appendChild(left); act.appendChild(right);
    card.appendChild(act);
    wrap.appendChild(card);

    app.innerHTML = "";
    app.appendChild(wrap);
  }

  function renderTaskInput(task, body, ans, disabled, onChange){
    if(task.type === "MCQ"){
      var ul = document.createElement("ul"); ul.className = "opt-list";
      (task.options||[]).forEach(function(opt, i){
        var li = document.createElement("li");
        var sel = ans && ans.selectedIndex === i;
        li.className = "opt" + (sel ? " sel" : "");
        li.innerHTML = '<input type="radio" '+(sel?"checked":"")+' '+(disabled?"disabled":"")+'><span class="opt-letter">'+(LETTERS_RU[i]||String(i+1))+'.</span><span>'+mathHtml(opt)+'</span>';
        if(!disabled){
          li.addEventListener("click", function(){
            onChange({ type:"MCQ", selectedIndex: i });
            render();
          });
        }
        ul.appendChild(li);
      });
      body.appendChild(ul);
      return;
    }
    if(task.type === "MULTI_SELECT"){
      var note = document.createElement("p");
      note.className = "small-muted"; note.style.margin = "0 0 10px";
      note.textContent = T.multiHint;
      body.appendChild(note);
      var ul2 = document.createElement("ul"); ul2.className = "opt-list";
      var cur = (ans && ans.selectedIndices) ? ans.selectedIndices.slice() : [];
      (task.options||[]).forEach(function(opt, i){
        var li = document.createElement("li");
        var sel = cur.indexOf(i) >= 0;
        li.className = "opt" + (sel ? " sel" : "");
        li.innerHTML = '<input type="checkbox" '+(sel?"checked":"")+' '+(disabled?"disabled":"")+'><span class="opt-letter">'+(LETTERS_EN[i]||String(i+1))+')</span><span>'+mathHtml(opt)+'</span>';
        if(!disabled){
          li.addEventListener("click", function(){
            var next = cur.slice();
            var pos = next.indexOf(i);
            if(pos >= 0) next.splice(pos, 1);
            else if(next.length < 3) next.push(i);
            next.sort(function(a,b){ return a-b; });
            onChange({ type:"MULTI_SELECT", selectedIndices: next });
            render();
          });
        }
        ul2.appendChild(li);
      });
      body.appendChild(ul2);
      return;
    }
    if(task.type === "TRUE_FALSE"){
      var row = document.createElement("div"); row.className = "tf-row";
      [[T.trueLbl, true],[T.falseLbl, false]].forEach(function(pair){
        var b = document.createElement("button");
        b.type = "button"; b.disabled = disabled;
        b.className = "tf-btn" + (ans && ans.selected === pair[1] ? " sel" : "");
        b.textContent = pair[0];
        b.addEventListener("click", function(){ onChange({ type:"TRUE_FALSE", selected: pair[1] }); render(); });
        row.appendChild(b);
      });
      body.appendChild(row);
      return;
    }
    if(task.type === "SHORT_ANSWER"){
      var inp = document.createElement("input");
      inp.type = "text"; inp.className = "input"; inp.disabled = disabled;
      inp.placeholder = T.shortPh; inp.value = (ans && ans.text) || "";
      inp.addEventListener("input", function(){ onChange({ type:"SHORT_ANSWER", text: inp.value }); });
      body.appendChild(inp);
      return;
    }
    if(task.type === "NUMERIC"){
      var wrap = document.createElement("div"); wrap.className = "btn-group";
      var inp2 = document.createElement("input");
      inp2.type = "number"; inp2.step = "any"; inp2.className = "input"; inp2.style.maxWidth = "240px";
      inp2.disabled = disabled; inp2.placeholder = T.numPh;
      inp2.value = (ans && ans.value !== null && ans.value !== undefined) ? String(ans.value) : "";
      inp2.addEventListener("input", function(){
        var raw = inp2.value.trim();
        onChange({ type:"NUMERIC", value: raw==="" ? null : Number(raw) });
      });
      wrap.appendChild(inp2);
      if(task.unit){
        var u = document.createElement("span"); u.className = "small-muted"; u.style.fontWeight="700"; u.textContent = task.unit;
        wrap.appendChild(u);
      }
      body.appendChild(wrap);
      return;
    }
    if(task.type === "FILL_BLANK"){
      var parts = (task.template||"").split("___");
      var box = document.createElement("div"); box.className = "fill-box";
      var fillers = (ans && ans.fillers) ? ans.fillers.slice() : parts.slice(1).map(function(){return "";});
      parts.forEach(function(part, i){
        var sp = document.createElement("span"); sp.innerHTML = mathHtml(part);
        box.appendChild(sp);
        if(i < parts.length - 1){
          var fi = document.createElement("input");
          fi.type = "text"; fi.className = "fill-input"; fi.disabled = disabled;
          fi.value = fillers[i] || "";
          (function(idxF){
            fi.addEventListener("input", function(){
              fillers[idxF] = fi.value;
              onChange({ type:"FILL_BLANK", fillers: fillers.slice() });
            });
          })(i);
          box.appendChild(fi);
        }
      });
      body.appendChild(box);
      return;
    }
    if(task.type === "MATCHING"){
      var list = document.createElement("div"); list.className = "match-list";
      var chosen = {};
      ((ans && ans.pairs) || []).forEach(function(p){ chosen[p.leftIndex] = p.rightIndex; });
      (task.left||[]).forEach(function(leftTxt, li){
        var r = document.createElement("div"); r.className = "match-row";
        var lEl = document.createElement("div"); lEl.className = "match-left"; lEl.innerHTML = (li+1)+". "+mathHtml(leftTxt);
        var arr = document.createElement("div"); arr.className = "match-arrow"; arr.textContent = "→";
        var sel = document.createElement("select"); sel.className = "match-select"; sel.disabled = disabled;
        var opt0 = document.createElement("option"); opt0.value = ""; opt0.textContent = T.selectPh;
        sel.appendChild(opt0);
        (task.right||[]).forEach(function(rightTxt, ri){
          var o = document.createElement("option"); o.value = String(ri); o.textContent = rightTxt;
          if(chosen[li] === ri) o.selected = true;
          sel.appendChild(o);
        });
        sel.addEventListener("change", function(){
          var nextPairs = ((ans && ans.pairs) || []).filter(function(p){ return p.leftIndex !== li; });
          if(sel.value !== ""){
            var rIdx = Number(sel.value);
            nextPairs = nextPairs.filter(function(p){ return p.rightIndex !== rIdx; });
            nextPairs.push({ leftIndex: li, rightIndex: rIdx });
          }
          onChange({ type:"MATCHING", pairs: nextPairs });
          render();
        });
        r.appendChild(lEl); r.appendChild(arr); r.appendChild(sel);
        list.appendChild(r);
      });
      body.appendChild(list);
      return;
    }
    if(task.type === "ORDERING"){
      var ord = (ans && ans.order && ans.order.length) ? ans.order.slice() : (task.items||[]).map(function(_,i){return i;});
      var list2 = document.createElement("div"); list2.className = "ord-list";
      ord.forEach(function(itemIdx, pos){
        var row2 = document.createElement("div"); row2.className = "ord-item";
        row2.innerHTML = '<span class="ord-num">'+(pos+1)+'</span><span class="ord-text">'+mathHtml((task.items||[])[itemIdx]||"")+'</span>';
        var btns = document.createElement("div"); btns.className = "ord-btns";
        var up = document.createElement("button"); up.type="button"; up.textContent="↑"; up.disabled=disabled||pos===0;
        up.addEventListener("click", function(){
          var cp = ord.slice(); var tmp=cp[pos-1]; cp[pos-1]=cp[pos]; cp[pos]=tmp;
          onChange({ type:"ORDERING", order: cp }); render();
        });
        var dn = document.createElement("button"); dn.type="button"; dn.textContent="↓"; dn.disabled=disabled||pos===ord.length-1;
        dn.addEventListener("click", function(){
          var cp = ord.slice(); var tmp=cp[pos+1]; cp[pos+1]=cp[pos]; cp[pos]=tmp;
          onChange({ type:"ORDERING", order: cp }); render();
        });
        btns.appendChild(up); btns.appendChild(dn);
        row2.appendChild(btns);
        list2.appendChild(row2);
      });
      body.appendChild(list2);
    }
  }

  function renderResult(app){
    var sub = state.submission;
    var allSubs = loadSubmissions();
    var correctCount = sub.tasks.filter(function(t){ return t.correct; }).length;
    var emoji = sub.scorePct >= 85 ? "🏆" : sub.scorePct >= 65 ? "🎉" : sub.scorePct >= 50 ? "👍" : "💪";

    var html = '<div style="display:grid;gap:18px;max-width:820px;margin:0 auto">'
      + '<div class="card">'
      + '<div class="result-hero">'
      + '<div style="font-size:48px">'+emoji+'</div>'
      + '<h2 style="margin:6px 0 4px;font-size:24px;font-weight:800">'+esc(T.resultTitle)+'</h2>'
      + '<div class="small-muted" style="font-size:15px;font-weight:700">'+esc(sub.studentName)+(sub.className ? " · "+esc(sub.className) : "")+'</div>'
      + '<div class="result-score">'+sub.score+' / '+sub.maxScore+'</div>'
      + '<div class="result-kpis">'
      + '<div class="kpi"><b>'+sub.scorePct+'%</b><span>'+esc(T.pctWord)+'</span></div>'
      + '<div class="kpi"><b>'+sub.grade10+' / 10</b><span>'+esc(T.grade10Word)+'</span></div>'
      + '<div class="kpi"><b>'+correctCount+' / '+sub.tasks.length+'</b><span>'+esc(T.correctWord)+'</span></div>'
      + '</div></div>'

      + '<div class="export-box">'
      + '<h3>💾 '+esc(T.exportTitle)+'</h3>'
      + '<p>'+esc(T.exportDesc)+'</p>'
      + '<div class="btn-group">'
      + '<button id="btn-dl-mine" type="button" class="btn btn-success">⬇ '+esc(T.downloadMine)+'</button>'
      + (allSubs.length > 1 ? '<button id="btn-dl-all" type="button" class="btn btn-primary">⬇ '+esc(T.downloadAllPc)+' ('+allSubs.length+')</button>' : '')
      + '<button id="btn-dl-csv" type="button" class="btn btn-outline">📊 '+esc(T.downloadCsv)+'</button>'
      + '<button id="btn-copy-json" type="button" class="btn btn-outline">📋 '+esc(T.copyCode)+'</button>'
      + '</div></div>'

      + '<div style="margin-top:20px">'
      + '<h3 style="margin:0 0 8px;font-size:16px">'+esc(T.gapsTitle)+'</h3>'
      + '<div class="gap-list">';

    sub.gaps.forEach(function(g){
      var lvl = g.pct < 50 ? "gap" : g.pct < 70 ? "attention" : "ok";
      var lbl = lvl === "gap" ? T.gapLabel : lvl === "attention" ? T.attLabel : T.okLabel;
      html += '<div class="gap-row"><span><strong>'+mathHtml(g.topic)+'</strong></span><span class="btn-group"><span class="small-muted">'+g.earned+'/'+g.max+' ('+g.pct+'%)</span><span class="gap-tag '+lvl+'">'+esc(lbl)+'</span></span></div>';
    });
    html += '</div></div>';

    if(EXAM_MODE){
      html += '<p class="small-muted" style="margin-top:16px">'+esc(T.examHidden)+'</p>';
    } else {
      html += '<div style="margin-top:20px"><h3 style="margin:0 0 8px;font-size:16px">'+esc(T.reviewTasks)+'</h3><div class="gap-list">';
      sub.tasks.forEach(function(tr, i){
        html += '<div class="gap-row"><span>'+(tr.correct?"✅ ":"❌ ")+'<strong>'+(i+1)+'.</strong> '+mathHtml(tr.question)+'</span><span class="small-muted" style="font-weight:700">'+tr.score+'/'+tr.maxScore+'</span></div>';
      });
      html += '</div></div>';
    }

    html += '<div class="actions"><button id="btn-next-student" type="button" class="btn btn-outline">👤 '+esc(T.nextStudent)+'</button></div>'
      + '</div></div>';

    app.innerHTML = html;

    document.getElementById("btn-dl-mine").addEventListener("click", function(){ downloadJson([sub], sub.studentName); });
    var dlAllBtn = document.getElementById("btn-dl-all");
    if(dlAllBtn) dlAllBtn.addEventListener("click", function(){ downloadJson(loadSubmissions(), "Класс_" + allSubs.length + "уч"); });
    document.getElementById("btn-dl-csv").addEventListener("click", function(){ downloadCsv(allSubs.length > 1 ? allSubs : [sub]); });
    document.getElementById("btn-copy-json").addEventListener("click", function(){
      var txt = JSON.stringify(makeBundle([sub]));
      if(navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(txt).then(function(){ showToast(T.copied); });
      } else {
        var ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta);
        ta.select(); document.execCommand("copy"); ta.remove(); showToast(T.copied);
      }
    });
    document.getElementById("btn-next-student").addEventListener("click", function(){
      state.phase = "start";
      state.studentName = "";
      state.submission = null;
      render();
    });
  }

  // Restore active draft if interrupted mid-work
  try{
    var d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    if(d && d.studentName && Array.isArray(d.answers) && d.answers.length === TASKS.length){
      state.studentName = d.studentName;
      state.className = d.className || WORK.className || "";
      state.current = Math.min(Math.max(0, d.current|0), Math.max(0, TASKS.length-1));
      state.answers = d.answers;
      state.checked = Array.isArray(d.checked) && d.checked.length === TASKS.length ? d.checked : TASKS.map(function(){return null;});
      state.hintsUsed = Array.isArray(d.hintsUsed) && d.hintsUsed.length === TASKS.length ? d.hintsUsed : TASKS.map(function(){return false;});
      state.startedAt = d.startedAt || Date.now();
      state.phase = "work";
      render();
      startWorkTimer();
      return;
    }
  }catch(e){}
  render();
})();
`;
