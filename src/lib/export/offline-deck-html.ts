/**
 * Self-contained offline HTML presentation player.
 *
 * Works via double-click (`file://`) with zero external dependencies.
 * Supports all 17 slide kinds, themes, embedded data-URI images, built-in math
 * rendering, keyboard controls (Arrows / Space / F / N / B), speaker notes,
 * blackout screen, timer, and interactive click-to-reveal quizzes.
 */

import {
  DECK_PALETTES,
  type DeckSlide,
  type DeckTheme,
} from "@/lib/materials/deck-types";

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

export function buildOfflineDeckHtml(input: {
  title: string;
  theme: DeckTheme;
  slides: DeckSlide[];
  language?: "ru" | "kk";
  watermark?: boolean;
}): string {
  const lang = input.language === "kk" ? "kk" : "ru";
  const palette = DECK_PALETTES[input.theme] ?? DECK_PALETTES.network;
  const payload = {
    title: input.title,
    theme: input.theme,
    palette,
    lang,
    slides: input.slides,
    watermark: Boolean(input.watermark),
  };

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(input.title)} — ${lang === "kk" ? "Презентация" : "Презентация"}</title>
<style>${DECK_HTML_CSS}</style>
</head>
<body>
<div class="presenter" id="presenter">
  <div class="stage" id="stage">
    <div class="frame" id="frame"></div>
  </div>
  <div class="notes" id="notes" hidden></div>
  <div class="hud">
    <div class="hud-group">
      <button type="button" class="hud-btn" id="btn-prev" aria-label="Previous">←</button>
      <span class="counter" id="counter">1 / 1</span>
      <button type="button" class="hud-btn" id="btn-next" aria-label="Next">→</button>
    </div>
    <div class="dots" id="dots"></div>
    <div class="hud-group">
      <button type="button" class="hud-btn" id="btn-timer" title="Timer">⏱ 00:00</button>
      <button type="button" class="hud-btn" id="btn-notes" title="N">📝 ${lang === "kk" ? "Жазбалар" : "Заметки"}</button>
      <button type="button" class="hud-btn" id="btn-black" title="B">⬛ ${lang === "kk" ? "Қара экран" : "Затемнить"}</button>
      <button type="button" class="hud-btn" id="btn-fs" title="F">⛶ ${lang === "kk" ? "Толық экран" : "Весь экран"}</button>
    </div>
  </div>
</div>
<script>window.__MEKTY_DECK__ = ${jsonSafe(payload)};</script>
<script>${DECK_HTML_JS}</script>
</body>
</html>`;
}

const DECK_HTML_CSS = `
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0;height:100%;overflow:hidden;background:#0b0d17;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif}
.presenter{height:100vh;display:flex;flex-direction:column}
.stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:18px 24px;cursor:pointer}
.frame{width:min(100%,calc((100vh - 116px) * 16 / 9));max-width:1440px;aspect-ratio:16/9;position:relative;container-type:inline-size;border-radius:14px;overflow:hidden;background:#fff;box-shadow:0 24px 64px rgba(0,0,0,.55)}
.slide-inner{position:absolute;inset:0;display:flex;flex-direction:column;gap:2cqw;padding:3.8cqw 4.8cqw}
.s-title{font-size:3.6cqw;font-weight:800;line-height:1.18;letter-spacing:-.02em;overflow-wrap:anywhere}
.s-lead{font-size:2.1cqw;line-height:1.32;overflow-wrap:anywhere}
.center{text-align:center}
.grow{flex:1;min-height:0;display:flex;flex-direction:column;gap:1.3cqw}
.grid2{flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:1.4cqw;grid-auto-rows:1fr}
.grid3{flex:1;min-height:0;display:grid;grid-template-columns:repeat(3,1fr);gap:1.4cqw;grid-auto-rows:1fr}
.row{display:flex;gap:1.2cqw;align-items:center;min-height:0}
.split{flex:1;min-height:0;display:flex;gap:2.2cqw}
.box{flex:1;min-width:0;display:grid;place-items:center;padding:1.3cqw 1.6cqw;border-radius:1.4cqw;font-size:2cqw;font-weight:700;line-height:1.3;text-align:center;color:#fff;overflow:hidden;overflow-wrap:anywhere;word-break:break-word;box-shadow:0 .4cqw 1.2cqw rgba(15,23,42,.1)}
.box-light{font-weight:600;box-shadow:none}
.tall{min-height:12.5cqw;font-size:2.4cqw}
.arrow{flex:none;font-size:2.8cqw;font-weight:800}
.bullet{font-size:2.3cqw;line-height:1.4;overflow-wrap:anywhere}
.band{position:absolute;left:0;right:0;bottom:0;padding:1.6cqw 2.4cqw;font-size:2.4cqw;font-weight:800;text-align:center;color:#fff}
.pic{flex:1;min-height:0;border-radius:1.4cqw;overflow:hidden;background:#0f172a;display:grid;place-items:center}
.pic img{width:100%;height:100%;object-fit:cover;display:block}
.quiz-btn{all:unset;box-sizing:border-box;cursor:pointer;display:grid;place-items:center;padding:1.5cqw;border-radius:1.4cqw;font-size:2.5cqw;font-weight:700;text-align:center;transition:transform .15s}
.quiz-btn:hover{transform:translateY(-.25cqw)}
.bubble{display:grid;place-items:center;padding:3cqw;min-height:22cqw;font-size:3.8cqw;font-weight:800;text-align:center;color:#fff;border-radius:2.4cqw}
.light{width:14cqw;height:14cqw;margin:0 auto 1.2cqw;border-radius:50%;box-shadow:0 0 0 .5cqw #d4d6e4}
.blackout{width:100%;height:100%;display:grid;place-items:center;background:#05060c;color:rgba(255,255,255,.45);font-size:15px;padding:24px;text-align:center}
.notes{max-height:140px;overflow-y:auto;padding:10px 20px;background:rgba(30,41,59,.96);border-top:1px solid rgba(255,255,255,.12);font-size:14px;line-height:1.45;color:#e2e8f0}
.hud{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:10px 18px;background:rgba(15,23,42,.94);border-top:1px solid rgba(255,255,255,.1)}
.hud-group{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.hud-btn{padding:6px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.08);color:#f8fafc;font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.hud-btn:hover:not(:disabled){background:rgba(255,255,255,.18)}
.hud-btn.active{background:#5f30dc;border-color:#8b5cf6}
.hud-btn:disabled{opacity:.35;cursor:not-allowed}
.counter{font-weight:800;font-variant-numeric:tabular-nums;min-width:56px;text-align:center;font-size:14px}
.dots{display:flex;gap:6px;align-items:center;overflow-x:auto;max-width:44vw}
.dot{all:unset;cursor:pointer;height:10px;width:10px;border-radius:999px;background:rgba(255,255,255,.25);transition:all .2s}
.dot.on{width:26px;background:#a78bfa}
.wm-slide{position:absolute;left:2cqw;bottom:1cqw;font-size:1.2cqw;opacity:.55;font-weight:700}
.num-slide{position:absolute;right:2cqw;bottom:1cqw;font-size:1.3cqw;opacity:.65;font-weight:700}
.math-frac{display:inline-flex;flex-direction:column;align-items:center;vertical-align:-.35em;margin:0 2px;line-height:1.05}
.math-frac .num{border-bottom:1px solid currentColor;padding:0 2px;font-size:.85em}
.math-frac .den{padding:0 2px;font-size:.85em}
.math-inline{font-family:Georgia,serif;font-style:italic}
`;

const DECK_HTML_JS = `
(function(){
  "use strict";
  var D = window.__MEKTY_DECK__;
  var P = D.palette;
  var SLIDES = D.slides || [];
  var IS_KK = D.lang === "kk";
  var idx = 0, quizRevealed = false, showNotes = false, blackout = false, elapsed = 0, timerOn = true;

  var hex = function(c){ return "#" + c; };
  var tone = function(i){ return hex(P.tones[i % P.tones.length]); };
  var esc = function(s){ return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;"); };
  var SYM = {alpha:"α",beta:"β",gamma:"γ",delta:"δ",epsilon:"ε",theta:"θ",lambda:"λ",mu:"μ",pi:"π",rho:"ρ",sigma:"σ",phi:"φ",omega:"ω",Delta:"Δ",Omega:"Ω",cdot:"·",times:"×",div:"÷",pm:"±",leq:"≤",geq:"≥",neq:"≠",approx:"≈",infty:"∞",rightarrow:"→",to:"→",circ:"°",degree:"°"};
  function mathHtml(input){
    var s=String(input==null?"":input);
    if(s.indexOf("$")<0 && s.indexOf("\\\\(")<0) return esc(s);
    return s.replace(/\$\$([\s\S]+?)\$\$|\$([^\n$]+?)\$|\\\(([\s\S]+?)\\\)/g, function(_,a,b,c){
      var e=(a||b||c||"").trim();
      e=e.replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g,'<span class="math-frac"><span class="num">$1</span><span class="den">$2</span></span>');
      e=e.replace(/\\sqrt\{([^{}]+)\}/g,'√($1)');
      e=e.replace(/\\([A-Za-z]+)/g,function(__,cmd){ return SYM[cmd]||cmd; });
      e=e.replace(/\^\{([^{}]+)\}/g,'<sup>$1</sup>').replace(/\^([0-9n])/g,'<sup>$1</sup>');
      e=e.replace(/_\{([^{}]+)\}/g,'<sub>$1</sub>').replace(/_([0-9])/g,'<sub>$1</sub>');
      return '<span class="math-inline">'+e+'</span>';
    });
  }

  function parseBranch(point){
    var m = String(point||"").match(/^([\\u{1F300}-\\u{1FAFF}\\u2600-\\u27BF]\\uFE0F?)\\s*/u);
    var icon = m ? m[1] : "";
    var rest = m ? point.slice(m[0].length) : String(point||"");
    var sp = rest.search(/\\s*[:—–]\\s+/);
    if(sp < 0) return { icon: icon, head: rest.trim(), caption: "" };
    var sep = rest.slice(sp).match(/^\\s*[:—–]\\s+/)[0];
    return { icon: icon, head: rest.slice(0,sp).trim(), caption: rest.slice(sp+sep.length).trim() };
  }
  function descriptorPts(text){
    var m = String(text||"").match(/\\s*[—–(-]?\\s*(\\d+)\\s*(?:балл\\S*|б\\.?|ұпай)\\)?\\s*$/i);
    return m ? { text: text.slice(0,m.index).trim(), points: Number(m[1]) } : { text: String(text||"").trim(), points: null };
  }

  function renderSlideHtml(sl){
    var light = "background:"+hex(P.soft)+";color:"+hex(P.ink);
    var title = '<div class="s-title">'+mathHtml(sl.title)+'</div>';
    var cTitle = '<div class="s-title center">'+mathHtml(sl.title)+'</div>';
    var band = sl.takeaway ? '<div class="band" style="background:'+hex(P.band)+'">'+mathHtml(sl.takeaway)+'</div>' : '';
    var hasPic = Boolean(sl.imageDataUri);
    var pic = hasPic ? '<div class="pic"><img src="'+esc(sl.imageDataUri)+'" alt=""></div>' : '';
    var body = "";
    switch(sl.kind){
      case "title":
        body = hasPic
          ? '<div class="split" style="align-items:center"><div class="grow" style="justify-content:center"><div class="s-title" style="font-size:4.8cqw">'+mathHtml(sl.title)+'</div>'+(sl.lead?'<div class="s-lead" style="color:'+hex(P.accent)+';font-weight:700;font-size:2.7cqw">'+mathHtml(sl.lead)+'</div>':'')+'</div><div style="flex:0 0 38%;height:78%">'+pic+'</div></div>'
          : '<div class="grow" style="justify-content:center;align-items:center;text-align:center;gap:2cqw"><div style="width:8cqw;height:.7cqw;border-radius:99px;background:'+hex(P.accent)+'"></div><div class="s-title" style="font-size:5.2cqw;max-width:88%">'+mathHtml(sl.title)+'</div>'+(sl.lead?'<div class="s-lead" style="color:'+hex(P.accent)+';font-weight:700;font-size:2.7cqw;max-width:80%">'+mathHtml(sl.lead)+'</div>':'')+'</div>';
        break;
      case "mood":
        body = cTitle + (hasPic?'<div class="split">':'') + '<div class="grid2">' + (sl.points||[]).map(function(pt,i){ return '<div class="box" style="background:'+tone(i)+'">'+mathHtml(pt)+'</div>'; }).join("") + '</div>' + (hasPic ? pic+'</div>' : '');
        break;
      case "guess":
        body = cTitle + pic + '<div class="row">'+(sl.points||[]).map(function(pt){ return '<div class="box box-light" style="'+light+'">'+mathHtml(pt)+'</div>'; }).join("")+'</div>';
        break;
      case "goals":
        body = title + '<div class="grow">' + (sl.points||[]).map(function(pt,i){ return '<div class="row"><div class="box" style="flex:0 0 7cqw;background:'+tone(i)+'">'+(i+1)+'</div><div class="box box-light" style="'+light+';text-align:left;place-items:center start">'+mathHtml(pt)+'</div></div>'; }).join("") + '</div>';
        break;
      case "flow":
        body = title + (sl.lead?'<div class="s-lead" style="color:'+hex(P.muted)+'">'+mathHtml(sl.lead)+'</div>':'')
          + '<div class="row">'+(sl.steps||[]).map(function(st,i){ return '<div class="box tall" style="background:'+tone(i)+'">'+mathHtml(st)+'</div>'+(i<sl.steps.length-1?'<span class="arrow" style="color:'+hex(P.accent)+'">➜</span>':''); }).join("")+'</div>'
          + '<div class="row" style="flex:1;align-items:stretch">'+(sl.points||[]).map(function(pt,i){ return '<div class="box box-light" style="background:#fff;color:'+hex(P.ink)+';border:.2cqw solid '+tone(i)+'">'+mathHtml(pt)+'</div>'; }).join("")+'</div>';
        break;
      case "list":
        body = title + '<div class="split" style="padding-bottom:'+(sl.takeaway?'7cqw':'0')+'"><div class="grow" style="justify-content:space-around">'+(sl.points||[]).map(function(pt){ return '<div class="bullet">•  '+mathHtml(pt)+'</div>'; }).join("")+'</div>'+pic+'</div>'+band;
        break;
      case "cards":
        body = title + '<div class="'+((sl.points||[]).length<=4?'grid2':'grid3')+'" style="margin-bottom:'+(sl.takeaway?'7cqw':'0')+'">'+(sl.points||[]).map(function(pt,i){ return '<div class="box" style="background:'+tone(i)+';font-size:2.4cqw">'+mathHtml(pt)+'</div>'; }).join("")+'</div>'+band;
        break;
      case "question":
        body = '<div class="bubble" style="background:'+hex(P.accent)+'">'+mathHtml(sl.title)+'</div><div class="row" style="flex:1;align-items:stretch">'+(sl.points||[]).map(function(pt){ return '<div class="box box-light" style="'+light+'">'+mathHtml(pt)+'</div>'; }).join("")+'</div>';
        break;
      case "quiz":
        body = title + '<div class="grid2">' + (sl.options||[]).map(function(opt,i){
          var ok = quizRevealed && i === sl.correctIndex;
          var bg = ok ? "#dcfce7" : hex(P.soft);
          var brd = ok ? ".5cqw solid #16a34a" : ".35cqw solid "+tone(i);
          return '<button type="button" class="quiz-btn" data-quiz="1" style="background:'+bg+';color:'+hex(P.ink)+';border:'+brd+'">'+(ok?"✓ ":"")+("АБВГ"[i]||i+1)+'. '+mathHtml(opt)+'</button>';
        }).join("") + '</div>' + (!quizRevealed ? '<div class="center" style="font-size:1.7cqw;color:'+hex(P.muted)+';font-weight:600">'+(IS_KK?"Жауапты көру үшін нұсқаны не Space басыңыз":"Нажмите на вариант или Пробел, чтобы открыть ответ")+'</div>' : '');
        break;
      case "activity":
        body = cTitle + (sl.lead?'<div class="s-lead center" style="color:'+hex(P.accent)+';font-weight:700">'+mathHtml(sl.lead)+'</div>':'')
          + '<div class="grow">'+(sl.points||[]).map(function(pt,i){ return '<div class="box" style="background:'+tone(i)+';text-align:left;place-items:center start">'+(i+1)+'. '+mathHtml(pt)+'</div>'; }).join("")+'</div>';
        break;
      case "reflection":
        body = cTitle + '<div class="grid3">'+(sl.points||[]).slice(0,3).map(function(pt,i){ return '<div class="center" style="font-size:2.5cqw;font-weight:700"><div class="light" style="background:'+["#35b34a","#2f7bf0","#e5352d"][i]+'"></div>'+mathHtml(pt)+'</div>'; }).join("")+'</div>';
        break;
      case "homework":
        body = cTitle + '<div class="grow">'+(sl.points||[]).map(function(pt){ return '<div class="box box-light" style="'+light+'">'+mathHtml(pt)+'</div>'; }).join("")+'</div>';
        break;
      case "review":
        body = cTitle + (hasPic?'<div class="split">':'') + '<div class="grow">'+(sl.points||[]).map(function(pt,i){ return '<div class="row"><div class="box" style="flex:0 0 7cqw;background:'+tone(i)+'">?</div><div class="box box-light" style="'+light+';text-align:left;place-items:center start">'+mathHtml(pt)+'</div></div>'; }).join("")+'</div>' + (hasPic?pic+'</div>':'');
        break;
      case "infographic": {
        var at = String(sl.title||"").indexOf(" — ");
        var m1 = at>0 ? sl.title.slice(0,at+3) : sl.title, m2 = at>0 ? sl.title.slice(at+3) : "";
        body = '<div class="s-title center" style="background:#fff;border:.2cqw solid '+hex(P.net)+';border-radius:2cqw;padding:.8cqw 2cqw">'+mathHtml(m1)+'<span style="color:'+hex(P.accent)+'">'+mathHtml(m2)+'</span></div>'
          + (sl.lead?'<div class="center" style="align-self:center;padding:.6cqw 2.4cqw;font-size:2.2cqw;font-weight:800;color:'+hex(P.accent)+';border:.22cqw solid '+hex(P.accent)+';border-radius:1.4cqw;background:#fff">'+mathHtml(sl.lead)+'</div>':'')
          + '<div class="row" style="flex:1;align-items:stretch">'+(sl.points||[]).slice(0,5).map(parseBranch).map(function(br,i){
            return '<div style="flex:1;display:flex;flex-direction:column;gap:.5cqw;min-width:0"><div class="box" style="flex:none;min-height:6.5cqw;background:'+tone(i)+';font-size:1.65cqw">'+mathHtml(br.head)+'</div><div class="box box-light" style="flex:1;background:#fff;color:'+hex(P.ink)+';border:.2cqw solid '+tone(i)+';display:flex;flex-direction:column;justify-content:center;gap:.4cqw;font-size:1.55cqw">'+(br.icon?'<span style="font-size:3.2cqw;line-height:1">'+esc(br.icon)+'</span>':'')+'<span>'+mathHtml(br.caption)+'</span></div></div>';
          }).join("")+'</div>'
          + (sl.takeaway?'<div class="center" style="padding:1cqw 2cqw;font-size:1.9cqw;font-weight:700;border-radius:2cqw;background:'+hex(P.soft)+';border:.2cqw solid '+hex(P.accent)+'">💡 '+mathHtml(sl.takeaway)+'</div>':'');
        break;
      }
      case "groups":
        body = cTitle + (sl.lead?'<div class="s-lead center" style="color:'+hex(P.accent)+';font-weight:700">'+mathHtml(sl.lead)+'</div>':'')
          + '<div class="grid2">'+(sl.points||[]).slice(0,4).map(function(pt,i){
            var at = pt.indexOf(":");
            var h = at>0 ? pt.slice(0,at) : ((IS_KK?"Топ ":"Группа ")+(i+1));
            var b = at>0 ? pt.slice(at+1).trim() : pt;
            return '<div style="display:flex;flex-direction:column;gap:.4cqw;min-height:0"><div class="box" style="flex:none;background:'+tone(i)+';text-align:left;place-items:center start">👥 '+mathHtml(h)+'</div><div class="box box-light" style="background:#fff;color:'+hex(P.ink)+';border:.2cqw solid '+tone(i)+';text-align:left;place-items:center start">'+mathHtml(b)+'</div></div>';
          }).join("")+'</div>';
        break;
      case "assessment": {
        var rows = (sl.points||[]).map(descriptorPts);
        var tot = rows.reduce(function(s,r){ return s+(r.points||0); }, 0);
        body = cTitle + '<div class="grow">' + rows.map(function(r,i){
          return '<div class="row"><div class="box box-light" style="'+light+';text-align:left;place-items:center start">'+mathHtml(r.text)+'</div>'+(r.points!==null?'<div class="box" style="flex:0 0 10cqw;background:'+tone(i)+'">'+r.points+' б.</div>':'')+'</div>';
        }).join("") + '</div>' + (tot>0 ? '<div class="box" style="flex:none;align-self:flex-end;padding:.8cqw 2.4cqw;background:'+hex(P.accent)+'">'+(IS_KK?"Барлығы: ":"Итого: ")+tot+' б.</div>' : '');
        break;
      }
      case "thanks":
        body = '<div class="grow" style="justify-content:center;color:#fff"><div class="s-title center" style="font-size:6.2cqw">'+mathHtml(sl.title)+'</div>'+(sl.lead?'<div class="s-lead center" style="color:rgba(255,255,255,.9)">'+mathHtml(sl.lead)+'</div>':'')+'</div>';
        break;
    }
    var bg = sl.kind === "title" ? hex(P.soft) : sl.kind === "thanks" ? hex(P.accent) : "#fff";
    var dark = sl.kind === "thanks" || Boolean(sl.takeaway);
    return '<div class="slide-inner" style="background:'+bg+';color:'+hex(P.ink)+'">' + body
      + (D.watermark ? '<span class="wm-slide" style="color:'+(dark?"#fff":hex(P.muted))+'">Mekty</span>' : '')
      + '<span class="num-slide" style="color:'+(dark?"#fff":hex(P.muted))+'">'+(idx+1)+' / '+SLIDES.length+'</span>'
      + '</div>';
  }

  function render(){
    var sl = SLIDES[idx];
    var frame = document.getElementById("frame");
    if(blackout){
      frame.innerHTML = '<div class="blackout">'+(IS_KK?"Экран уақытша өшірілді (B немесе басыңыз)":"Экран затемнён (нажмите B или кликните)")+'</div>';
    } else if(sl){
      frame.innerHTML = renderSlideHtml(sl);
      Array.prototype.forEach.call(frame.querySelectorAll("[data-quiz]"), function(btn){
        btn.addEventListener("click", function(e){ e.stopPropagation(); quizRevealed = true; render(); });
      });
    }
    document.getElementById("counter").textContent = (idx+1) + " / " + SLIDES.length;
    document.getElementById("btn-prev").disabled = idx === 0;
    document.getElementById("btn-next").disabled = idx >= SLIDES.length - 1 && (!sl || sl.kind !== "quiz" || quizRevealed);
    var notesEl = document.getElementById("notes");
    notesEl.hidden = !showNotes;
    if(showNotes && sl) notesEl.textContent = (IS_KK?"Жазба: ":"Заметки учителя: ") + (sl.notes || (IS_KK?"жоқ":"нет"));
    document.getElementById("btn-notes").classList.toggle("active", showNotes);
    document.getElementById("btn-black").classList.toggle("active", blackout);
    var dots = document.getElementById("dots");
    dots.innerHTML = "";
    SLIDES.forEach(function(_, i){
      var d = document.createElement("button");
      d.type = "button"; d.className = "dot" + (i===idx?" on":"");
      d.addEventListener("click", function(){ idx=i; quizRevealed=false; blackout=false; render(); });
      dots.appendChild(d);
    });
  }

  function advance(){
    if(blackout){ blackout=false; render(); return; }
    var sl = SLIDES[idx];
    if(sl && sl.kind === "quiz" && !quizRevealed){ quizRevealed=true; render(); return; }
    if(idx < SLIDES.length - 1){ idx++; quizRevealed=false; render(); }
  }
  function prev(){ if(idx > 0){ idx--; quizRevealed=false; blackout=false; render(); } }

  document.getElementById("stage").addEventListener("click", advance);
  document.getElementById("btn-next").addEventListener("click", advance);
  document.getElementById("btn-prev").addEventListener("click", prev);
  document.getElementById("btn-notes").addEventListener("click", function(){ showNotes=!showNotes; render(); });
  document.getElementById("btn-black").addEventListener("click", function(){ blackout=!blackout; render(); });
  document.getElementById("btn-fs").addEventListener("click", function(){
    if(document.fullscreenElement) document.exitFullscreen().catch(function(){});
    else document.getElementById("presenter").requestFullscreen().catch(function(){});
  });
  document.getElementById("btn-timer").addEventListener("click", function(){ timerOn=!timerOn; });
  setInterval(function(){
    if(!timerOn) return;
    elapsed++;
    var m=Math.floor(elapsed/60), s=elapsed%60;
    document.getElementById("btn-timer").textContent = "⏱ "+(m<10?"0":"")+m+":"+(s<10?"0":"")+s;
  }, 1000);
  window.addEventListener("keydown", function(e){
    if(e.key==="ArrowRight"||e.key==="PageDown"||e.key===" "){ e.preventDefault(); advance(); }
    else if(e.key==="ArrowLeft"||e.key==="PageUp"){ e.preventDefault(); prev(); }
    else if(e.key.toLowerCase()==="n"){ showNotes=!showNotes; render(); }
    else if(e.key.toLowerCase()==="b"){ blackout=!blackout; render(); }
    else if(e.key.toLowerCase()==="f"){ document.getElementById("btn-fs").click(); }
  });
  render();
})();
`;
