// /app/invoices/:number: review and edit a Claude-drafted invoice, send it, and watch the timeline.
import type { Workspace } from "../env";
import type { InvoiceDetail } from "../services/invoices";
import { toRupees, formatINR } from "../services/money";
import { fmtDate, fmtDateTime, todayIST } from "../services/dates";
import { page, escape, jsonForScript } from "./layout";
import { EDITOR_SCRIPT } from "./editorScript";

interface EventView {
  type: string;
  when: string;
  by: string;
  msg: string;
  email?: { to: string; subject: string; text: string; simulated: boolean };
}

function eventsForClient(d: InvoiceDetail): EventView[] {
  return d.events.map((e) => {
    let p: { by?: string; msg?: string; email?: EventView["email"] } = {};
    try {
      p = JSON.parse(e.detail || "{}");
    } catch {
      p = { msg: e.detail ?? "" };
    }
    return { type: e.type, when: fmtDateTime(e.created_at), by: p.by ?? "", msg: p.msg ?? "", email: p.email };
  });
}

export function editorState(d: InvoiceDetail, publicUrl: string, simulatedEmail: boolean) {
  const inv = d.invoice;
  const createdBy = d.events.find((e) => e.type === "created")?.detail?.includes('"claude"') ? "claude" : "you";
  return {
    number: inv.number,
    rawStatus: inv.status,
    status: d.status,
    editable: inv.status === "draft" || inv.status === "sent",
    createdBy,
    clientName: inv.client_name,
    clientEmail: inv.client_email ?? "",
    title: inv.title,
    notes: inv.notes ?? "",
    issueDate: inv.issue_date,
    dueDate: inv.due_date,
    total: formatINR(inv.total_paise),
    items: d.items.map((it) => ({ description: it.description, quantity: it.quantity, unit_price: toRupees(it.unit_price_paise) })),
    reminders: [...d.reminders]
      .sort((a, b) => a.position - b.position)
      .map((r) => ({
        days_from_due: r.days_from_due,
        tone: r.tone,
        subject: r.subject,
        body: r.body,
        status: r.status,
        locked: r.status === "sent",
        sentAt: fmtDateTime(r.sent_at),
        sendOn: fmtDate(r.send_on),
      })),
    events: eventsForClient(d),
    publicUrl,
    views: inv.view_count,
    firstViewed: fmtDateTime(inv.first_viewed_at),
    sentAt: fmtDateTime(inv.sent_at),
    paidAt: fmtDateTime(inv.paid_at),
    claimedAt: inv.status === "sent" ? fmtDateTime(inv.client_claimed_paid_at) : "",
    today: todayIST(),
    simulatedEmail,
  };
}

const STYLE = `<style>
.ed{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:20px;align-items:start}
@media (max-width:900px){.ed{grid-template-columns:1fr}.side{order:-1}}
.sec h2{font-size:15px;margin-bottom:14px}
.items{width:100%}.items td{padding:6px 4px;border:0;vertical-align:top}.items th{padding:4px;border:0}
.items .q{width:80px}.items .p{width:130px}.items .a{width:120px;text-align:right;padding-top:15px;font-variant-numeric:tabular-nums}.items .x{width:36px}
.totalrow{display:flex;justify-content:flex-end;gap:16px;align-items:baseline;padding:14px 4px 0;border-top:1px solid var(--border);margin-top:8px}
.totalrow b{font-size:22px;letter-spacing:-.02em}
.rem{border:1px solid var(--border);border-radius:10px;padding:14px;background:var(--surface)}.rem+.rem{margin-top:12px}
.rem.locked{background:var(--surface-2)}
.rem-h{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px}
.rem-grid{display:grid;grid-template-columns:120px 140px 1fr;gap:10px}
@media (max-width:620px){.rem-grid{grid-template-columns:1fr 1fr}.rem-grid .subj{grid-column:1/-1}.items .p{width:100px}.items .a{display:none}}
.preview{white-space:pre-wrap;background:var(--surface-2);border-radius:8px;padding:12px;font-size:14px;margin-top:10px}
.side .card+.card{margin-top:16px}
.kv{display:flex;justify-content:space-between;gap:10px;font-size:14px;padding:6px 0}.kv span:first-child{color:var(--muted)}
.actions{display:grid;gap:8px}
.tl{list-style:none;margin:0;padding:0}.tl li{position:relative;padding:0 0 14px 22px;font-size:14px}
.tl li::before{content:"";position:absolute;left:4px;top:7px;width:8px;height:8px;border-radius:50%;background:var(--border-strong)}
.tl li::after{content:"";position:absolute;left:7.5px;top:18px;bottom:0;width:1px;background:var(--border)}.tl li:last-child::after{display:none}
.tl li.t-sent::before,.tl li.t-reminder_sent::before{background:var(--info)}.tl li.t-viewed::before{background:var(--violet)}.tl li.t-paid::before{background:var(--accent)}
.tl li.t-claimed_paid::before{background:var(--warn)}.tl li.t-email_failed::before{background:var(--danger)}
.tl details{margin-top:6px}.tl summary{cursor:pointer;color:var(--accent);font-size:13px;font-weight:600}
.mail{margin-top:8px;border:1px solid var(--border);border-radius:8px;padding:10px 12px;background:var(--surface-2);font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere}
.hint{font-size:12px;color:var(--faint);margin-top:4px}
.ph{display:inline-block;font-family:ui-monospace,monospace;font-size:11.5px;background:var(--surface-2);border:1px solid var(--border);border-radius:5px;padding:0 5px;margin:2px 2px 0 0;cursor:pointer}
.savebar{position:sticky;bottom:0;z-index:5;margin-top:16px;padding:12px 16px;border-radius:12px;background:var(--text);color:var(--bg);display:none;align-items:center;justify-content:space-between;gap:12px}
.savebar.show{display:flex}.savebar .btn{border-color:transparent}
.err-inline{color:var(--danger);font-size:13px;margin-top:8px}
@media print{.topbar,.side,.savebar{display:none!important}}
</style>`;

export function editorPage(ws: Workspace, d: InvoiceDetail, publicUrl: string, simulatedEmail: boolean): string {
  const state = editorState(d, publicUrl, simulatedEmail);
  const body = `
<p class="small"><a href="/app">← All invoices</a></p>
<div class="row between" style="margin:10px 0 20px"><div><h1><span class="mono" style="font-size:inherit">${escape(d.invoice.number)}</span> · ${escape(d.invoice.client_name)}</h1>
<p class="muted" style="margin-top:4px">${escape(d.invoice.title)}</p></div><div id="head-chips"></div></div>
<div id="banners" class="stack" style="margin-bottom:16px"></div>
<div class="ed">
  <div id="form" class="stack"></div>
  <aside class="side" id="side"></aside>
</div>
<div class="savebar" id="savebar" role="region" aria-label="Unsaved changes"><span>You have unsaved changes</span>
<span class="row" style="gap:8px"><button class="btn btn-sm btn-ghost" style="color:inherit" data-act="discard">Discard</button><button class="btn btn-sm btn-primary" data-act="save">Save changes</button></span></div>`;
  return page({
    title: `${d.invoice.number} · ${d.invoice.client_name} · Chaser`,
    nav: "dashboard",
    wsName: ws.name,
    head: STYLE,
    body,
    script: `var S=${jsonForScript(state)};\n${EDITOR_SCRIPT}`,
  });
}
