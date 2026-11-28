// /app/settings: business details used on emails and the pay page, plus the Claude connector URL.
import type { Workspace } from "../env";
import { page, escape, googleButton, jsonForScript } from "./layout";
import { msmeProtected, DEFAULT_BANK_RATE, declarationText, notRegisteredText } from "../services/msme";
import { fmtDateTime } from "../services/dates";
import { UDYAM_PORTAL } from "./setup";

export interface SettingsOpts {
  google: boolean; // Google OAuth configured on this server
  gmail: string | null; // connected Gmail address
  demo: boolean;
  smtp?: string | null; // Chaser sends through this Gmail (App Password); Connect Gmail is then hidden
  notice: string | null; // ?gmail=… after the OAuth round trip
  bankRate?: number; // RBI bank rate used for MSMED Act interest
}

const opt = (v: string, label: string, cur: string | null | undefined) => `<option value="${v}"${(cur ?? "") === v ? " selected" : ""}>${label}</option>`;

function msmeStatus(ws: Workspace): string {
  if (msmeProtected(ws)) return `<span class="chip chip-paid">On</span> Every invoice now shows a legal pay-by date, and reminders mention it.`;
  if (ws.msme_udyam && ws.msme_activity === "trading") return `<span class="chip chip-draft">Not covered</span> These rules don't cover traders, so Chaser won't add them to your invoices.`;
  return `<span class="chip chip-draft">Off</span> You said your business isn't registered. Add your Udyam number to switch this on.`;
}

function msmeSection(ws: Workspace, rate: number): string {
  const yearly = Math.round(rate * 3 * 100) / 100;
  const declared = ws.msme_declared_at
    ? `<p class="small muted" id="m-decl-on" style="margin-top:10px">Declared on ${escape(fmtDateTime(ws.msme_declared_at))}: <i>“${escape(ws.msme_declaration ?? "")}”</i></p>`
    : "";
  return `<form id="mf" class="set"><div><h2>MSME protection</h2><p class="d">Get paid on time, by law.</p></div><div>
  <p class="muted small" style="margin-bottom:16px">If you're a registered micro or small business, Indian law is on your side. A client who pays you after 45 days <b style="font-weight:500;color:var(--text)">loses their tax deduction</b> on your invoice for that year (Section 43B(h), Income Tax Act), and <b style="font-weight:500;color:var(--text)">owes you interest</b> at three times the RBI bank rate (Section 16, MSMED Act). Most clients don't know this. Chaser tells them, politely, on every invoice, pay page and reminder.</p>
  <div class="field"><label for="m-udyam">Udyam registration number</label><input id="m-udyam" name="msme_udyam" maxlength="40" placeholder="UDYAM-MH-12-0012345" autocapitalize="characters" spellcheck="false" value="${escape(ws.msme_udyam ?? "")}"><div class="hint small faint" style="margin-top:6px">On your Udyam certificate. Leave empty if your business isn't registered.</div></div>
  <div class="grid2 field"><div><label for="m-size">Enterprise size</label><select id="m-size" name="msme_size">${opt("", "Choose…", ws.msme_size)}${opt("micro", "Micro", ws.msme_size)}${opt("small", "Small", ws.msme_size)}</select><div class="hint small faint" style="margin-top:6px">As on your certificate. Medium isn't covered.</div></div>
  <div><label for="m-act">What you do</label><select id="m-act" name="msme_activity">${opt("", "Choose…", ws.msme_activity)}${opt("services", "Services", ws.msme_activity)}${opt("manufacturing", "Manufacturing", ws.msme_activity)}${opt("trading", "Trading (buy and resell)", ws.msme_activity)}</select></div></div>
  <p class="small" id="m-status" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:6px">${msmeStatus(ws)}</p>
  ${declared}
  <div class="decl" id="m-decl" hidden><label><input type="checkbox" id="m-ok"><span id="m-text"></span></label></div>
  <div class="row" style="margin-top:18px"><button class="btn btn-primary" type="submit">Save</button><span class="small" id="m-msg" role="status"></span></div>
  <p class="small faint" style="margin-top:16px">Chaser checks the number's format only; your clients can verify it on <a href="${UDYAM_PORTAL}" target="_blank" rel="noopener noreferrer">udyamregistration.gov.in</a>. Chaser counts the 45 days from the invoice date, or uses your due date if that's sooner. Interest uses an RBI bank rate of ${rate}% (so ${yearly}% a year), compounded monthly. This is general information to help you get paid, not legal advice.</p>
</div></form>`;
}

const NOTICES: Record<string, [string, string]> = {
  connected: ["ok", "Gmail connected. Invoices and reminders now go out from your Gmail."],
  nosend: ["warn", "Gmail wasn't connected because the “Send email on your behalf” box was unticked. Try again and keep it ticked."],
  denied: ["warn", "Gmail wasn't connected because the Google screen was cancelled."],
  taken: ["warn", "That Google account is already linked to a different Chaser workspace."],
  mismatch: ["warn", "This workspace is linked to a different Google account. Connect with that account instead."],
  demo: ["warn", "The demo workspace can't send real email, so Gmail can't be connected here. Create your own workspace to try it."],
  error: ["warn", "Google didn't accept the request. Please try connecting again."],
  disconnected: ["ok", "Gmail disconnected. Chaser no longer has access to it."],
};

function emailSection(ws: Workspace, o: SettingsOpts, simulated: boolean): string {
  if (o.demo)
    return `<p class="muted small">Test mode. The demo workspace never delivers email, so nobody gets spammed from it. Emails are written out in full and kept in each invoice's history.</p>`;
  if (o.gmail)
    return `<p class="small" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="chip chip-paid">Connected</span> Sending from <b style="font-weight:500">${escape(o.gmail)}</b></p>
  <p class="muted small" style="margin-top:10px">Invoices and reminders go out from your Gmail and show up in its Sent folder. When a client replies, it lands in your inbox. Chaser can only send; it can't read your mail.</p>
  <p style="margin-top:16px" class="row"><a class="btn btn-sm" href="/auth/google?mode=connect">Reconnect</a><button class="btn btn-sm btn-ghost btn-danger" id="gm-off" data-arm="Click again to disconnect">Disconnect Gmail</button></p>`;
  if (o.smtp)
    return `<p class="small" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="chip chip-paid">Live</span> Emails are delivered to your clients</p>
  <p class="muted small" style="margin-top:10px">Invoices and reminders go out as <b style="font-weight:500;color:var(--text)">“${escape(ws.sender_name)} via Chaser”</b>. When a client replies, it comes straight to <b style="font-weight:500;color:var(--text)">${escape(ws.email)}</b>. Change that address under Your business above.</p>`;
  if (o.google)
    return `<p class="muted small">${simulated ? "Test mode right now. Emails are written out in full and kept in each invoice's history, but not delivered." : "Emails are delivered by Chaser's mail service."}</p>
  <p class="muted small" style="margin-top:10px">Connect Gmail so invoices and reminders go to your clients from your own address. Chaser asks for permission to send only. It can't read your mail. Google will warn that the app isn't verified yet: click <b style="font-weight:500">Advanced</b>, then <b style="font-weight:500">Go to Chaser</b>.</p>
  <div style="margin-top:16px;max-width:320px">${googleButton("/auth/google?mode=connect", "Connect Gmail")}</div>`;
  return `<p class="muted small">${simulated ? "Test mode. Emails are written out in full and kept in each invoice's history, but not delivered." : "Live: invoices and reminders are delivered to your clients, and replies go to your email."}</p>`;
}

export function settingsPage(ws: Workspace, mcpUrl: string, simulated: boolean, o: SettingsOpts = { google: false, gmail: null, demo: false, smtp: null, notice: null }): string {
  const n = o.notice ? NOTICES[o.notice] : undefined;
  const body = `<div class="narrow">
<h1>Settings</h1><p class="muted" style="margin:8px 0 30px">What your clients see on invoices, pay pages and emails.</p>
${n ? `<div class="banner banner-${n[0]}" role="status" style="margin-bottom:24px">${escape(n[1])}</div>` : ""}
<style>.set{display:grid;grid-template-columns:200px 1fr;gap:32px;padding:28px 0;border-top:1px solid var(--border)}.set:first-of-type{border-top-color:var(--text)}
.set h2{font-size:20px;font-weight:400}.decl{margin-top:16px;border:1px solid var(--border);border-left:3px solid var(--text);background:var(--bg);padding:14px 16px;border-radius:var(--radius)}
.decl label{display:grid;grid-template-columns:22px 1fr;gap:12px;align-items:start;cursor:pointer;font-size:14px;line-height:1.6;font-weight:400}.decl input{width:18px;height:18px;min-height:0;margin:3px 0 0;accent-color:var(--text)}.set .d{font-size:13px;color:var(--muted);margin-top:6px}@media (max-width:720px){.set{grid-template-columns:1fr;gap:14px}}</style>
<form id="sf" class="set"><div><h2>Your business</h2><p class="d">Printed on every invoice.</p></div><div>
  <div class="grid2 field"><div><label for="s-name">Workspace name</label><input id="s-name" name="name" required maxlength="120" value="${escape(ws.name)}"></div>
  <div><label for="s-sender">Name clients see</label><input id="s-sender" name="sender_name" required maxlength="120" value="${escape(ws.sender_name)}"></div></div>
  <div class="grid2 field"><div><label for="s-email">Your email</label><input id="s-email" name="email" type="email" required value="${escape(ws.email)}"><div class="hint small faint" style="margin-top:6px">Client replies come here.</div></div>
  <div><label for="s-upi">Default UPI id</label><input id="s-upi" name="upi_id" maxlength="120" placeholder="name@okhdfc" autocapitalize="off" value="${escape(ws.upi_id ?? "")}"><div class="hint small faint" style="margin-top:6px">Used on every pay page unless an invoice has its own.</div></div></div>
  <div class="row" style="margin-top:22px"><button class="btn btn-primary" type="submit">Save</button><span class="small" id="s-msg" role="status"></span></div>
</div></form>

${msmeSection(ws, o.bankRate ?? DEFAULT_BANK_RATE)}

<section class="set"><div><h2>Claude connector</h2><p class="d">Add it once in Claude.</p></div><div>
  <p class="muted small" style="margin-bottom:12px">In Claude, go to <b style="color:var(--text);font-weight:500">Settings</b>, then <b style="color:var(--text);font-weight:500">Connectors</b>, then <b style="color:var(--text);font-weight:500">Add custom connector</b>, and paste this. Anyone holding it can create drafts in your workspace, so keep it private. Claude can't send emails. Only you can.</p>
  <div class="copy"><input id="mcp" readonly value="${escape(mcpUrl)}" onclick="this.select()" aria-label="Connector URL"><button class="btn" type="button" data-copy="mcp">Copy</button></div>
  <p class="small muted" style="margin-top:12px">It stays the same every time you sign in as <b style="font-weight:500;color:var(--text)">${escape(ws.email)}</b>, so you add it to Claude once. A different email means a different workspace and a different address. The last part of this address is your login key. Use it at <a href="/login">/login</a> on another device.</p>
</div></section>

<section class="set" id="claude-send"><div><h2>Sending</h2><p class="d">Who can email your clients.</p></div><div>
  <label class="decl" style="display:grid;grid-template-columns:22px 1fr;gap:12px;align-items:start;cursor:pointer;margin-top:0"><input type="checkbox" id="cs" ${ws.claude_can_send ? "checked" : ""}><span class="small" style="line-height:1.6"><b style="font-weight:500">Let Claude send for me</b><br><span class="muted">When this is on and you ask Claude to send an invoice or nudge a client, it confirms the invoice and the client's email with you, then sends. When it's off, only you can send, by pressing Send here in Chaser. Anyone holding your connector link could send emails while it's on, so keep that link private.</span></span></label>
  <p class="small" id="cs-msg" role="status" style="margin-top:10px">${ws.claude_can_send ? "On: Claude can send after confirming with you." : "Off: only you can send."}</p>
</div></section>

<section class="set" id="email"><div><h2>Email</h2><p class="d">${o.gmail ? "Your Gmail" : o.demo || simulated ? "Test mode" : "Live"}</p></div><div>
  ${emailSection(ws, o, simulated)}
</div></section>
</div>`;
  const MS = {
    biz: ws.name,
    yes: declarationText("\u0001", "\u0002", "\u0003", "\u0004"),
    no: notRegisteredText(ws.name),
    saved: { declared: !!ws.msme_declared_at, u: ws.msme_udyam ?? "", s: ws.msme_size ?? "", a: ws.msme_activity ?? "" },
  };
  const script = `var MS=${jsonForScript(MS)};
document.getElementById('sf').addEventListener('submit',function(e){e.preventDefault();var f=e.target,m=document.getElementById('s-msg');var data={};
['name','sender_name','email','upi_id'].forEach(function(k){data[k]=f.elements[k].value.trim()});
fetch('/api/settings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}).then(function(r){return r.json()}).then(function(d){
if(d.error){m.style.color='var(--danger)';m.textContent=d.error}else{m.style.color='var(--ok)';m.textContent='Saved';flash('Settings saved')}}).catch(function(){m.textContent='Could not save'})});
var mf=document.getElementById('mf'),SAVED=MS.saved;
function mval(n){return mf.elements[n].value}
function mtidy(u){var x=u.toUpperCase().replace(/[^A-Z0-9]/g,''),m=x.match(/^UDYAM([A-Z]{2})(\\d{2})(\\d{7})$/);return m?'UDYAM-'+m[1]+'-'+m[2]+'-'+m[3]:u.trim().toUpperCase()}
function msync(){var u=mtidy(mval('msme_udyam')),cur={u:u,s:mval('msme_size'),a:mval('msme_activity')};
var same=SAVED.declared&&cur.u===SAVED.u&&cur.s===SAVED.s&&cur.a===SAVED.a&&(u!==''||SAVED.u==='');
document.getElementById('m-decl').hidden=same;
document.getElementById('m-text').textContent=u?MS.yes.replace('\\u0001',MS.biz).replace('\\u0002',u).replace('\\u0003',cur.s||'[size]').replace('\\u0004',cur.a||'[activity]'):MS.no}
mf.addEventListener('input',function(){document.getElementById('m-ok').checked=false;msync()});mf.addEventListener('change',msync);
mf.addEventListener('submit',function(e){e.preventDefault();var m=document.getElementById('m-msg');
var data={msme_udyam:mval('msme_udyam').trim(),msme_size:mval('msme_size'),msme_activity:mval('msme_activity'),declare:document.getElementById('m-ok').checked};
fetch('/api/settings/msme',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}).then(function(r){return r.json()}).then(function(d){
if(d.error){m.style.color='var(--danger)';m.textContent=d.error;return}try{sessionStorage.setItem('flash',d.covered?'MSME protection is on':'Saved')}catch(x){}location.reload()}).catch(function(){m.textContent='Could not save'})});
msync();
var cs=document.getElementById('cs');cs.addEventListener('change',function(){var on=cs.checked;cs.disabled=true;
fetch('/api/settings/claude-send',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({enabled:on})}).then(function(r){return r.json()}).then(function(d){cs.disabled=false;
if(d.error){cs.checked=!on;flash(d.error,true);return}document.getElementById('cs-msg').textContent=on?'On: Claude can send after confirming with you.':'Off: only you can send.';flash(on?'Claude can now send for you':'Only you can send now')}).catch(function(){cs.disabled=false;cs.checked=!on;flash('Could not save. Please try again.',true)})});
var off=document.getElementById('gm-off');if(off)off.addEventListener('click',function(){if(!off.classList.contains('armed')){off.classList.add('armed');off.dataset.o=off.textContent;off.textContent=off.dataset.arm;setTimeout(function(){off.classList.remove('armed');off.textContent=off.dataset.o},4000);return}off.disabled=true;
fetch('/api/gmail/disconnect',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}).then(function(r){if(!r.ok)throw 0;location.href='/app/settings?gmail=disconnected'}).catch(function(){off.disabled=false;flash('Could not disconnect. Please try again.',true)})});`;
  return page({ title: "Settings · Chaser", nav: "settings", wsName: ws.name, body, script });
}
