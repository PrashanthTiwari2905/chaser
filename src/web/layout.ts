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

export const LOGO = `<svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="var(--accent)"/><path d="M21.5 11.2a7 7 0 1 0 0 9.6" fill="none" stroke="var(--accent-ink)" stroke-width="3" stroke-linecap="round"/><path d="M19 16h7m-2.6-2.8L26 16l-2.6 2.8" fill="none" stroke="var(--accent-ink)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const CSS = `
:root{--bg:#f6f6f3;--surface:#fff;--surface-2:#f0f0ec;--text:#16181d;--muted:#5d6270;--faint:#8a8f99;--border:#e3e3de;--border-strong:#cfcfc8;
--accent:#0f6e5c;--accent-hover:#0b5a4b;--accent-ink:#fff;--accent-soft:#e2f1ec;
--danger:#b42318;--danger-soft:#fdeceb;--warn:#9a5b00;--warn-soft:#fcf2df;--info:#1f4fd1;--info-soft:#e8eefc;--violet:#6a35c9;--violet-soft:#f0e9fc;
--radius:12px;--shadow:0 1px 2px rgba(16,24,40,.04),0 2px 8px rgba(16,24,40,.05);--focus:0 0 0 3px color-mix(in srgb,var(--accent) 30%,transparent)}
@media (prefers-color-scheme:dark){:root{--bg:#0e1013;--surface:#16191e;--surface-2:#1e2228;--text:#eceef2;--muted:#a0a6b1;--faint:#767c87;--border:#2a2e36;--border-strong:#3a3f49;
--accent:#3cc4a3;--accent-hover:#5bd4b6;--accent-ink:#062019;--accent-soft:#11302a;--danger:#ff8a80;--danger-soft:#3a1816;--warn:#f3b14f;--warn-soft:#33260f;--info:#86a8ff;--info-soft:#172340;--violet:#bea3ff;--violet-soft:#251b3d;--shadow:none}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
h1,h2,h3{line-height:1.2;margin:0;letter-spacing:-.01em}h1{font-size:28px}h2{font-size:18px}h3{font-size:15px}
p{margin:0}
.wrap{max-width:1100px;margin:0 auto;padding:0 16px}
.narrow{max-width:760px}
.topbar{position:sticky;top:0;z-index:10;background:color-mix(in srgb,var(--bg) 88%,transparent);backdrop-filter:blur(8px);border-bottom:1px solid var(--border)}
.topbar .wrap{display:flex;align-items:center;gap:16px;height:58px}
.brand{display:flex;align-items:center;gap:9px;font-weight:700;font-size:17px;color:var(--text)}.brand:hover{text-decoration:none}
.nav{display:flex;gap:4px;margin-left:auto;align-items:center}
.nav a{color:var(--muted);padding:7px 11px;border-radius:8px;font-weight:500;font-size:14px}.nav a:hover,.nav a.on{background:var(--surface-2);color:var(--text);text-decoration:none}
.ws-name{color:var(--faint);font-size:13px;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
main{padding:28px 0 64px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);box-shadow:var(--shadow)}
.pad{padding:20px}
.stack>*+*{margin-top:16px}
.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.between{justify-content:space-between}
.muted{color:var(--muted)}.faint{color:var(--faint)}.small{font-size:13px}.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px}
.num{font-variant-numeric:tabular-nums}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:38px;padding:0 15px;border-radius:9px;border:1px solid var(--border-strong);background:var(--surface);color:var(--text);font:inherit;font-weight:600;font-size:14px;cursor:pointer;white-space:nowrap;transition:background .12s,border-color .12s}
.btn:hover{background:var(--surface-2);text-decoration:none}
.btn:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:none;box-shadow:var(--focus);border-color:var(--accent)}
.btn:disabled{opacity:.5;cursor:not-allowed}
.btn-primary{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}.btn-primary:hover{background:var(--accent-hover);border-color:var(--accent-hover)}
.btn-danger{color:var(--danger)}.btn-danger.armed{background:var(--danger);border-color:var(--danger);color:#fff}
.btn-sm{height:30px;padding:0 10px;font-size:13px;border-radius:7px}
.btn-block{width:100%}
.btn-ghost{border-color:transparent;background:transparent}
label{display:block;font-size:13px;font-weight:600;color:var(--muted);margin-bottom:5px}
input,textarea,select{width:100%;font:inherit;font-size:15px;color:var(--text);background:var(--surface);border:1px solid var(--border-strong);border-radius:8px;padding:8px 11px;min-height:38px}
textarea{resize:vertical;min-height:90px;line-height:1.5}
input:disabled,textarea:disabled,select:disabled{background:var(--surface-2);color:var(--muted)}
.field+.field{margin-top:14px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
@media (max-width:720px){.grid2,.grid3{grid-template-columns:1fr}h1{font-size:24px}.hide-sm{display:none!important}}
.chip{display:inline-flex;align-items:center;gap:6px;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap;border:1px solid transparent}
.chip::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
.chip-draft{background:var(--surface-2);color:var(--muted);border-color:var(--border)}
.chip-sent{background:var(--info-soft);color:var(--info)}
.chip-viewed{background:var(--violet-soft);color:var(--violet)}
.chip-overdue{background:var(--danger-soft);color:var(--danger)}
.chip-paid{background:var(--accent-soft);color:var(--accent)}
.chip-cancelled{background:var(--surface-2);color:var(--faint);text-decoration:line-through}
.chip-pending{background:var(--surface-2);color:var(--muted)}.chip-skipped{background:var(--surface-2);color:var(--faint)}.chip-failed{background:var(--danger-soft);color:var(--danger)}
.chip-claim{background:var(--warn-soft);color:var(--warn)}
.banner{display:flex;gap:12px;align-items:flex-start;padding:13px 16px;border-radius:10px;border:1px solid var(--border);background:var(--surface-2);font-size:14px}
.banner-warn{background:var(--warn-soft);border-color:color-mix(in srgb,var(--warn) 25%,transparent);color:var(--text)}
.banner-info{background:var(--info-soft);border-color:color-mix(in srgb,var(--info) 25%,transparent)}
.banner-ok{background:var(--accent-soft);border-color:color-mix(in srgb,var(--accent) 25%,transparent)}
table{width:100%;border-collapse:collapse}
th{text-align:left;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--faint);font-weight:600;padding:10px 14px;border-bottom:1px solid var(--border)}
td{padding:13px 14px;border-bottom:1px solid var(--border);vertical-align:middle}
tbody tr:last-child td{border-bottom:0}
.right{text-align:right}
.flash{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:50;padding:11px 16px;border-radius:10px;background:var(--text);color:var(--bg);font-weight:600;font-size:14px;box-shadow:0 8px 30px rgba(0,0,0,.2);max-width:calc(100% - 32px)}
.flash.err{background:var(--danger);color:#fff}
.copy{display:flex;gap:8px}.copy input{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px}
.kbd{font-family:ui-monospace,monospace;font-size:12px;background:var(--surface-2);border:1px solid var(--border);border-radius:5px;padding:1px 6px}
.center{text-align:center}
footer.site{padding:28px 0 40px;color:var(--faint);font-size:13px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
`;

const COPY_JS = `document.addEventListener('click',function(e){var b=e.target.closest('[data-copy]');if(!b)return;var t=document.getElementById(b.getAttribute('data-copy'));var v=t.value!==undefined?t.value:t.textContent;navigator.clipboard.writeText(v).then(function(){var o=b.textContent;b.textContent='Copied';setTimeout(function(){b.textContent=o},1400)})});
window.flash=function(msg,isErr){var d=document.createElement('div');d.className='flash'+(isErr?' err':'');d.setAttribute('role','status');d.textContent=msg;document.body.appendChild(d);setTimeout(function(){d.remove()},isErr?6000:2600)};
try{var f=sessionStorage.getItem('flash');if(f){sessionStorage.removeItem('flash');window.addEventListener('DOMContentLoaded',function(){flash(f)})}}catch(e){}`;

export interface PageOpts {
  title: string;
  body: string;
  nav?: "dashboard" | "settings" | null;
  wsName?: string;
  head?: string;
  script?: string;
  bare?: boolean;
}

export function page(o: PageOpts): string {
  const nav =
    o.nav !== undefined && o.nav !== null
      ? `<header class="topbar"><div class="wrap"><a class="brand" href="/app">${LOGO}Chaser</a>
<span class="ws-name hide-sm">${escape(o.wsName)}</span>
<nav class="nav"><a href="/app" class="${o.nav === "dashboard" ? "on" : ""}">Invoices</a><a href="/app/settings" class="${o.nav === "settings" ? "on" : ""}">Settings</a><a href="/logout">Log out</a></nav></div></header>`
      : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="color-scheme" content="light dark"><title>${escape(o.title)}</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(LOGO.replace(/var\(--accent\)/g, "#0f6e5c").replace(/var\(--accent-ink\)/g, "#fff").replace('aria-hidden="true"', 'xmlns="http://www.w3.org/2000/svg"'))}">
<style>${CSS}</style>${o.head ?? ""}</head><body>${nav}${o.bare ? o.body : `<main><div class="wrap">${o.body}</div></main>`}
<script>${COPY_JS}</script>${o.script ? `<script>${o.script}</script>` : ""}</body></html>`;
}

export function errorPage(status: number, title: string, message: string): string {
  return page({
    title: `${title} · Chaser`,
    nav: null,
    body: `<div class="center" style="padding:80px 0"><div style="display:inline-block">${LOGO}</div><h1 style="margin-top:18px">${escape(title)}</h1>
<p class="muted" style="margin-top:8px">${escape(message)}</p><p style="margin-top:22px"><a class="btn" href="/">Go to Chaser</a></p><p class="faint small" style="margin-top:28px">Error ${status}</p></div>`,
  });
}

export const statusChip = (s: string, label?: string) => `<span class="chip chip-${escape(s)}">${escape(label ?? s.charAt(0).toUpperCase() + s.slice(1))}</span>`;
