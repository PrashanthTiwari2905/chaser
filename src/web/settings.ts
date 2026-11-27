// /app/settings: business details used on emails and the pay page, plus the Claude connector URL.
import type { Workspace } from "../env";
import { page, escape } from "./layout";

export function settingsPage(ws: Workspace, mcpUrl: string, simulated: boolean): string {
  const body = `<div class="narrow" style="margin:0 auto">
<h1>Settings</h1><p class="muted" style="margin:4px 0 22px">These details appear on your invoices, pay page and emails.</p>
<form class="card pad" id="sf">
  <div class="grid2"><div><label for="s-name">Workspace name</label><input id="s-name" name="name" required maxlength="120" value="${escape(ws.name)}"></div>
  <div><label for="s-sender">Sender name <span class="faint">(shown to clients)</span></label><input id="s-sender" name="sender_name" required maxlength="120" value="${escape(ws.sender_name)}"></div></div>
  <div class="grid2 field"><div><label for="s-email">Your email <span class="faint">(client replies go here)</span></label><input id="s-email" name="email" type="email" required value="${escape(ws.email)}"></div>
  <div><label for="s-upi">UPI id</label><input id="s-upi" name="upi_id" maxlength="120" placeholder="name@okhdfc" autocapitalize="off" value="${escape(ws.upi_id ?? "")}"><div class="hint small faint" style="margin-top:4px">Adds a scan-to-pay QR to every pay page.</div></div></div>
  <div class="row" style="margin-top:18px"><button class="btn btn-primary" type="submit">Save settings</button><span class="small" id="s-msg" role="status"></span></div>
</form>

<section class="card pad" style="margin-top:16px">
  <h2>Claude connector</h2><p class="muted small" style="margin:6px 0 14px">Add this URL in Claude under <b>Settings → Connectors → Add custom connector</b>. Anyone with it can create drafts in your workspace, so keep it private. Claude can never send emails; only you can.</p>
  <div class="copy"><input id="mcp" readonly value="${escape(mcpUrl)}" onclick="this.select()"><button class="btn" type="button" data-copy="mcp">Copy</button></div>
  <p class="small muted" style="margin-top:14px">Your login key is the last part of this URL. Paste it at <a href="/login">/login</a> on another device.</p>
</section>

<section class="card pad" style="margin-top:16px">
  <h2>Email delivery</h2>
  <p class="muted small" style="margin-top:6px">${
    simulated
      ? "Simulated mode: every invoice and reminder is fully rendered and saved to the invoice timeline, but not delivered. Great for trying Chaser safely."
      : "Live: invoices and reminders are delivered to your clients, with replies going to your email."
  }</p>
</section>
</div>`;
  const script = `document.getElementById('sf').addEventListener('submit',function(e){e.preventDefault();var f=e.target,m=document.getElementById('s-msg');var data={};
['name','sender_name','email','upi_id'].forEach(function(k){data[k]=f.elements[k].value.trim()});
fetch('/api/settings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}).then(function(r){return r.json()}).then(function(d){
if(d.error){m.style.color='var(--danger)';m.textContent=d.error}else{m.style.color='var(--accent)';m.textContent='Saved';flash('Settings saved')}}).catch(function(){m.textContent='Could not save'})});`;
  return page({ title: "Settings · Chaser", nav: "settings", wsName: ws.name, body, script });
}
