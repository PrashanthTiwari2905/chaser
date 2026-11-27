// /app/settings: business details used on emails and the pay page, plus the Claude connector URL.
import type { Workspace } from "../env";
import { page, escape, googleButton } from "./layout";

export interface SettingsOpts {
  google: boolean; // Google OAuth configured on this server
  gmail: string | null; // connected Gmail address
  demo: boolean;
  smtp?: string | null; // Chaser sends through this Gmail (App Password); Connect Gmail is then hidden
  notice: string | null; // ?gmail=… after the OAuth round trip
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
.set h2{font-size:20px;font-weight:400}.set .d{font-size:13px;color:var(--muted);margin-top:6px}@media (max-width:720px){.set{grid-template-columns:1fr;gap:14px}}</style>
<form id="sf" class="set"><div><h2>Your business</h2><p class="d">Printed on every invoice.</p></div><div>
  <div class="grid2 field"><div><label for="s-name">Workspace name</label><input id="s-name" name="name" required maxlength="120" value="${escape(ws.name)}"></div>
  <div><label for="s-sender">Name clients see</label><input id="s-sender" name="sender_name" required maxlength="120" value="${escape(ws.sender_name)}"></div></div>
  <div class="grid2 field"><div><label for="s-email">Your email</label><input id="s-email" name="email" type="email" required value="${escape(ws.email)}"><div class="hint small faint" style="margin-top:6px">Client replies come here.</div></div>
  <div><label for="s-upi">UPI id</label><input id="s-upi" name="upi_id" maxlength="120" placeholder="name@okhdfc" autocapitalize="off" value="${escape(ws.upi_id ?? "")}"><div class="hint small faint" style="margin-top:6px">Adds a scan-to-pay QR to every pay page.</div></div></div>
  <div class="row" style="margin-top:22px"><button class="btn btn-primary" type="submit">Save</button><span class="small" id="s-msg" role="status"></span></div>
</div></form>

<section class="set"><div><h2>Claude connector</h2><p class="d">Add it once in Claude.</p></div><div>
  <p class="muted small" style="margin-bottom:12px">In Claude, go to <b style="color:var(--text);font-weight:500">Settings</b>, then <b style="color:var(--text);font-weight:500">Connectors</b>, then <b style="color:var(--text);font-weight:500">Add custom connector</b>, and paste this. Anyone holding it can create drafts in your workspace, so keep it private. Claude can't send emails. Only you can.</p>
  <div class="copy"><input id="mcp" readonly value="${escape(mcpUrl)}" onclick="this.select()" aria-label="Connector URL"><button class="btn" type="button" data-copy="mcp">Copy</button></div>
  <p class="small muted" style="margin-top:12px">The last part of this address is your login key. Use it at <a href="/login">/login</a> on another device.</p>
</div></section>

<section class="set" id="email"><div><h2>Email</h2><p class="d">${o.gmail ? "Your Gmail" : o.demo || simulated ? "Test mode" : "Live"}</p></div><div>
  ${emailSection(ws, o, simulated)}
</div></section>
</div>`;
  const script = `document.getElementById('sf').addEventListener('submit',function(e){e.preventDefault();var f=e.target,m=document.getElementById('s-msg');var data={};
['name','sender_name','email','upi_id'].forEach(function(k){data[k]=f.elements[k].value.trim()});
fetch('/api/settings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}).then(function(r){return r.json()}).then(function(d){
if(d.error){m.style.color='var(--danger)';m.textContent=d.error}else{m.style.color='var(--ok)';m.textContent='Saved';flash('Settings saved')}}).catch(function(){m.textContent='Could not save'})});
var off=document.getElementById('gm-off');if(off)off.addEventListener('click',function(){if(!off.classList.contains('armed')){off.classList.add('armed');off.dataset.o=off.textContent;off.textContent=off.dataset.arm;setTimeout(function(){off.classList.remove('armed');off.textContent=off.dataset.o},4000);return}off.disabled=true;
fetch('/api/gmail/disconnect',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}).then(function(r){if(!r.ok)throw 0;location.href='/app/settings?gmail=disconnected'}).catch(function(){off.disabled=false;flash('Could not disconnect. Please try again.',true)})});`;
  return page({ title: "Settings · Chaser", nav: "settings", wsName: ws.name, body, script });
}
