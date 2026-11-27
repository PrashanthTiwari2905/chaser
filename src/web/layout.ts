// HTML shell, escaping, and the single inline stylesheet. Claude-written text is untrusted: escape everything.

export function escape(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Safely embed data for client scripts: JSON with "<" escaped so it can never close the script tag. */
export function jsonForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

/** The mark: a rubber-stamp ring with a tick, in the red-pen accent. */
export const LOGO = `<svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="13.5" fill="none" stroke="var(--accent)" stroke-width="3"/><circle cx="16" cy="16" r="8.5" fill="none" stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="2.2 2.2"/><path d="M11.6 16.4l3.1 3 5.9-6.6" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const wordmark = (href = "/") => `<a class="brand" href="${href}">${LOGO}<span>Chaser</span></a>`;

const FAVICON = LOGO.replace(/var\(--accent\)/g, "#c13f25").replace('aria-hidden="true"', 'xmlns="http://www.w3.org/2000/svg"');

const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:ital,wght@0,400;0,500;0,600;1,400&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;1,6..72,400;1,6..72,500&display=swap">`;

const CSS = `
:root{
--bg:#f3efe6;--surface:#fbf9f4;--surface-2:#ede8dc;--text:#1d1b17;--muted:#5a554b;--faint:#8a8476;--border:#ddd5c5;--border-strong:#c2b8a4;
--accent:#c13f25;--accent-hover:#a3331c;--accent-soft:#f6e2da;--accent-ink:#fff;
--ink-btn:#1d1b17;--ink-btn-text:#fbf9f4;
--ok:#2d6a3e;--ok-soft:#e1ecdf;--danger:#b5381f;--danger-soft:#f6e2da;--warn:#8f5d06;--warn-soft:#f3e7c9;--info:#3a4a9a;--info-soft:#e3e5f2;--violet:#3a4a9a;--violet-soft:#e3e5f2;
--serif:"Newsreader","Iowan Old Style","Charter",Georgia,serif;--sans:"IBM Plex Sans",-apple-system,"Segoe UI",Roboto,sans-serif;--mono:"IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,monospace;
--radius:4px;--shadow:0 1px 0 var(--border);--focus:0 0 0 3px color-mix(in srgb,var(--text) 18%,transparent)}
@media (prefers-color-scheme:dark){:root{
--bg:#15140f;--surface:#1c1b16;--surface-2:#25231d;--text:#ebe6da;--muted:#aaa395;--faint:#7c766a;--border:#302d25;--border-strong:#47433a;
--accent:#ec7457;--accent-hover:#f48d73;--accent-soft:#3a1d15;--accent-ink:#1a0d08;
--ink-btn:#ebe6da;--ink-btn-text:#15140f;
--ok:#8cc596;--ok-soft:#1c2a1e;--danger:#ef7a5d;--danger-soft:#3a1d15;--warn:#deaa4c;--warn-soft:#33270f;--info:#9eabf0;--info-soft:#1d2140;--violet:#9eabf0;--violet-soft:#1d2140;
--shadow:none;--focus:0 0 0 3px color-mix(in srgb,var(--text) 25%,transparent)}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 var(--sans);-webkit-font-smoothing:antialiased;font-feature-settings:"tnum" 0}
::selection{background:color-mix(in srgb,var(--accent) 25%,transparent)}
a{color:inherit;text-decoration:underline;text-decoration-color:var(--border-strong);text-underline-offset:3px;text-decoration-thickness:1px}
a:hover{text-decoration-color:currentColor}
h1,h2,h3{margin:0;font-weight:500}
h1,h2{font-family:var(--serif);letter-spacing:-.012em;line-height:1.1}
h1{font-size:36px}h2{font-size:22px}h3{font-size:15px;font-weight:600;line-height:1.3}
p{margin:0}
.serif{font-family:var(--serif)}
.wrap{max-width:1120px;margin:0 auto;padding:0 24px}
.narrow{max-width:760px}
.topbar{border-bottom:1px solid var(--border);background:var(--bg)}
.topbar .wrap{display:flex;align-items:center;gap:14px;height:60px}
.brand{display:inline-flex;align-items:center;gap:9px;font-family:var(--serif);font-size:22px;font-weight:500;letter-spacing:-.015em;color:var(--text);text-decoration:none}
.brand svg{flex:none;position:relative;top:1px}
.ws-name{color:var(--muted);font-size:14px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-left:14px;border-left:1px solid var(--border-strong);line-height:1.2}
.nav{display:flex;gap:22px;margin-left:auto;align-items:center}
.nav a:not(.btn){color:var(--muted);font-size:14px;text-decoration:none;padding:19px 0;border-bottom:2px solid transparent}
.nav a:not(.btn):hover{color:var(--text)}
.nav a.on{color:var(--text);border-bottom-color:var(--text)}
main{padding:36px 0 72px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);box-shadow:var(--shadow)}
.pad{padding:22px}
.stack>*+*{margin-top:16px}
.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.between{justify-content:space-between}
.muted{color:var(--muted)}.faint{color:var(--faint)}.small{font-size:13px}
.mono{font-family:var(--mono);font-size:13px;letter-spacing:-.01em}
.num{font-variant-numeric:tabular-nums}
.label{font-family:var(--mono);font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--faint);font-weight:500}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:38px;padding:0 16px;border-radius:var(--radius);border:1px solid var(--border-strong);background:var(--surface);color:var(--text);font:inherit;font-weight:500;font-size:14px;cursor:pointer;white-space:nowrap;text-decoration:none;transition:background .12s,border-color .12s,color .12s}
.btn:hover{border-color:var(--text);text-decoration:none}
.btn:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible,.tab:focus-visible,a:focus-visible{outline:none;box-shadow:var(--focus);border-color:var(--text)}
.btn:disabled{opacity:.5;cursor:not-allowed}
.btn-primary{background:var(--ink-btn);border-color:var(--ink-btn);color:var(--ink-btn-text)}
.btn-primary:hover{background:color-mix(in srgb,var(--ink-btn) 85%,var(--accent))}
.btn-accent{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}.btn-accent:hover{background:var(--accent-hover);border-color:var(--accent-hover)}
.btn-danger{color:var(--danger)}.btn-danger:hover{border-color:var(--danger)}
.btn-danger.armed,.btn.armed{background:var(--danger);border-color:var(--danger);color:#fff}
.btn-google{height:44px;background:#fff;color:#1f1f1f;border-color:#747775;font-family:"Roboto","IBM Plex Sans",sans-serif;gap:10px}.btn-google:hover{background:#f6f8fc;border-color:#1f1f1f}
.or{display:flex;align-items:center;gap:12px;color:var(--faint);font-size:12px;margin:20px 0}.or::before,.or::after{content:"";flex:1;border-top:1px solid var(--border)}
.btn-sm{height:30px;padding:0 11px;font-size:13px}
.btn-block{width:100%}
.btn-ghost{border-color:transparent;background:transparent}.btn-ghost:hover{border-color:var(--border-strong)}
.link-btn{background:none;border:0;padding:0;font:inherit;color:inherit;text-decoration:underline;text-decoration-color:var(--border-strong);text-underline-offset:3px;cursor:pointer}
label{display:block;font-size:13px;font-weight:500;color:var(--muted);margin-bottom:6px}
input,textarea,select{width:100%;font:inherit;font-size:15px;color:var(--text);background:var(--surface);border:1px solid var(--border-strong);border-radius:var(--radius);padding:8px 11px;min-height:40px}
input::placeholder,textarea::placeholder{color:var(--faint)}
textarea{resize:vertical;min-height:90px;line-height:1.55}
input:disabled,textarea:disabled,select:disabled{background:transparent;color:var(--text);border-color:var(--border);opacity:1}
.field+.field{margin-top:16px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
@media (max-width:720px){.wrap{padding:0 16px}.grid2,.grid3{grid-template-columns:1fr}h1{font-size:30px}.hide-sm{display:none!important}.nav{gap:16px}}
.chip{display:inline-flex;align-items:center;gap:6px;padding:1px 7px 1px 6px;border-radius:3px;font-size:12px;font-weight:500;white-space:nowrap;border:1px solid color-mix(in srgb,currentColor 35%,transparent);line-height:18px}
.chip::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor;flex:none}
.chip-draft{color:var(--muted);border-style:dashed}.chip-draft::before{background:transparent;box-shadow:inset 0 0 0 1.5px currentColor}
.chip-sent{color:var(--text)}
.chip-viewed{color:var(--info)}
.chip-overdue{color:var(--danger);background:var(--danger-soft);border-color:transparent}
.chip-paid{color:var(--ok)}
.chip-cancelled{color:var(--faint);text-decoration:line-through}
.chip-pending{color:var(--muted)}.chip-skipped{color:var(--faint)}.chip-failed{color:var(--danger)}
.chip-claim{color:var(--warn);background:var(--warn-soft);border-color:transparent}
.banner{display:flex;gap:14px;align-items:center;padding:12px 16px;border-left:3px solid var(--border-strong);background:var(--surface);border-radius:0 var(--radius) var(--radius) 0;font-size:14px}
.banner-warn{border-left-color:var(--warn);background:var(--warn-soft)}
.banner-info{border-left-color:var(--info);background:var(--surface)}
.banner-ok{border-left-color:var(--ok);background:var(--ok-soft)}
table{width:100%;border-collapse:collapse}
th{text-align:left;font-family:var(--mono);font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--faint);font-weight:500;padding:10px 14px;border-bottom:1px solid var(--border-strong)}
td{padding:14px;border-bottom:1px solid var(--border);vertical-align:middle}
tbody tr:last-child td{border-bottom:0}
.right{text-align:right}
.flash{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:50;padding:11px 16px;border-radius:var(--radius);background:var(--ink-btn);color:var(--ink-btn-text);font-weight:500;font-size:14px;box-shadow:0 10px 30px rgba(0,0,0,.18);max-width:calc(100% - 32px);animation:up .18s ease-out}
@keyframes up{from{opacity:0;transform:translate(-50%,6px)}to{opacity:1;transform:translate(-50%,0)}}
.flash.err{background:var(--danger);color:#fff}
.copy{display:flex;gap:8px}.copy input{font-family:var(--mono);font-size:13px;color:var(--muted)}
.kbd{font-family:var(--mono);font-size:12px;background:var(--surface-2);border:1px solid var(--border);border-radius:3px;padding:1px 6px}
.center{text-align:center}
.rule{border:0;border-top:1px solid var(--border);margin:0}
footer.site{padding:28px 0 44px;color:var(--faint);font-size:13px;border-top:1px solid var(--border)}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.stamp{display:inline-block;font-family:var(--mono);font-weight:500;letter-spacing:.14em;text-transform:uppercase;border:2.5px solid currentColor;border-radius:6px;padding:4px 12px 3px;transform:rotate(-7deg);opacity:.88;box-shadow:inset 0 0 0 2px var(--surface),inset 0 0 0 3.5px currentColor;mix-blend-mode:multiply}
@media (prefers-color-scheme:dark){.stamp{mix-blend-mode:normal}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

const COPY_JS = `document.addEventListener('click',function(e){var b=e.target.closest('[data-copy]');if(!b)return;var t=document.getElementById(b.getAttribute('data-copy'));var v=t.value!==undefined?t.value:t.textContent;navigator.clipboard.writeText(v).then(function(){var o=b.textContent;b.textContent='Copied';setTimeout(function(){b.textContent=o},1400)})});
window.flash=function(msg,isErr){var d=document.createElement('div');d.className='flash'+(isErr?' err':'');d.setAttribute('role','status');d.textContent=msg;document.body.appendChild(d);setTimeout(function(){d.remove()},isErr?6000:2800)};
try{var f=sessionStorage.getItem('flash');if(f){sessionStorage.removeItem('flash');window.addEventListener('DOMContentLoaded',function(){flash(f)})}}catch(e){}`;

export interface PageOpts {
  title: string;
  body: string;
  nav?: "dashboard" | "settings" | null;
  wsName?: string;
  head?: string;
  script?: string;
  bare?: boolean;
  /** Public marketing/legal pages: let search engines (and Google's brand checker) read them. */
  index?: boolean;
}

export function page(o: PageOpts): string {
  const nav =
    o.nav !== undefined && o.nav !== null
      ? `<header class="topbar"><div class="wrap">${wordmark("/app")}
<span class="ws-name hide-sm">${escape(o.wsName)}</span>
<nav class="nav"><a href="/app" class="${o.nav === "dashboard" ? "on" : ""}">Invoices</a><a href="/app/settings" class="${o.nav === "settings" ? "on" : ""}">Settings</a><a href="/logout">Log out</a></nav></div></header>`
      : "";
  return `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${o.index ? "" : '<meta name="robots" content="noindex">'}<meta name="color-scheme" content="light dark"><title>${escape(o.title)}</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(FAVICON)}">${FONTS}
<style>${CSS}</style>${o.head ?? ""}</head><body>${nav}${o.bare ? o.body : `<main><div class="wrap">${o.body}</div></main>`}
<script>${COPY_JS}</script>${o.script ? `<script>${o.script}</script>` : ""}</body></html>`;
}

export function errorPage(status: number, title: string, message: string): string {
  return page({
    title: `${title} · Chaser`,
    nav: null,
    body: `<div style="padding:96px 0 40px;max-width:520px"><p class="label">Error ${status}</p><h1 style="margin-top:14px;font-size:44px">${escape(title)}</h1>
<p class="muted" style="margin-top:12px;font-size:17px">${escape(message)}</p><p style="margin-top:28px" class="row"><a class="btn btn-primary" href="/">Go to Chaser</a><a class="btn btn-ghost" href="/app">Your invoices</a></p></div>`,
  });
}

const G_LOGO = `<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

/** Google's standard sign-in button (white, G logo), per their branding guidelines. */
export const googleButton = (href: string, label = "Continue with Google") =>
  `<a class="btn btn-google btn-block" href="${href}">${G_LOGO}<span>${label}</span></a>`;

export const statusChip = (s: string, label?: string) => `<span class="chip chip-${escape(s)}">${escape(label ?? s.charAt(0).toUpperCase() + s.slice(1))}</span>`;
