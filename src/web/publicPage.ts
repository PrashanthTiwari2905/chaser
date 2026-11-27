// /i/:publicId: the client-facing invoice and UPI pay page. No login. Everything escaped.
import qrcode from "qrcode-generator";
import type { Workspace } from "../env";
import type { InvoiceRow, ItemRow } from "../db";
import { formatINR, rupeesPlain } from "../services/money";
import { fmtDate, todayIST, daysBetween } from "../services/dates";
import { page, escape, jsonForScript, LOGO } from "./layout";

/** Crisp, theme-proof QR as a single SVG path (always dark-on-white so every scanner reads it). */
export function qrSvg(data: string, size = 200): string {
  const qr = qrcode(0, "M");
  qr.addData(data, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  const m = 2; // quiet zone in modules
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  const vb = n + m * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb} ${vb}" width="${size}" height="${size}" shape-rendering="crispEdges" role="img" aria-label="UPI payment QR code"><rect width="${vb}" height="${vb}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

export function upiLink(ws: Workspace, inv: InvoiceRow): string {
  const q = [
    `pa=${encodeURIComponent(ws.upi_id ?? "")}`,
    `pn=${encodeURIComponent(ws.sender_name)}`,
    `am=${rupeesPlain(inv.total_paise)}`,
    `cu=INR`,
    `tn=${encodeURIComponent(inv.number)}`,
  ];
  return `upi://pay?${q.join("&")}`;
}

function ribbon(inv: InvoiceRow): { cls: string; text: string } {
  if (inv.status === "paid") return { cls: "paid", text: "Paid · thank you" };
  if (inv.status === "cancelled") return { cls: "cancelled", text: "This invoice was cancelled" };
  const n = daysBetween(todayIST(), inv.due_date);
  if (n === 0) return { cls: "due", text: "Due today" };
  if (n > 0) return { cls: "due", text: `Due in ${n} day${n === 1 ? "" : "s"}` };
  return { cls: "overdue", text: `Overdue by ${-n} day${n === -1 ? "" : "s"}` };
}

const STYLE = `<style>
body{background:var(--bg)}
.doc{max-width:780px;margin:0 auto;padding:28px 16px 48px}
.rib{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 18px;border-radius:12px 12px 0 0;font-weight:700;font-size:15px}
.rib.due{background:var(--info-soft);color:var(--info)}.rib.overdue{background:var(--danger-soft);color:var(--danger)}.rib.paid{background:var(--accent-soft);color:var(--accent)}.rib.cancelled{background:var(--surface-2);color:var(--muted)}
.paper{border-radius:0 0 12px 12px;border-top:0}
.ihead{display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap}
.from{font-size:22px;font-weight:700;letter-spacing:-.01em}
.lbl{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--faint);font-weight:600}
.meta{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin:26px 0}
.lines th:last-child,.lines td:last-child{text-align:right}.lines td{font-variant-numeric:tabular-nums}
.grand{display:flex;justify-content:space-between;align-items:baseline;padding:16px 14px 0;border-top:2px solid var(--text);margin-top:4px}
.grand b{font-size:28px;letter-spacing:-.02em}
.pay{display:grid;grid-template-columns:auto 1fr;gap:22px;align-items:center;margin-top:18px}
.qr{background:#fff;border-radius:12px;padding:8px;border:1px solid var(--border);line-height:0}
.qr svg{width:188px;height:188px}
.preview{background:var(--warn-soft);color:var(--text);padding:10px 16px;border-radius:10px;margin-bottom:14px;font-size:14px}
.thanks{display:none}.claimed .thanks{display:block}.claimed .claim-btn{display:none}
@media (max-width:620px){.meta{grid-template-columns:1fr 1fr}.pay{grid-template-columns:1fr;justify-items:center;text-align:center}.from{font-size:19px}.grand b{font-size:24px}}
@media print{body{background:#fff;color:#000}.noprint{display:none!important}.card{box-shadow:none;border-color:#ddd}.doc{padding:0}.rib{border:1px solid #ddd}}
</style>`;

export function publicPage(ws: Workspace, inv: InvoiceRow, items: ItemRow[], opts: { ownerPreview: boolean }): string {
  const rb = ribbon(inv);
  const payable = inv.status === "sent" || (opts.ownerPreview && inv.status === "draft");
  const showUpi = payable && inv.currency === "INR" && !!ws.upi_id;
  const link = showUpi ? upiLink(ws, inv) : "";
  const claimed = !!inv.client_claimed_paid_at && inv.status === "sent";

  const rows = items
    .map(
      (it) => `<tr><td>${escape(it.description)}</td><td class="hide-sm">${escape(it.quantity)}</td><td class="hide-sm">${escape(formatINR(it.unit_price_paise))}</td><td>${escape(formatINR(Math.round(it.quantity * it.unit_price_paise)))}</td></tr>`,
    )
    .join("");

  const payBlock = !payable
    ? ""
    : `<section class="card pad noprint${claimed ? " claimed" : ""}" id="paybox" style="margin-top:16px">
  <h2>Pay ${escape(formatINR(inv.total_paise))}</h2>
  ${
    showUpi
      ? `<div class="pay"><div class="qr">${qrSvg(link)}</div><div>
      <p class="muted">Scan with any UPI app (GPay, PhonePe, Paytm, BHIM), or tap below on your phone.</p>
      <a class="btn btn-primary" style="margin-top:14px" href="${escape(link)}">Pay with UPI app</a>
      <p class="small muted" style="margin-top:12px">UPI id: <span class="mono" id="upi">${escape(ws.upi_id)}</span> <button class="btn btn-sm btn-ghost" data-copy="upi">Copy</button></p></div></div>`
      : `<p class="muted" style="margin-top:6px">Please pay using the details in the notes above, or reply to the invoice email.</p>`
  }
  <div style="margin-top:18px;padding-top:16px;border-top:1px solid var(--border)">
    <button class="btn claim-btn" id="claim" type="button">I've paid</button>
    <p class="thanks banner banner-ok" role="status">Thanks, ${escape(ws.sender_name)} will confirm your payment.</p>
  </div>
</section>`;

  const body = `<div class="doc">
${opts.ownerPreview && inv.status === "draft" ? `<div class="preview noprint"><b>Preview.</b> Your client can't see this page until you press Send. Visits by you aren't counted as views.</div>` : ""}
<div class="rib ${rb.cls}"><span>${escape(rb.text)}</span><span class="noprint row" style="gap:8px"><button class="btn btn-sm" onclick="window.print()">Download PDF</button></span></div>
<article class="card pad paper">
  <div class="ihead"><div><div class="from">${escape(ws.sender_name)}</div><div class="muted small">${escape(ws.email)}</div></div>
  <div style="text-align:right"><div class="lbl">Invoice</div><div class="mono" style="font-size:16px;font-weight:700">${escape(inv.number)}</div></div></div>
  <div class="meta"><div><div class="lbl">Billed to</div><div style="font-weight:600;margin-top:3px">${escape(inv.client_name)}</div></div>
  <div><div class="lbl">Issued</div><div style="margin-top:3px">${escape(fmtDate(inv.issue_date))}</div></div>
  <div><div class="lbl">Due</div><div style="margin-top:3px;font-weight:600">${escape(fmtDate(inv.due_date))}</div></div></div>
  <h2 style="margin-bottom:10px">${escape(inv.title)}</h2>
  <table class="lines"><thead><tr><th>Description</th><th class="hide-sm">Qty</th><th class="hide-sm">Rate</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="grand"><span class="muted">Total due</span><b class="num">${escape(formatINR(inv.total_paise))}</b></div>
  ${inv.notes ? `<div style="margin-top:24px"><div class="lbl">Notes</div><p style="margin-top:6px;white-space:pre-wrap">${escape(inv.notes)}</p></div>` : ""}
</article>
${payBlock}
<p class="center faint small" style="margin-top:26px"><span style="display:inline-flex;align-items:center;gap:6px;vertical-align:middle">${LOGO.replace('width="26" height="26"', 'width="16" height="16"')} Sent via Chaser on behalf of ${escape(ws.sender_name)}</span></p>
</div>`;

  const script = `var b=document.getElementById('claim');if(b)b.addEventListener('click',function(){b.disabled=true;
fetch('/api/public/'+${jsonForScript(inv.public_id)}+'/claimed',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})
.then(function(r){if(!r.ok)throw 0;document.getElementById('paybox').classList.add('claimed')}).catch(function(){b.disabled=false;flash('Something went wrong. Please try again.',true)})});`;

  return page({ title: `Invoice ${inv.number} from ${ws.sender_name}`, body, bare: true, head: STYLE, script });
}

export function notAvailablePage(): string {
  return page({
    title: "Not available",
    bare: true,
    body: `<div class="doc center" style="padding:90px 16px"><div style="display:inline-block">${LOGO}</div><h1 style="margin-top:16px">Not available</h1><p class="muted" style="margin-top:8px">This invoice link doesn't exist or isn't ready yet. Please check with the sender.</p></div>`,
    head: STYLE,
  });
}
