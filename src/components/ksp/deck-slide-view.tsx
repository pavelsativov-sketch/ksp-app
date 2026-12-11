"use client";

import { MathText } from "@/lib/math/render-math";
import {
  DECK_PALETTES,
  descriptorPoints,
  parseBranch,
  splitThesis,
  type DeckSlide,
  type DeckTheme,
} from "@/lib/materials/deck-types";
import s from "./deck-builder.module.css";

export const hex = (color: string) => `#${color}`;

function SlidePicture({ slide, isKk, className }: { slide: DeckSlide; isKk: boolean; className?: string }) {
  if (slide.imageDataUri) {
    return (
      <div className={`${s.picture} ${s.pictureHasImg} ${className ?? ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={slide.imageDataUri} alt={slide.title} className={s.pictureImg} />
      </div>
    );
  }
  if (!slide.imagePrompt) return null;
  return (
    <div className={`${s.picture} ${className ?? ""}`}>
      {isKk ? "ЖИ суреті" : "Картинка ИИ"}: {slide.imagePrompt}
    </div>
  );
}

/** Похожий на итоговый слайд показ: размеры в долях ширины, поэтому годится и для миниатюры. */
export function SlideView({
  slide,
  theme,
  play = false,
  isKk = false,
  interactiveQuiz = false,
  quizRevealed = true,
  onRevealQuiz,
}: {
  slide: DeckSlide;
  theme: DeckTheme;
  play?: boolean;
  isKk?: boolean;
  interactiveQuiz?: boolean;
  quizRevealed?: boolean;
  onRevealQuiz?: () => void;
}) {
  const p = DECK_PALETTES[theme];
  const tone = (i: number) => hex(p.tones[i % p.tones.length]!);
  const light = { background: hex(p.soft), color: hex(p.ink) };
  const title = <div className={s.sTitle}><MathText text={slide.title} /></div>;
  const centerTitle = <div className={`${s.sTitle} ${s.center}`}><MathText text={slide.title} /></div>;
  const band = slide.takeaway ? <div className={s.band} style={{ background: hex(p.band) }}><MathText text={slide.takeaway} /></div> : null;
  const hasPic = Boolean(slide.imageDataUri || slide.imagePrompt);
  const picture = hasPic ? <SlidePicture slide={slide} isKk={isKk} /> : null;
  let body;
  switch (slide.kind) {
    case "title":
      body = hasPic ? (
        <div className={s.titleSplit}>
          <div className={s.grow} style={{ justifyContent: "center" }}>
            <div className={s.sTitle} style={{ fontSize: "4.8cqw" }}><MathText text={slide.title} /></div>
            <div className={s.sLead} style={{ color: hex(p.accent), fontWeight: 700, fontSize: "2.8cqw" }}><MathText text={slide.lead} /></div>
          </div>
          <div className={s.titleImageWrap}>
            <SlidePicture slide={slide} isKk={isKk} />
          </div>
        </div>
      ) : (
        <div className={s.grow} style={{ justifyContent: "center", alignItems: "center", textAlign: "center", gap: "2cqw" }}>
          <div style={{ width: "8cqw", height: "0.7cqw", borderRadius: "99px", background: hex(p.accent) }} />
          <div className={s.sTitle} style={{ fontSize: "5.2cqw", maxWidth: "88%" }}><MathText text={slide.title} /></div>
          {slide.lead && <div className={s.sLead} style={{ color: hex(p.accent), fontWeight: 700, fontSize: "2.7cqw", maxWidth: "80%" }}><MathText text={slide.lead} /></div>}
        </div>
      );
      break;
    case "mood":
      body = hasPic ? (
        <>{centerTitle}<div className={s.split}><div className={s.grid2}>{slide.points.map((point, i) => <div key={i} className={s.box} style={{ background: tone(i) }}><MathText text={point} /></div>)}</div>{picture}</div></>
      ) : (
        <>{centerTitle}<div className={s.grid2}>{slide.points.map((point, i) => <div key={i} className={s.box} style={{ background: tone(i) }}><MathText text={point} /></div>)}</div></>
      );
      break;
    case "guess":
      body = <>{centerTitle}{picture}<div className={s.row}>{slide.points.map((point, i) => <div key={i} className={`${s.box} ${s.boxLight}`} style={light}><MathText text={point} /></div>)}</div></>;
      break;
    case "goals":
      body = <>{title}<div className={s.grow}>{slide.points.map((point, i) => <div key={i} className={s.row}><div className={s.box} style={{ flex: "0 0 7cqw", background: tone(i) }}>{i + 1}</div><div className={`${s.box} ${s.boxLight}`} style={light}><MathText text={point} /></div></div>)}</div></>;
      break;
    case "flow":
      body = <>{title}<div className={s.sLead} style={{ color: hex(p.muted) }}><MathText text={slide.lead} /></div>
        <div className={s.row}>{slide.steps.flatMap((step, i) => [<div key={i} className={`${s.box} ${s.tall}`} style={{ background: tone(i) }}><MathText text={step} /></div>, i < slide.steps.length - 1 ? <span key={`a${i}`} className={s.arrow} style={{ color: hex(p.accent) }}>➜</span> : null])}</div>
        <div className={s.row} style={{ flex: 1, alignItems: "stretch" }}>{slide.points.map((point, i) => <div key={i} className={`${s.box} ${s.boxLight}`} style={{ background: "#fff", color: hex(p.ink), border: `1px solid ${tone(i)}` }}><MathText text={point} /></div>)}</div></>;
      break;
    case "list":
      body = <>{title}<div className={s.split} style={{ paddingBottom: slide.takeaway ? "7cqw" : 0 }}><div className={s.grow} style={{ justifyContent: "space-around" }}>{slide.points.map((point, i) => <div key={i} className={s.bullet}>•  <MathText text={point} /></div>)}</div>{picture}</div>{band}</>;
      break;
    case "cards":
      body = <>{title}<div className={slide.points.length <= 4 ? s.grid2 : s.grid3} style={{ marginBottom: slide.takeaway ? "7cqw" : 0 }}>{slide.points.map((point, i) => <div key={i} className={s.box} style={{ background: tone(i), fontSize: "2.5cqw" }}><MathText text={point} /></div>)}</div>{band}</>;
      break;
    case "question":
      body = <><div className={s.bubble} style={{ background: hex(p.accent) }}><MathText text={slide.title} /></div><div className={s.row} style={{ flex: 1, alignItems: "stretch" }}>{slide.points.map((point, i) => <div key={i} className={`${s.box} ${s.boxLight}`} style={light}><MathText text={point} /></div>)}</div></>;
      break;
    case "quiz":
      body = (
        <>
          {title}
          <div className={s.grid2}>
            {slide.options.map((option, i) => {
              const isCorrect = i === slide.correctIndex;
              const showCorrect = quizRevealed && isCorrect;
              const borderStyle = showCorrect ? `0.5cqw solid #2fa45f` : `0.4cqw solid ${tone(i)}`;
              const bgStyle = showCorrect ? "#dcfce7" : light.background;
              if (interactiveQuiz) {
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={onRevealQuiz}
                    className={`${s.box} ${s.boxLight} ${s.quizBtn}`}
                    style={{ background: bgStyle, color: light.color, border: borderStyle, fontSize: "2.6cqw" }}
                  >
                    <span>
                      {showCorrect ? "✓ " : ""}
                      {"АБВГ"[i]}. <MathText text={option} />
                    </span>
                  </button>
                );
              }
              return (
                <div
                  key={i}
                  className={`${s.box} ${s.boxLight}`}
                  style={{ background: bgStyle, color: light.color, border: borderStyle, fontSize: "2.6cqw" }}
                >
                  {"АБВГ"[i]}. <MathText text={option} />
                </div>
              );
            })}
          </div>
          {interactiveQuiz && !quizRevealed && (
            <div className={s.center} style={{ fontSize: "1.8cqw", color: hex(p.muted), fontWeight: 600 }}>
              {isKk ? "Дұрыс жауапты көрсету үшін нұсқаны басыңыз немесе Бос орын (Space) пернесін басыңыз" : "Нажмите на вариант или Пробел, чтобы показать правильный ответ"}
            </div>
          )}
        </>
      );
      break;
    case "activity":
      body = <>{centerTitle}<div className={`${s.sLead} ${s.center}`} style={{ color: hex(p.accent), fontWeight: 700 }}><MathText text={slide.lead} /></div><div className={s.grow}>{slide.points.map((point, i) => <div key={i} className={s.box} style={{ background: tone(i), textAlign: "left", placeItems: "center start" }}>{i + 1}. <MathText text={point} /></div>)}</div></>;
      break;
    case "reflection":
      body = <>{centerTitle}<div className={s.grid3}>{slide.points.slice(0, 3).map((point, i) => <div key={i} className={s.center} style={{ fontSize: "2.6cqw", fontWeight: 700 }}><div className={s.light} style={{ background: ["#35b34a", "#2f7bf0", "#e5352d"][i] }} /><MathText text={point} /></div>)}</div></>;
      break;
    case "homework":
      body = <>{centerTitle}<div className={s.grow}>{slide.points.map((point, i) => <div key={i} className={`${s.box} ${s.boxLight}`} style={light}><MathText text={point} /></div>)}</div></>;
      break;
    case "review":
      body = hasPic ? (
        <>{centerTitle}<div className={s.split}><div className={s.grow}>{slide.points.map((point, i) => <div key={i} className={s.row}><div className={s.box} style={{ flex: "0 0 7cqw", background: tone(i) }}>?</div><div className={`${s.box} ${s.boxLight}`} style={light}><MathText text={point} /></div></div>)}</div>{picture}</div></>
      ) : (
        <>{centerTitle}<div className={s.grow}>{slide.points.map((point, i) => <div key={i} className={s.row}><div className={s.box} style={{ flex: "0 0 7cqw", background: tone(i) }}>?</div><div className={`${s.box} ${s.boxLight}`} style={light}><MathText text={point} /></div></div>)}</div></>
      );
      break;
    case "infographic": {
      const [main, accent] = splitThesis(slide.title);
      body = <>
        <div className={`${s.sTitle} ${s.center}`} style={{ background: "#fff", border: `0.2cqw solid ${hex(p.net)}`, borderRadius: "2.2cqw", padding: "0.9cqw 2cqw" }}><MathText text={main} /><span style={{ color: hex(p.accent) }}><MathText text={accent} /></span></div>
        {slide.lead && <div className={s.center} style={{ alignSelf: "center", padding: "0.6cqw 2.6cqw", fontSize: "2.3cqw", fontWeight: 800, color: hex(p.accent), border: `0.22cqw solid ${hex(p.accent)}`, borderRadius: "1.4cqw", background: "#fff" }}><MathText text={slide.lead} /></div>}
        <div className={s.row} style={{ flex: 1, alignItems: "stretch" }}>{slide.points.slice(0, 5).map(parseBranch).map((branch, i) => (
          <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", gap: "0.5cqw", minWidth: 0 }}>
            <div className={s.box} style={{ flex: "none", minHeight: "6.8cqw", background: tone(i), fontSize: "1.65cqw" }}><MathText text={branch.head} /></div>
            <div className={`${s.box} ${s.boxLight}`} style={{ flex: 1, background: "#fff", color: hex(p.ink), border: `0.2cqw solid ${tone(i)}`, display: "flex", flexDirection: "column", justifyContent: "center", gap: "0.4cqw", fontSize: "1.55cqw" }}>{branch.icon && <span style={{ fontSize: "3.4cqw", lineHeight: 1 }}>{branch.icon}</span>}<span><MathText text={branch.caption} /></span></div>
          </div>
        ))}</div>
        {slide.takeaway && <div className={s.center} style={{ padding: "1cqw 2cqw", fontSize: "1.9cqw", fontWeight: 700, borderRadius: "2cqw", background: hex(p.soft), border: `0.2cqw solid ${hex(p.accent)}` }}>💡 <MathText text={slide.takeaway} /></div>}
      </>;
      break;
    }
    case "groups":
      body = <>{centerTitle}{slide.lead && <div className={`${s.sLead} ${s.center}`} style={{ color: hex(p.accent), fontWeight: 700 }}><MathText text={slide.lead} /></div>}<div className={s.grid2}>{slide.points.slice(0, 4).map((point, i) => {
        const at = point.indexOf(":");
        return <div key={i} style={{ display: "flex", flexDirection: "column", gap: "0.4cqw", minHeight: 0 }}><div className={s.box} style={{ flex: "none", background: tone(i), justifyContent: "flex-start", textAlign: "left" }}>👥 {at > 0 ? <MathText text={point.slice(0, at)} /> : `${isKk ? "Топ" : "Группа"} ${i + 1}`}</div><div className={`${s.box} ${s.boxLight}`} style={{ background: "#fff", color: hex(p.ink), border: `0.2cqw solid ${tone(i)}`, textAlign: "left", placeItems: "center start" }}><MathText text={at > 0 ? point.slice(at + 1).trim() : point} /></div></div>;
      })}</div></>;
      break;
    case "assessment": {
      const rows = slide.points.map(descriptorPoints);
      const total = rows.reduce((sum, row) => sum + (row.points ?? 0), 0);
      body = <>{centerTitle}<div className={s.grow}>{rows.map((row, i) => <div key={i} className={s.row}><div className={`${s.box} ${s.boxLight}`} style={{ ...light, justifyContent: "flex-start", textAlign: "left", placeItems: "center start" }}><MathText text={row.text} /></div>{row.points !== null && <div className={s.box} style={{ flex: "0 0 10cqw", background: tone(i) }}>{row.points} {isKk ? "ұп." : "б."}</div>}</div>)}</div>{total > 0 && <div className={s.box} style={{ flex: "none", alignSelf: "flex-end", padding: "0.8cqw 2.5cqw", background: hex(p.accent) }}>{isKk ? "Барлығы" : "Итого"}: {total} {isKk ? "ұп." : "б."}</div>}</>;
      break;
    }
    case "thanks":
      body = <div className={s.grow} style={{ justifyContent: "center", color: "#fff" }}><div className={`${s.sTitle} ${s.center}`} style={{ fontSize: "6.4cqw" }}><MathText text={slide.title} /></div>{slide.lead && <div className={`${s.sLead} ${s.center}`} style={{ color: "rgba(255,255,255,0.9)" }}><MathText text={slide.lead} /></div>}</div>;
      break;
  }
  const background = slide.kind === "title" ? hex(p.soft) : slide.kind === "thanks" ? hex(p.accent) : "#fff";
  return <div className={s.slide} style={{ background, color: hex(p.ink) }}><div className={`${s.inner} ${play ? s.play : ""}`}>{body}</div></div>;
}
