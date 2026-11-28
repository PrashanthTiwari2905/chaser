// /i/:publicId: the client-facing invoice and UPI pay page. No login. Everything escaped.
import qrcode from "qrcode-generator";
import type { Workspace } from "../env";
import type { InvoiceRow, ItemRow } from "../db";
import { formatINR, rupeesPlain } from "../services/money";
import { fmtDate, todayIST, daysBetween } from "../services/dates";
import { page, escape, jsonForScript, LOGO } from "./layout";
import type { MsmeInfo } from "../services/msme";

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

/** The UPI id this invoice is paid into: its own, or the workspace default. */
export const upiFor = (ws: Workspace, inv: InvoiceRow): string | null => inv.upi_id || ws.upi_id || null;

export function upiLink(ws: Workspace, inv: InvoiceRow): string {
  const q = [
    `pa=${encodeURIComponent(upiFor(ws, inv) ?? "")}`,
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
.docw{max-width:820px;margin:0 auto;padding:28px 20px 56px}
.rib{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:0 2px 14px;font-size:14px}
.rib .st{display:inline-flex;align-items:center;gap:8px;font-weight:500}
.rib .st::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
.rib.due .st{color:var(--text)}.rib.overdue .st{color:var(--danger)}.rib.paid .st{color:var(--ok)}.rib.cancelled .st{color:var(--muted)}
.paper{position:relative;background:var(--surface);border:1px solid var(--border);box-shadow:0 1px 0 var(--border),0 24px 50px -30px rgba(40,30,10,.35);padding:48px 52px 44px}
.ihead{display:flex;justify-content:space-between;gap:24px;flex-wrap:wrap;align-items:flex-start}
.ttl{font-family:var(--serif);font-size:46px;line-height:1;letter-spacing:-.02em;font-weight:400}
.from{text-align:right;font-size:14px}.from b{font-weight:500;font-size:16px;display:block}
.meta{display:grid;grid-template-columns:1.3fr 1fr 1fr 1fr;gap:20px;margin:36px 0 30px;padding:16px 0;border-top:1px solid var(--text);border-bottom:1px solid var(--border)}
.meta .v{margin-top:5px;font-size:15px}
.for{font-family:var(--serif);font-size:22px;margin-bottom:12px}
.lines th{padding:8px 0;border-bottom:1px solid var(--border)}.lines td{padding:13px 0;font-variant-numeric:tabular-nums}
.lines th+th,.lines td+td{padding-left:16px}
.lines th:last-child,.lines td:last-child{text-align:right}
.grand{display:flex;justify-content:flex-end;align-items:baseline;gap:28px;padding:18px 0 0;border-top:1px solid var(--text);margin-top:2px}
.grand b{font-family:var(--serif);font-weight:500;font-size:34px;letter-spacing:-.015em;border-bottom:3px double var(--text);line-height:1.15}
.notes{margin-top:34px;padding-top:16px;border-top:1px solid var(--border);max-width:36em}
.grand .stamp{margin-right:auto;font-size:24px;align-self:center}
.stamp.paid{color:var(--ok)}.stamp.overdue{color:var(--danger)}.stamp.cancelled{color:var(--muted)}
.slip{margin-top:22px;background:var(--surface);border:1px solid var(--border);padding:28px 32px;border-top:1px dashed var(--border-strong)}
.slip h2{font-size:26px;font-weight:400}
.pay{display:grid;grid-template-columns:auto 1fr;gap:28px;align-items:center;margin-top:20px}
.qr{background:#fff;padding:8px;border:1px solid var(--border);line-height:0}
.qr svg{width:176px;height:176px}
.apps{font-size:13px;color:var(--faint);margin-top:12px}
.pay-desk .only-phone,.pay-phone .only-desk{display:none!important}
.pay-phone .pay{grid-template-columns:1fr;text-align:center;justify-items:center}
.pay-phone .qr{display:none}.pay-phone.showqr .qr{display:block}
.bigpay{display:flex;align-items:center;justify-content:center;width:100%;height:56px;font-size:17px;margin-top:6px}
.opening{font-size:13px;color:var(--muted);margin-top:10px}
.ref{max-width:230px;height:40px;font-family:var(--mono);font-size:14px;text-transform:uppercase}.ref::placeholder{text-transform:none;font-family:var(--sans,inherit)}
.claimrow{display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin-top:24px;padding-top:18px;border-top:1px solid var(--border)}
.preview{border-left:3px solid var(--warn);background:var(--warn-soft);padding:10px 16px;margin-bottom:18px;font-size:14px}
.thanks{display:none}.claimed .thanks{display:block}.claimed .claim-btn,.claimed .claim-q{display:none}
.legal{margin-top:22px;background:var(--surface);border:1px solid var(--border);border-left:3px solid var(--text);padding:22px 28px}
.legal.late{border-left-color:var(--danger)}
.legal h2{font-size:22px;font-weight:400;margin-top:8px;line-height:1.25}
.legal .facts{display:flex;gap:28px;flex-wrap:wrap;margin-top:16px;padding-top:14px;border-top:1px solid var(--border)}
.legal .facts b{display:block;font-family:var(--serif);font-weight:500;font-size:24px;margin-top:4px;font-variant-numeric:lining-nums tabular-nums}
.legal.late .facts .int b{color:var(--danger)}
.legal .fine{font-size:12px;color:var(--faint);margin-top:14px}
.by{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:30px;color:var(--faint);font-size:13px}
@media (max-width:680px){.legal{padding:20px}.paper{padding:30px 22px 28px}.ttl{font-size:36px}.from{text-align:left}.meta{grid-template-columns:1fr 1fr}.grand{flex-wrap:wrap;gap:16px}.grand .stamp{font-size:18px}
.slip{padding:22px 20px}.pay{grid-template-columns:1fr;justify-items:center;text-align:center}.grand b{font-size:28px}.lines th+th,.lines td+td{padding-left:10px}}
@media print{body{background:#fff;color:#000}.noprint{display:none!important}.paper{box-shadow:none;border:0;padding:0}.docw{padding:0}.stamp{mix-blend-mode:normal}}
</style>`;

/** The MSME panel: before the legal date, the client's tax deduction is at stake; after it, interest is running. */
function legalBlock(ws: Workspace, inv: InvoiceRow, m: MsmeInfo | null | undefined): string {
  if (!m || inv.status === "paid" || inv.status === "cancelled") return "";
  const who = `${escape(ws.sender_name)} is a registered ${m.size === "micro" ? "micro" : "small"} enterprise`;
  const fine = `<p class="fine">Registration number declared by ${escape(ws.sender_name)}; you can check it on <a href="https://udyamregistration.gov.in/" target="_blank" rel="noopener noreferrer">udyamregistration.gov.in</a>. ${m.capped ? "The due date above is later than the 45-day limit in Section 15 of the MSMED Act, so the legal date is 45 days from the invoice date. " : ""}General information, not legal advice. Section 43B(h) applies to buyers who claim this as a business expense.</p>`;
  if (!m.late) {
    const left = m.daysLeft === 0 ? "Today" : m.daysLeft === 1 ? "1 day" : `${m.daysLeft} days`;
    return `<section class="legal">
  <p class="label">Registered MSME · ${escape(m.udyam)}</p>
  <h2>Pay by ${escape(fmtDate(m.deadline))} to keep your tax deduction on this invoice.</h2>
  <p class="muted" style="margin-top:10px;max-width:40em">${who}. Under Section 43B(h) of the Income Tax Act, a business can deduct a payment to a micro or small enterprise in the year it was booked only if it's paid within the legal limit. Paid later, the deduction moves to the year you pay, and interest starts under the MSMED Act.</p>
  <div class="facts"><div><span class="label">Legal pay-by date</span><b>${escape(fmtDate(m.deadline))}</b></div><div><span class="label">Time left</span><b>${escape(left)}</b></div></div>
  ${fine}
</section>`;
  }
  return `<section class="legal late">
  <p class="label">Registered MSME · ${escape(m.udyam)}</p>
  <h2>The legal payment date for this invoice was ${escape(fmtDate(m.deadline))}.</h2>
  <p class="muted" style="margin-top:10px;max-width:40em">${who}. Under Section 16 of the MSMED Act, a late payment carries compound interest, added monthly, at three times the RBI bank rate (${m.annualRate}% a year). Under Section 43B(h), the tax deduction for this invoice now moves to the year it's paid.</p>
  <div class="facts"><div><span class="label">Days late</span><b>${m.daysLate}</b></div><div class="int"><span class="label">Interest so far</span><b>≈ ${escape(formatINR(m.interestPaise))}</b></div><div><span class="label">Invoice amount</span><b>${escape(formatINR(inv.total_paise))}</b></div></div>
  ${fine}
</section>`;
}

/** Rough phone check from the User-Agent; the page script refines it with the screen and pointer type. */
export const isPhoneUA = (ua: string) => /Android|iPhone|iPod|Mobile|Windows Phone|Opera Mini|IEMobile/i.test(ua) && !/iPad/i.test(ua);

export function publicPage(ws: Workspace, inv: InvoiceRow, items: ItemRow[], opts: { ownerPreview: boolean; msme?: MsmeInfo | null; phone?: boolean; autoPay?: boolean }): string {
  const rb = ribbon(inv);
  const payable = inv.status === "sent" || (opts.ownerPreview && inv.status === "draft");
  const showUpi = payable && inv.currency === "INR" && !!upiFor(ws, inv);
  const link = showUpi ? upiLink(ws, inv) : "";
  const claimed = !!inv.client_claimed_paid_at && inv.status === "sent";
  const stamp =
    inv.status === "paid" ? `<span class="stamp paid">Paid</span>`
    : inv.status === "cancelled" ? `<span class="stamp cancelled">Cancelled</span>`
    : rb.cls === "overdue" ? `<span class="stamp overdue">Overdue</span>` : "";

  const rows = items
    .map(
      (it) => `<tr><td>${escape(it.description)}</td><td class="hide-sm">${escape(it.quantity)}</td><td class="hide-sm">${escape(formatINR(it.unit_price_paise))}</td><td>${escape(formatINR(Math.round(it.quantity * it.unit_price_paise)))}</td></tr>`,
    )
    .join("");

  const rejected = !claimed && inv.status === "sent" && !!inv.claim_rejected_at;
  const amount = escape(formatINR(inv.total_paise));
  const upiId = escape(upiFor(ws, inv));
  // Computer: scan the QR with a phone. Phone: one big button that opens the UPI app (QR only on request).
  const payBlock = !payable
    ? ""
    : `<section class="slip noprint ${opts.phone ? "pay-phone" : "pay-desk"}${claimed ? " claimed" : ""}" id="paybox">
  <p class="label">Payment</p>
  <h2 style="margin-top:8px">Pay ${amount} to ${escape(ws.sender_name)}</h2>
  ${rejected ? `<div class="banner banner-warn" style="margin-top:14px"><div class="small"><b style="font-weight:500">${escape(ws.sender_name)} hasn't received your payment yet.</b> <span class="muted">Please check your UPI app. If the money went through, add the UPI reference (UTR) below and press "I've paid" again. If it didn't, you can pay now.</span></div></div>` : ""}
  ${
    showUpi
      ? `<div class="pay"><div class="qr">${qrSvg(link)}</div><div style="width:100%">
      <p class="muted only-desk">Open any UPI app on your phone and scan this code. The amount is filled in for you.</p>
      <a class="btn btn-primary bigpay only-phone" id="upi-go" href="${escape(link)}">Pay ${amount} with UPI app</a>
      <p class="opening only-phone" id="opening" hidden>Opening your UPI app… If nothing happens, tap the button above.</p>
      <p class="small muted" style="margin-top:14px">UPI id <span class="mono" id="upi" style="color:var(--text)">${upiId}</span> <button class="btn btn-sm btn-ghost" data-copy="upi">Copy</button></p>
      <p class="apps">GPay · PhonePe · Paytm · BHIM · any bank app</p>
      <p class="only-phone small" style="margin-top:6px"><button class="btn btn-sm btn-ghost" type="button" id="showqr">Paying from another phone? Show the QR code</button></p></div></div>`
      : `<p class="muted" style="margin-top:8px">Please pay using the details in the notes above, or reply to the email this came with.</p>`
  }
  <div class="claimrow">
    <span class="claim-q muted small">Already paid?</span>
    <input class="ref claim-q" id="ref" maxlength="40" placeholder="UPI reference (optional)" aria-label="UPI transaction reference (UTR), optional" autocomplete="off" spellcheck="false">
    <button class="btn claim-btn" id="claim" type="button">I've paid</button>
    <p class="thanks banner banner-ok" role="status" style="flex:1">Thanks, ${escape(ws.sender_name)} will confirm your payment.</p>
  </div>
</section>`;

  const body = `<div class="docw">
${opts.ownerPreview && inv.status === "draft" ? `<div class="preview noprint"><b>Preview.</b> Your client can't open this page until you press Send. Your own visits are never counted as views.</div>` : ""}
<div class="rib ${rb.cls}"><span class="st">${escape(rb.text)}</span><span class="noprint"><button class="btn btn-sm btn-ghost" onclick="window.print()">Save as PDF</button></span></div>
<article class="paper">
  <div class="ihead"><div><div class="ttl">Invoice</div><div class="mono muted" style="margin-top:10px;font-size:14px">${escape(inv.number)}</div></div>
  <div class="from"><b>${escape(ws.sender_name)}</b><span class="muted">${escape(ws.email)}</span>${opts.msme ? `<span class="muted mono" style="display:block;font-size:12px;margin-top:4px">Udyam ${escape(opts.msme.udyam)}</span>` : ""}</div></div>
  <div class="meta"><div><div class="label">Billed to</div><div class="v" style="font-weight:500">${escape(inv.client_name)}</div></div>
  <div><div class="label">Issued</div><div class="v">${escape(fmtDate(inv.issue_date))}</div></div>
  <div><div class="label">Due</div><div class="v" style="font-weight:500">${escape(fmtDate(inv.due_date))}</div></div>
  <div><div class="label">Amount</div><div class="v num">${escape(formatINR(inv.total_paise))}</div></div></div>
  <div class="for">${escape(inv.title)}</div>
  <table class="lines"><thead><tr><th>Description</th><th class="hide-sm">Qty</th><th class="hide-sm">Rate</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="grand">${stamp}<span class="muted">Total due</span><b class="num">${escape(formatINR(inv.total_paise))}</b></div>
  ${inv.notes ? `<div class="notes"><div class="label">Notes</div><p style="margin-top:8px;white-space:pre-wrap">${escape(inv.notes)}</p></div>` : ""}
</article>
${legalBlock(ws, inv, opts.msme)}
${payBlock}
<p class="by">${LOGO.replace('width="22" height="22"', 'width="15" height="15"')} Sent with Chaser on behalf of ${escape(ws.sender_name)}</p>
</div>`;

  const autoPay = !!opts.autoPay && !!opts.phone && showUpi && inv.status === "sent" && !claimed && !opts.ownerPreview;
  const script = `var box=document.getElementById('paybox');
if(box&&box.classList.contains('pay-desk')&&window.matchMedia&&matchMedia('(pointer:coarse)').matches&&Math.min(screen.width,screen.height)<600){box.classList.remove('pay-desk');box.classList.add('pay-phone')}
var sq=document.getElementById('showqr');if(sq)sq.addEventListener('click',function(){box.classList.add('showqr');sq.parentNode.hidden=true});
if(${autoPay ? "true" : "false"}&&box&&box.classList.contains('pay-phone')){var k='upi-auto-'+${jsonForScript(inv.public_id)},seen=false;try{seen=sessionStorage.getItem(k);sessionStorage.setItem(k,'1')}catch(e){}
if(!seen){document.getElementById('opening').hidden=false;setTimeout(function(){location.href=document.getElementById('upi-go').href},500)}}
var b=document.getElementById('claim');if(b)b.addEventListener('click',function(){b.disabled=true;var r=document.getElementById('ref');
fetch('/api/public/'+${jsonForScript(inv.public_id)}+'/claimed',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ref:r?r.value:''})})
.then(function(r){if(!r.ok)throw 0;document.getElementById('paybox').classList.add('claimed')}).catch(function(){b.disabled=false;flash('Something went wrong. Please try again.',true)})});`;

  return page({ title: `Invoice ${inv.number} from ${ws.sender_name}`, body, bare: true, head: STYLE, script });
}

export function notAvailablePage(): string {
  return page({
    title: "Not available",
    bare: true,
    body: `<div class="docw" style="padding-top:96px"><p class="label">Chaser</p><h1 style="margin-top:14px;font-size:42px">This invoice isn't available.</h1><p class="muted" style="margin-top:12px;font-size:17px">The link may be mistyped, or the invoice hasn't been sent yet. Please check with whoever sent it to you.</p></div>`,
    head: STYLE,
  });
}
