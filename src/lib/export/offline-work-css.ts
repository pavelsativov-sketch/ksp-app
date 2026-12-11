/** Стили офлайн-работы (вставляются в <style> файла из buildOfflineWorkHtml). */
export const OFFLINE_CSS = `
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
#confetti-layer{position:fixed;inset:0;pointer-events:none;z-index:200}
.toast{position:fixed;bottom:20px;right:20px;z-index:300;background:#1c1738;color:#fff;padding:11px 16px;border-radius:12px;font-size:13.5px;font-weight:600;box-shadow:0 12px 30px rgba(0,0,0,.25)}
`;
