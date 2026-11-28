// /app/invoices/:number: review and edit a Claude-drafted invoice, send it, and watch the timeline.
import type { Workspace } from "../env";
import type { InvoiceDetail } from "../services/invoices";
import { toRupees, formatINR } from "../services/money";
import { fmtDate, fmtDateTime, todayIST } from "../services/dates";
import { page, escape, jsonForScript } from "./layout";
import { EDITOR_SCRIPT } from "./editorScript";
import type { MsmeInfo } from "../services/msme";

/** What the side panel shows about the legal pay-by date. */
function msmeForClient(m: MsmeInfo | null, status: string) {
  if (!m) return null;
  const paid = status === "paid";
  const when = m.late ? `${m.daysLate} day${m.daysLate === 1 ? "" : "s"}` : m.daysLeft === 0 ? "Today" : `${m.daysLeft} day${m.daysLeft === 1 ? "" : "s"}`;
  const note = paid
    ? m.late ? `Paid ${m.daysLate} day${m.daysLate === 1 ? "" : "s"} after the legal date. Interest for the delay under Section 16 of the MSMED Act: about ${formatINR(m.interestPaise)}. You can ask the client for it.` : "Paid within the legal limit."
    : m.late ? `Shown to the client on the pay page and in every reminder: interest at ${m.annualRate}% a year, compounded monthly (MSMED Act, Section 16).`
    : "Shown on the pay page and in every email. If the client pays later, they lose this year's tax deduction on your invoice (Section 43B(h)) and interest starts.";
  return { deadline: fmtDate(m.deadline), late: m.late, paid, when, interest: formatINR(m.interestPaise), capped: m.capped && !paid, note };
}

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

export function editorState(d: InvoiceDetail, publicUrl: string, simulatedEmail: boolean, msme: MsmeInfo | null = null, msmeNudge = false) {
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
    upiId: inv.upi_id ?? "",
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
    claimRef: inv.status === "sent" && inv.client_claimed_paid_at ? inv.client_claim_ref ?? "" : "",
    claimRejectedAt: inv.status === "sent" && !inv.client_claimed_paid_at ? fmtDateTime(inv.claim_rejected_at) : "",
    today: todayIST(),
    simulatedEmail,
    msme: msmeForClient(msme, inv.status),
    msmeNudge,
  };
}

const STYLE = `<style>
.ed-head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin:14px 0 26px}
.ed-head h1{font-size:40px;font-weight:400}
.back{font-size:13px;color:var(--muted);text-decoration:none}.back:hover{color:var(--text)}
.ed{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:32px;align-items:start}
@media (max-width:940px){.ed{grid-template-columns:1fr}.side{order:-1}}
.doc{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius)}
.sec{padding:26px 28px}.sec+.sec{border-top:1px solid var(--border)}
.sec-h{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:18px}
.sec h2{font-size:21px;font-weight:400}
.items{width:100%}.items td{padding:5px 6px 5px 0;border:0;vertical-align:top}.items th{padding:0 6px 8px 0;border-bottom:0}
.items .q{width:80px}.items .p{width:140px}.items .a{width:120px;text-align:right;padding-top:14px;font-variant-numeric:tabular-nums}.items .x{width:36px}
.totalrow{display:flex;justify-content:flex-end;gap:18px;align-items:baseline;padding:16px 0 0;border-top:1px solid var(--text);margin-top:10px}
.totalrow b{font-family:var(--serif);font-weight:500;font-size:28px;letter-spacing:-.01em;border-bottom:3px double var(--text);line-height:1.15}
.track{position:relative;height:66px;margin:4px 8px 26px}
.track .ln{position:absolute;left:0;right:0;top:28px;border-top:1px solid var(--border-strong)}
.track .mk{position:absolute;top:0;transform:translateX(-50%);text-align:center;font-family:var(--mono);font-size:11px;color:var(--muted);white-space:nowrap}
.track .mk i{display:block;width:11px;height:11px;margin:9px auto 7px;border-radius:50%;background:var(--surface);border:2px solid var(--text)}
.track .mk.sent i{background:var(--text)}.track .mk.skipped i,.track .mk.cancelled i{border-color:var(--faint);border-style:dashed}
.track .mk.due{color:var(--text);font-weight:500}.track .mk.due i{width:3px;height:19px;border:0;border-radius:0;background:var(--text);margin:5px auto 3px}
.track .mk.today{color:var(--accent)}.track .mk.today i{width:1px;height:23px;border:0;border-radius:0;background:var(--accent);margin:3px auto 1px}
.rem{display:grid;grid-template-columns:96px minmax(0,1fr);gap:20px;padding:20px 0;border-top:1px solid var(--border)}
.rem .when{font-family:var(--serif);font-size:22px;line-height:1.1}
.rem .when small{display:block;font-family:var(--mono);font-size:11px;color:var(--faint);margin-top:6px;letter-spacing:.02em}
.rem.locked .body{color:var(--muted)}
.rem-h{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px;min-height:30px}
.rem-grid{display:grid;grid-template-columns:110px 130px 1fr;gap:10px}
@media (max-width:620px){.sec{padding:22px 18px}.rem{grid-template-columns:1fr;gap:8px}.rem-grid{grid-template-columns:1fr 1fr}.rem-grid .subj{grid-column:1/-1}.items .p{width:100px}.items .a{display:none}.ed-head h1{font-size:30px}}
.preview{white-space:pre-wrap;background:var(--bg);border:1px solid var(--border);border-radius:var(--radius);padding:14px 16px;font-size:14px;margin-top:10px;line-height:1.6}
.side{position:sticky;top:20px}
.side>*+*{margin-top:20px}
.panel{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:20px}
.big{font-family:var(--serif);font-size:38px;letter-spacing:-.02em;line-height:1;margin-top:14px;font-variant-numeric:lining-nums tabular-nums}
.kv{display:flex;justify-content:space-between;gap:10px;font-size:14px;padding:8px 0;border-top:1px solid var(--border)}.kv span:first-child{color:var(--muted)}
.actions{display:grid;gap:8px}
.tl{list-style:none;margin:0;padding:0}.tl li{position:relative;padding:0 0 16px 20px;font-size:14px}
.tl li::before{content:"";position:absolute;left:0;top:7px;width:7px;height:7px;border-radius:50%;background:var(--surface);border:1.5px solid var(--faint)}
.tl li::after{content:"";position:absolute;left:4px;top:18px;bottom:2px;width:1px;background:var(--border)}.tl li:last-child::after{display:none}
.tl li.t-sent::before,.tl li.t-reminder_sent::before{background:var(--text);border-color:var(--text)}.tl li.t-viewed::before{border-color:var(--info);background:var(--info)}.tl li.t-paid::before{background:var(--ok);border-color:var(--ok)}
.tl li.t-claimed_paid::before{background:var(--warn);border-color:var(--warn)}.tl li.t-claim_rejected::before{background:var(--danger);border-color:var(--danger)}.tl li.t-email_failed::before{background:var(--danger);border-color:var(--danger)}
.tl .when{font-family:var(--mono);font-size:11px;color:var(--faint);margin-top:1px}
.tl details{margin-top:6px}.tl summary{cursor:pointer;font-size:13px;color:var(--muted);text-decoration:underline;text-decoration-color:var(--border-strong);text-underline-offset:3px}
.mail{margin-top:8px;border:1px solid var(--border);border-radius:var(--radius);padding:12px 14px;background:var(--bg);font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.55}
.hint{font-size:12px;color:var(--faint);margin-top:6px}
.ph{display:inline-block;font-family:var(--mono);font-size:11.5px;background:var(--bg);border:1px solid var(--border);border-radius:3px;padding:0 5px;margin:2px 3px 0 0;cursor:pointer;color:var(--muted)}.ph:hover{border-color:var(--text);color:var(--text)}
.savebar{position:sticky;bottom:16px;z-index:5;margin-top:20px;padding:10px 12px 10px 18px;border-radius:var(--radius);background:var(--ink-btn);color:var(--ink-btn-text);display:none;align-items:center;justify-content:space-between;gap:12px;box-shadow:0 12px 30px rgba(0,0,0,.2)}
.savebar.show{display:flex}.savebar .btn{border-color:transparent}.savebar .btn-primary{background:var(--accent);color:#fff}
.err-inline{color:var(--danger);font-size:13px}.err-inline:empty{display:none}
#banners:empty{display:none}
@media print{.topbar,.side,.savebar{display:none!important}}
</style>`;

export function editorPage(ws: Workspace, d: InvoiceDetail, publicUrl: string, simulatedEmail: boolean, msme: MsmeInfo | null = null): string {
  const state = { ...editorState(d, publicUrl, simulatedEmail, msme, !ws.msme_udyam), defaultUpi: ws.upi_id ?? "" };
  const body = `
<a class="back" href="/app">← All invoices</a>
<div class="ed-head"><div><p class="label">${escape(d.invoice.number)}</p><h1 style="margin-top:8px">${escape(d.invoice.client_name)}</h1>
<p class="muted" style="margin-top:6px">${escape(d.invoice.title)}</p></div><div id="head-chips"></div></div>
<div id="banners" class="stack" style="margin-bottom:22px"></div>
<div class="ed">
  <div><div id="form" class="doc"></div>
  <div class="savebar" id="savebar" role="region" aria-label="Unsaved changes"><span>You have unsaved changes</span>
  <span class="row" style="gap:8px"><button class="btn btn-sm btn-ghost" style="color:inherit" data-act="discard">Discard</button><button class="btn btn-sm btn-primary" data-act="save">Save changes</button></span></div></div>
  <aside class="side" id="side"></aside>
</div>`;
  return page({
    title: `${d.invoice.number} · ${d.invoice.client_name} · Chaser`,
    nav: "dashboard",
    wsName: ws.name,
    head: STYLE,
    body,
    script: `var S=${jsonForScript(state)};\n${EDITOR_SCRIPT}`,
  });
}
