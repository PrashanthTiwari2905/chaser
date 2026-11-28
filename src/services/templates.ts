// Static fallback copy (used only when Claude supplies no reminders) and email rendering. No AI here.
import type { Workspace } from "../env";
import type { InvoiceRow } from "../db";
import type { ReminderInput } from "./schemas";
import { fmtDate } from "./dates";
import { formatINR } from "./money";

export function defaultReminders(): ReminderInput[] {
  return [
    {
      days_from_due: -2,
      tone: "friendly",
      subject: "Invoice {{invoice_number}} is due in 2 days",
      body:
        "Hi {{client_name}},\n\nA quick heads-up that invoice {{invoice_number}} for {{amount}} is due on {{due_date}}.\n\n" +
        "You can view it and pay here: {{pay_link}}\n\nThanks so much!",
    },
    {
      days_from_due: 3,
      tone: "polite",
      subject: "Gentle reminder: invoice {{invoice_number}} is overdue",
      body:
        "Hi {{client_name}},\n\nI hope all is well. Invoice {{invoice_number}} for {{amount}} was due on {{due_date}} and I haven't seen the payment come through yet.\n\n" +
        "Could you take a look when you get a moment? Here is the link: {{pay_link}}\n\nIf it's already on its way, please ignore this note.",
    },
    {
      days_from_due: 10,
      tone: "firm",
      subject: "Action needed: invoice {{invoice_number}} is 10 days overdue",
      body:
        "Hi {{client_name}},\n\nInvoice {{invoice_number}} for {{amount}} is now 10 days past its due date of {{due_date}}.\n\n" +
        "Please arrange payment this week using the link below, or reply to let me know when I can expect it.\n\n{{pay_link}}\n\nThank you.",
    },
  ];
}

export interface TemplateVars {
  client_name: string;
  amount: string;
  due_date: string;
  invoice_number: string;
  pay_link: string;
}

export function varsFor(inv: InvoiceRow, payLink: string): TemplateVars {
  return {
    client_name: inv.client_name,
    amount: formatINR(inv.total_paise),
    due_date: fmtDate(inv.due_date),
    invoice_number: inv.number,
    pay_link: payLink,
  };
}

/** Replace {{placeholders}}. Unknown placeholders are left as-is so typos are visible. */
export function renderTemplate(tpl: string, vars: TemplateVars): string {
  return tpl.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k: string) => (k in vars ? vars[k as keyof TemplateVars] : m));
}

const escHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

/** Render a plain-text body into a safe HTML email with the pay-link footer always appended. */
export function renderEmail(subjectTpl: string, bodyTpl: string, inv: InvoiceRow, ws: Workspace, payLink: string, note?: string | null): RenderedEmail {
  const vars = varsFor(inv, payLink);
  const subject = renderTemplate(subjectTpl, vars).replace(/[\r\n]+/g, " ").slice(0, 250);
  const bodyText = renderTemplate(bodyTpl, vars);
  const footerText = `View and pay invoice ${inv.number} (${vars.amount}): ${payLink}\n\nSent via Chaser on behalf of ${ws.sender_name}`;
  // note: the MSME paragraph (legal pay-by date / interest), added by Chaser, never by Claude.
  const text = `${bodyText}${note ? `\n\n${note}` : ""}\n\n--\n${footerText}`;

  const linkEsc = escHtml(payLink);
  // The button adds ?pay=1: on a phone the pay page then opens the UPI app straight away.
  const btnEsc = escHtml(`${payLink}${payLink.includes("?") ? "&" : "?"}pay=1`);
  const bodyHtml = escHtml(bodyText)
    .split(linkEsc)
    .join(`<a href="${linkEsc}" style="color:#0f6e5c">${linkEsc}</a>`)
    .replace(/\r?\n/g, "<br>");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f4f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#16181d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border:1px solid #e4e4df;border-radius:12px">
<tr><td style="padding:28px 28px 8px;font-size:15px;line-height:1.6">${bodyHtml}</td></tr>
<tr><td style="padding:16px 28px 28px">
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;background:#f7f7f5;border-radius:10px"><tr><td style="padding:16px 18px;font-size:14px">
<div style="color:#5f6470">Invoice ${escHtml(inv.number)} &middot; due ${escHtml(vars.due_date)}</div>
<div style="font-size:22px;font-weight:700;margin:4px 0 14px">${escHtml(vars.amount)}</div>
<a href="${btnEsc}" style="display:inline-block;background:#0f6e5c;color:#ffffff;text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:600">View &amp; pay invoice</a>
${note ? `<p style="margin:16px 0 0;padding:10px 0 0;border-top:1px solid #e4e4df;font-size:13px;line-height:1.55;color:#4a4f59">${escHtml(note)}</p>` : ""}
</td></tr></table>
</td></tr></table>
<p style="font-size:12px;color:#8a8f99;margin:16px 0 0">Sent via Chaser on behalf of ${escHtml(ws.sender_name)}</p>
</td></tr></table></body></html>`;
  return { subject, text, html };
}

/** Sent when the owner presses "Not received" on an "I've paid" claim. */
export function notReceivedEmail(inv: InvoiceRow, ws: Workspace, payLink: string): RenderedEmail {
  return renderEmail(
    `Payment for invoice {{invoice_number}} hasn't arrived yet`,
    `Hi {{client_name}},\n\nThanks for letting me know you've paid invoice {{invoice_number}} for {{amount}}. I've checked, and the payment hasn't reached me yet.\n\n` +
      `Could you check that it went through? If it did, please reply with the UPI transaction reference (UTR, usually 12 digits) so I can trace it. If it didn't, you can pay here: {{pay_link}}\n\nThank you.\n${ws.sender_name}`,
    inv,
    ws,
    payLink,
  );
}

/** The first email: the invoice itself, sent when the owner presses Send. */
export function invoiceEmail(inv: InvoiceRow, ws: Workspace, payLink: string, note?: string | null): RenderedEmail {
  return renderEmail(
    `Invoice {{invoice_number}} from ${ws.sender_name}: {{amount}} due {{due_date}}`,
    `Hi {{client_name}},\n\nHere is invoice {{invoice_number}} for ${inv.title}. The total is {{amount}}, due on {{due_date}}.\n\nYou can view the invoice, download a PDF, and pay by UPI here: {{pay_link}}\n\nThank you for your business.\n${ws.sender_name}`,
    inv,
    ws,
    payLink,
    note,
  );
}
