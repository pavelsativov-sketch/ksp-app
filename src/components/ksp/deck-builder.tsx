"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Check, Download, Image as ImageIcon, Loader2, Play, Plus, Presentation, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DECK_PALETTES,
  DECK_THEMES,
  SLIDE_FIELDS,
  SLIDE_KINDS,
  slideKindLabel,
  type DeckSlide,
  type DeckTheme,
  type SlideKind,
} from "@/lib/materials/deck-types";
import { fetchPlanMaterial, savePlanMaterialClient } from "@/lib/materials/plan-material-client";
import { useUiLocale } from "@/components/i18n/use-ui-locale";
import { fill } from "@/lib/i18n/dictionaries";
import { hex, SlideView } from "./deck-slide-view";
import { SlideForm } from "./deck-slide-form";
import { SlidePresenter } from "./deck-slide-presenter";
import { DeckPresentonOption } from "./deck-presenton-option";
import s from "./deck-builder.module.css";

const THEME_LABELS: Record<DeckTheme, { ru: string; kk: string }> = {
  network: { ru: "Сеть", kk: "Желі" },
  lavender: { ru: "Лаванда", kk: "Лаванда" },
  ocean: { ru: "Океан", kk: "Мұхит" },
  sunset: { ru: "Закат", kk: "Күн батуы" },
};
const MAX_LOCAL_DRAFT_BYTES = 1_500_000;
const MAX_DECK_AI_IMAGES = 6;

const lines = (text: string) => text.split("\n").map((line) => line.trim()).filter(Boolean);

function loadDraft(key: string): { slides: DeckSlide[]; theme: DeckTheme } | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function saveDraft(key: string, draft: { slides: DeckSlide[]; theme: DeckTheme }) {
  try {
    const raw = JSON.stringify(draft);
    if (raw.length <= MAX_LOCAL_DRAFT_BYTES) {
      localStorage.setItem(key, raw);
      return;
    }
    // Если слайды с картинками превышают лимит localStorage, кэшируем в браузере структуру,
    // а полные картинки надёжно сохраняются на сервере в plan_materials.
    const light = {
      theme: draft.theme,
      slides: draft.slides.map((sl) => ({ ...sl, imageDataUri: "" })),
    };
    localStorage.setItem(key, JSON.stringify(light));
  } catch {
    // Черновик в браузере необязателен: презентацию можно собрать и без него.
  }
}

function makeSlideId(): string {
  return `n${Math.random().toString(36).slice(2, 9)}`;
}

function clean(slide: DeckSlide): DeckSlide {
  return {
    ...slide,
    steps: lines(slide.steps.join("\n")),
    points: lines(slide.points.join("\n")),
    options: slide.options.map((option) => option.trim()).filter(Boolean),
    imageDataUri: slide.imageDataUri ?? "",
  };
}

/** Конструктор: ИИ разбирает КСП и предлагает слайды, учитель правит, затем собирается PowerPoint. */
export function DeckBuilder({ planId, topic, presentonEnabled = false }: {
  planId: string;
  topic: string;
  /** Ключ Presenton настроен на сервере: показываем необязательную дизайнерскую тему. */
  presentonEnabled?: boolean;
}) {
  const { locale, t } = useUiLocale();
  const isKk = locale === "kk";
  const d = t.lessonPlan.deck;
  const key = `deck:${planId}`;
  const [slides, setSlides] = useState<DeckSlide[]>([]);
  const [theme, setTheme] = useState<DeckTheme>("network");
  const [selected, setSelected] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [building, setBuilding] = useState(false);
  const [buildingHtml, setBuildingHtml] = useState(false);
  const [presentonBusy, setPresentonBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [newKind, setNewKind] = useState<SlideKind>("list");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [generatingSlideId, setGeneratingSlideId] = useState<string | null>(null);
  const [batchImgProgress, setBatchImgProgress] = useState<string | null>(null);
  const [imageProviders, setImageProviders] = useState<Record<string, string>>({});
  const [presenting, setPresenting] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slidesRef = useRef<DeckSlide[]>(slides);
  useEffect(() => { slidesRef.current = slides; }, [slides]);

  // Черновик живёт в браузере и на сервере: подгружаем асинхронно после монтирования
  // и дотягиваем серверные картинки, если localStorage хранил облегчённую копию.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      const draft = loadDraft(key);
      if (draft?.slides?.length && !cancelled) {
        setSlides(draft.slides);
        setTheme(draft.theme);
      }
      const saved = await fetchPlanMaterial<{ slides?: DeckSlide[]; theme?: DeckTheme }>(planId, "deck");
      if (cancelled || !saved?.slides?.length) return;
      if (!draft?.slides?.length) {
        setSlides(saved.slides);
        if (saved.theme) setTheme(saved.theme);
        return;
      }
      const savedImgById = new Map(
        saved.slides
          .filter((sl) => Boolean(sl.imageDataUri))
          .map((sl) => [sl.id, sl.imageDataUri!]),
      );
      if (savedImgById.size > 0) {
        setSlides((prev) =>
          prev.map((sl) => (!sl.imageDataUri && savedImgById.has(sl.id) ? { ...sl, imageDataUri: savedImgById.get(sl.id)! } : sl)),
        );
      }
    })();
    return () => {
      cancelled = true;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [key, planId]);

  function scheduleServerSave(nextSlides: DeckSlide[], nextTheme: DeckTheme) {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    setSaveState("saving");
    saveTimerRef.current = setTimeout(() => {
      void savePlanMaterialClient(planId, "deck", {
        title: fill(d.materialTitle, { topic }),
        stage: "middle",
        payload: { slides: nextSlides.map(clean), theme: nextTheme },
      }).then((ok) => {
        setSaveState(ok ? "saved" : "idle");
      });
    }, 800);
  }

  function update(next: DeckSlide[], nextTheme = theme) {
    setSlides(next);
    saveDraft(key, { slides: next, theme: nextTheme });
    scheduleServerSave(next, nextTheme);
  }

  async function requestImageForSlide(target: DeckSlide): Promise<boolean> {
    const promptText = target.imagePrompt.trim() || target.title.trim() || topic;
    setGeneratingSlideId(target.id);
    setError("");
    try {
      const res = await fetch("/api/ai/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: promptText, topic }),
      });
      const data = (await res.json().catch(() => ({}))) as { image?: string; provider?: string; error?: string };
      if (!res.ok || !data.image) {
        throw new Error(data.error ?? (isKk ? "Сурет жасау мүмкін болмады" : "Не удалось сгенерировать картинку"));
      }
      const updated = slidesRef.current.map((sl) =>
        sl.id === target.id
          ? { ...sl, imagePrompt: sl.imagePrompt || promptText, imageDataUri: data.image! }
          : sl,
      );
      update(updated);
      if (data.provider) {
        setImageProviders((prev) => ({ ...prev, [target.id]: data.provider! }));
      }
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : (isKk ? "Сурет қатесі" : "Ошибка генерации картинки"));
      return false;
    } finally {
      setGeneratingSlideId(null);
    }
  }

  async function generateAllImages() {
    const targets = slidesRef.current
      .filter((sl) => SLIDE_FIELDS[sl.kind].includes("imagePrompt") && sl.imagePrompt.trim() && !sl.imageDataUri)
      .slice(0, MAX_DECK_AI_IMAGES);
    if (targets.length === 0) {
      setMessage(
        isKk
          ? "Сурет сипаттамасы бар барлық слайдта сурет дайын (немесе сипаттама қосыңыз)."
          : "Для всех слайдов с описанием картинки уже готовы (или добавьте описание в правой панели).",
      );
      return;
    }
    setError("");
    setMessage("");
    let okCount = 0;
    for (let i = 0; i < targets.length; i += 1) {
      setBatchImgProgress(`${i + 1}/${targets.length}`);
      const ok = await requestImageForSlide(targets[i]!);
      if (ok) okCount += 1;
    }
    setBatchImgProgress(null);
    setMessage(
      isKk
        ? `Дайын иллюстрациялар: ${okCount} / ${targets.length}. Олар көрсетілімде де, PowerPoint файлында да сақталады.`
        : `Готово иллюстраций: ${okCount} из ${targets.length}. Они сразу видны на доске и встроятся в PowerPoint.`,
    );
  }

  async function analyze() {
    setAnalyzing(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/materials/deck", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId }) });
      const data = (await res.json().catch(() => ({}))) as { slides?: DeckSlide[]; fromAi?: boolean; error?: string };
      if (!res.ok || !data.slides) throw new Error(data.error ?? d.planParseFailed);
      update(data.slides);
      setSelected(0);
      if (!data.fromAi) setMessage(d.aiFallback);
    } catch (e) {
      setError(e instanceof Error ? e.message : d.genericError);
    } finally {
      setAnalyzing(false);
    }
  }

  async function build() {
    setBuilding(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/materials/deck/build", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId, theme, slides: slides.map(clean) }) });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? d.buildFailed);
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `${fill(d.fileName, { topic })}.pptx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      const [created, wanted] = (res.headers.get("X-Deck-Images") ?? "0/0").split("/").map(Number);
      setMessage(wanted && created !== wanted ? fill(d.builtPartial, { created, wanted }) : d.built);
    } catch (e) {
      setError(e instanceof Error ? e.message : d.genericError);
    } finally {
      setBuilding(false);
    }
  }

  async function buildOfflineHtml() {
    setBuildingHtml(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/offline/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "deck",
          title: topic,
          theme,
          language: isKk ? "kk" : "ru",
          slides: slides.map(clean),
        }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error ?? (isKk ? "HTML презентациясын жасау мүмкін болмады" : "Не удалось собрать офлайн HTML"));
      }
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `${fill(d.fileName, { topic })} (offline).html`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setMessage(
        isKk
          ? "Офлайн HTML презентациясы жүктелді. Кез келген браузерде интернетсіз және PowerPoint-сыз ашылады."
          : "Офлайн-презентация (.html) скачана. Открывается двойным кликом в любом браузере без интернета и PowerPoint.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : d.genericError);
    } finally {
      setBuildingHtml(false);
    }
  }

  const current = slides[Math.min(selected, slides.length - 1)];

  function patch(change: Partial<DeckSlide>) {
    if (!current) return;
    update(slides.map((slide) => (slide.id === current.id ? { ...slide, ...change } : slide)));
  }

  function move(delta: number) {
    const target = selected + delta;
    if (!current || target < 0 || target >= slides.length) return;
    const next = [...slides];
    next.splice(selected, 1);
    next.splice(target, 0, current);
    update(next);
    setSelected(target);
  }

  function remove() {
    if (slides.length <= 1) return;
    update(slides.filter((_, i) => i !== selected));
    setSelected(Math.max(0, selected - 1));
  }

  function add() {
    const slide: DeckSlide = {
      id: makeSlideId(),
      kind: newKind,
      title: slideKindLabel(newKind, isKk ? "kk" : "ru"),
      lead: "",
      steps: [],
      points: [],
      takeaway: "",
      options: [],
      correctIndex: null,
      notes: "",
      imagePrompt: "",
      imageDataUri: "",
    };
    const next = [...slides];
    next.splice(selected + 1, 0, slide);
    update(next);
    setSelected(selected + 1);
  }

  const missingImagesCount = slides.filter(
    (sl) => SLIDE_FIELDS[sl.kind].includes("imagePrompt") && sl.imagePrompt.trim() && !sl.imageDataUri,
  ).length;
  const anyBusy = analyzing || building || buildingHtml || presentonBusy || Boolean(batchImgProgress);

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <h1>{isKk ? "Презентация конструкторы" : "Конструктор презентации"}</h1>
          <p>{topic}</p>
        </div>
        <Link className={s.back} href={`/plans/${planId}#materials`}>
          {isKk ? "Сабаққа оралу" : "Вернуться к уроку"}
        </Link>
      </header>

      {slides.length === 0 ? (
        <section className={s.start}>
          <div className={s.startSteps}>
            <div className={s.startStep}>
              <b>{isKk ? "1. ҚМЖ талдауы" : "1. Анализ КСП"}</b>
              {isKk
                ? "ЖИ мақсаттарды, сабақ барысын және тапсырмаларды оқып, слайдтар ұсынады."
                : "ИИ читает цели, ход урока и задания и предлагает слайды."}
            </div>
            <div className={s.startStep}>
              <b>{isKk ? "2. Конструктор" : "2. Конструктор"}</b>
              {isKk
                ? "Мәтінді, макеттерді және слайдтар ретін өзіңізге ыңғайлап өзгертесіз."
                : "Вы меняете текст, макеты и порядок, выбираете тему."}
            </div>
            <div className={s.startStep}>
              <b>3. PowerPoint</b>
              {isKk
                ? "Суреттері, ауысулары және анимациясы бар дайын .pptx файлы."
                : "Файл с картинками, переходами и появлением элементов."}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={analyze} disabled={analyzing || presentonBusy}>
              {analyzing ? (
                <>
                  <Loader2 className="animate-spin" />{" "}
                  {isKk ? "Жоспар талдануда…" : "Разбираем план…"}
                </>
              ) : (
                <>
                  <Sparkles />{" "}
                  {isKk ? "ҚМЖ негізінде слайдтар ұсыну (Конструктор)" : "Разобрать план и править слайды вручную"}
                </>
              )}
            </Button>
          </div>

          {presentonEnabled && (
            <DeckPresentonOption
              planId={planId}
              topic={topic}
              slides={slides.map(clean)}
              disabled={anyBusy}
              onBusyChange={setPresentonBusy}
              onResult={(result) => { setMessage(result.message ?? ""); setError(result.error ?? ""); }}
            />
          )}
          {message && <p role="status" className={s.note}>{message}</p>}
          {error && <p role="alert" className={s.error}>{error}</p>}
        </section>
      ) : (
        <>
          <div className={s.toolbar}>
            <div className={s.themes} role="radiogroup" aria-label={isKk ? "Безендіру тақырыбы" : "Тема презентации"}>
              {isKk ? "Безендіру:" : "Тема:"}
              {DECK_THEMES.map((name) => (
                <button key={name} type="button" role="radio" aria-checked={theme === name} className={`${s.theme} ${theme === name ? s.themeOn : ""}`} onClick={() => { setTheme(name); saveDraft(key, { slides, theme: name }); scheduleServerSave(slides, name); }}>
                  <span className={s.swatch} style={{ background: hex(DECK_PALETTES[name].accent) }} />{THEME_LABELS[name][isKk ? "kk" : "ru"]}
                </button>
              ))}
            </div>
            {saveState !== "idle" && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                {saveState === "saving" ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" />
                    {isKk ? "Сақталуда…" : "Сохранение черновика…"}
                  </>
                ) : (
                  <>
                    <Check className="size-3.5 text-emerald-600" />
                    {isKk ? "Жоба сақталды" : "Черновик сохранён"}
                  </>
                )}
              </span>
            )}
            <Button variant="outline" onClick={() => setPresenting(true)} disabled={slides.length === 0}>
              <Play className="size-4" /> {isKk ? "Тақтада көрсету" : "Показать на доске"}
            </Button>
            {missingImagesCount > 0 && (
              <Button variant="outline" onClick={() => void generateAllImages()} disabled={anyBusy || Boolean(generatingSlideId)}>
                {batchImgProgress ? (
                  <><Loader2 className="animate-spin" /> {isKk ? `Суреттер ${batchImgProgress}` : `Картинки ${batchImgProgress}`}</>
                ) : (
                  <><ImageIcon className="size-4" /> {isKk ? `Барлық суреттерді салу (${Math.min(missingImagesCount, MAX_DECK_AI_IMAGES)})` : `Картинки ИИ (${Math.min(missingImagesCount, MAX_DECK_AI_IMAGES)})`}</>
                )}
              </Button>
            )}
            <Button variant="outline" onClick={analyze} disabled={anyBusy}>{analyzing ? <Loader2 className="animate-spin" /> : <Sparkles />} {isKk ? "Жоспардан қайта жинау" : "Заново из плана"}</Button>
            <Button variant="outline" onClick={() => void buildOfflineHtml()} disabled={anyBusy}>
              {buildingHtml ? <><Loader2 className="animate-spin" /> HTML…</> : <><Download className="size-4" /> {isKk ? "Офлайн (.html)" : "Офлайн (.html)"}</>}
            </Button>
            <Button onClick={build} disabled={anyBusy}>{building ? <><Loader2 className="animate-spin" /> {isKk ? "Жиналуда…" : "Собираем…"}</> : <><Presentation /> {isKk ? "Презентацияны жүктеу (.pptx)" : "Создать презентацию"}</>}</Button>
          </div>
          {message && <p role="status" className={s.note}>{message}</p>}
          {error && <p role="alert" className={s.error}>{error}</p>}
          {presentonEnabled && (
            <DeckPresentonOption
              planId={planId}
              topic={topic}
              slides={slides.map(clean)}
              disabled={anyBusy}
              onBusyChange={setPresentonBusy}
              onResult={(result) => { setMessage(result.message ?? ""); setError(result.error ?? ""); }}
            />
          )}

          <div className={s.workspace}>
            <nav className={s.rail} aria-label={isKk ? "Слайдтар" : "Слайды"}>
              {slides.map((slide, i) => (
                <button key={slide.id} type="button" aria-current={i === selected} className={`${s.thumb} ${i === selected ? s.thumbOn : ""}`} onClick={() => setSelected(i)}>
                  <SlideView slide={slide} theme={theme} isKk={isKk} />
                  <span className={s.thumbLabel}>{i + 1}. {slideKindLabel(slide.kind, isKk ? "kk" : "ru")}</span>
                </button>
              ))}
              <div className={s.addRow}>
                <select className={s.select} aria-label={isKk ? "Жаңа слайд макеті" : "Макет нового слайда"} value={newKind} onChange={(e) => setNewKind(e.target.value as SlideKind)}>
                  {SLIDE_KINDS.map((kind) => <option key={kind} value={kind}>{slideKindLabel(kind, isKk ? "kk" : "ru")}</option>)}
                </select>
                <Button variant="outline" size="icon" onClick={add} aria-label={isKk ? "Слайд қосу" : "Добавить слайд"}><Plus /></Button>
              </div>
            </nav>
            {current && (
              <>
                <section className={s.stage} aria-label={isKk ? "Слайдты алдын ала қарау" : "Предпросмотр слайда"}>
                  <div key={`${current.id}:${theme}`}><SlideView slide={current} theme={theme} play isKk={isKk} /></div>
                  <div className={s.stageTools}>
                    <span>
                      {isKk
                        ? `${selected + 1} / ${slides.length} слайд. «Тақтада көрсету» батырмасы арқылы проекторда бірден ашуға болады.`
                        : `Слайд ${selected + 1} из ${slides.length}. Можно сразу показать на интерактивной доске или скачать в PowerPoint.`}
                    </span>
                    <span style={{ display: "flex", gap: 6 }}>
                      <Button variant="outline" size="icon" onClick={() => setPresenting(true)} aria-label={isKk ? "Осы слайдтан көрсету" : "Показать с этого слайда"} title={isKk ? "Тақтада көрсету" : "Показать на доске"}><Play className="size-4" /></Button>
                      <Button variant="outline" size="icon" onClick={() => move(-1)} disabled={selected === 0} aria-label={isKk ? "Слайдты жоғары көтеру" : "Поднять слайд"}><ArrowUp /></Button>
                      <Button variant="outline" size="icon" onClick={() => move(1)} disabled={selected === slides.length - 1} aria-label={isKk ? "Слайдты төмен түсіру" : "Опустить слайд"}><ArrowDown /></Button>
                      <Button variant="outline" size="icon" onClick={remove} disabled={slides.length <= 1} aria-label={isKk ? "Слайдты өшіру" : "Удалить слайд"}><Trash2 /></Button>
                    </span>
                  </div>
                </section>
                <SlideForm
                  slide={current}
                  isKk={isKk}
                  generatingImage={generatingSlideId === current.id}
                  imageProvider={imageProviders[current.id]}
                  onGenerateImage={() => void requestImageForSlide(current)}
                  onChange={patch}
                />
              </>
            )}
          </div>
          {presenting && slides.length > 0 && (
            <SlidePresenter
              slides={slides}
              theme={theme}
              initialIndex={selected}
              isKk={isKk}
              onClose={(lastIdx) => {
                setSelected(lastIdx);
                setPresenting(false);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
