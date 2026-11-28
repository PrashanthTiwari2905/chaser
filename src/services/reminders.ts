// Sending the invoice, reminder scheduling, and the hourly cron. Every send is claimed atomically first,
// guarded by a WHERE on the current status, so the same email can never go out twice.
import { appUrl, type Env, type Workspace } from "../env";
import { one, many, run, type InvoiceRow, type ReminderRow } from "../db";
import { nowISO, todayIST } from "./dates";
import { sendEmail, type EmailResult } from "./email";
import { invoiceEmail, renderEmail, notReceivedEmail, type RenderedEmail } from "./templates";
import { msmeInfo, msmeEmailNote } from "./msme";
import { UserError, loadInvoice, eventStmt, eventDetail, type Actor } from "./invoices";

export const payLink = (base: string, inv: Pick<InvoiceRow, "public_id">) => `${base}/i/${inv.public_id}`;

/** The MSME paragraph for this invoice's emails, or null if the seller isn't a covered MSME. */
function legalNote(env: Env, ws: Workspace, inv: InvoiceRow): string | null {
  const m = msmeInfo(env, ws, inv);
  return m ? msmeEmailNote(m, ws.sender_name) : null;
}

function emailEventExtra(to: string, mail: RenderedEmail, res: EmailResult) {
  return { email: { to, subject: mail.subject, text: mail.text, simulated: res.simulated } };
}

export async function sendInvoice(env: Env, ws: Workspace, rawNumber: string, base: string, by: Actor) {
  const inv = await loadInvoice(env, ws, rawNumber);
  if (inv.status === "sent") throw new UserError(`${inv.number} has already been sent. Use "Send next reminder now" to nudge the client.`);
  if (inv.status !== "draft") throw new UserError(`${inv.number} is ${inv.status} and cannot be sent.`);
  if (!inv.client_email) throw new UserError("Add the client's email address, save, then send.");

  const now = nowISO();
  const claim = await run(env.DB, "UPDATE invoices SET status = 'sent', sent_at = ?, updated_at = ? WHERE id = ? AND status = 'draft'", now, now, inv.id);
  if (claim.meta.changes !== 1) throw new UserError(`${inv.number} is already being sent.`);

  const mail = invoiceEmail(inv, ws, payLink(base, inv), legalNote(env, ws, inv));
  const res = await sendEmail(env, ws, { to: inv.client_email, ...mail });
  if (!res.ok) {
    await env.DB.batch([
      env.DB.prepare("UPDATE invoices SET status = 'draft', sent_at = NULL WHERE id = ?").bind(inv.id),
      eventStmt(env, inv.id, "email_failed", eventDetail(by, `Invoice email failed: ${res.error}`)),
    ]);
    throw new UserError(`The email could not be sent (${res.error}). The invoice is still a draft.`);
  }
  const skipped = await env.DB.batch([
    env.DB.prepare("UPDATE reminders SET status = 'skipped' WHERE invoice_id = ? AND status = 'pending' AND send_on < ?").bind(inv.id, todayIST()),
    eventStmt(env, inv.id, "sent", eventDetail(by, `Invoice emailed to ${inv.client_email}`, emailEventExtra(inv.client_email, mail, res))),
  ]);
  return { simulated: res.simulated, skipped: skipped[0].meta.changes ?? 0 };
}

/** Claim, render and send one reminder. Returns false if another worker already claimed it. */
async function deliverReminder(env: Env, ws: Workspace, inv: InvoiceRow, rem: ReminderRow, base: string, by: Actor, note: string) {
  const claim = await run(
    env.DB,
    "UPDATE reminders SET status = 'sent', sent_at = ? WHERE id = ? AND status IN ('pending', 'failed')",
    nowISO(),
    rem.id,
  );
  if (claim.meta.changes !== 1) return { ok: false as const, claimed: false as const };
  const mail = renderEmail(rem.subject, rem.body, inv, ws, payLink(base, inv), legalNote(env, ws, inv));
  const res = await sendEmail(env, ws, { to: inv.client_email!, ...mail });
  if (!res.ok) {
    await env.DB.batch([
      env.DB.prepare("UPDATE reminders SET status = 'failed', sent_at = NULL WHERE id = ?").bind(rem.id),
      eventStmt(env, inv.id, "email_failed", eventDetail(by, `Reminder ${rem.position} (${rem.tone}) failed: ${res.error}`)),
    ]);
    return { ok: false as const, claimed: true as const, error: res.error };
  }
  await eventStmt(
    env,
    inv.id,
    "reminder_sent",
    eventDetail(by, `${capital(rem.tone)} reminder ${note}`, emailEventExtra(inv.client_email!, mail, res)),
  ).run();
  return { ok: true as const, claimed: true as const, simulated: res.simulated, subject: mail.subject };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The owner checked and the client's "I've paid" money hasn't arrived: clear the claim, keep reminders going,
 *  and tell the client politely (asking for their UPI reference). */
export async function rejectClaim(env: Env, ws: Workspace, rawNumber: string, base: string, by: Actor) {
  const inv = await loadInvoice(env, ws, rawNumber);
  if (inv.status !== "sent" || !inv.client_claimed_paid_at) throw new UserError(`${inv.number} has no "I've paid" claim waiting for you.`);
  const now = nowISO();
  const claim = await run(env.DB, "UPDATE invoices SET client_claimed_paid_at = NULL, claim_rejected_at = ?, updated_at = ? WHERE id = ? AND client_claimed_paid_at IS NOT NULL AND status = 'sent'", now, now, inv.id);
  if (claim.meta.changes !== 1) throw new UserError("Someone just changed this invoice. Refresh and try again.");
  const ref = inv.client_claim_ref ? ` (they gave UPI reference ${inv.client_claim_ref})` : "";
  let emailed: { simulated: boolean } | null = null;
  if (inv.client_email) {
    const mail = notReceivedEmail(inv, ws, payLink(base, inv));
    const res = await sendEmail(env, ws, { to: inv.client_email, ...mail });
    if (res.ok) emailed = { simulated: res.simulated };
    await eventStmt(env, inv.id, res.ok ? "claim_rejected" : "email_failed",
      res.ok ? eventDetail(by, `Payment not received${ref}. Client told; reminders continue.`, emailEventExtra(inv.client_email, mail, res))
        : eventDetail(by, `Payment not received${ref}, but the email to the client failed: ${res.error}`)).run();
  } else {
    await eventStmt(env, inv.id, "claim_rejected", eventDetail(by, `Payment not received${ref}. Reminders continue.`)).run();
  }
  return { emailed: !!emailed, simulated: emailed?.simulated ?? false };
}

/** Demo helper: send the next pending reminder immediately instead of waiting for the hourly cron. */
export async function sendNextReminderNow(env: Env, ws: Workspace, rawNumber: string, base: string, by: Actor) {
  const inv = await loadInvoice(env, ws, rawNumber);
  if (inv.status === "draft") throw new UserError("Send the invoice first. Reminders only go out after it has been sent.");
  if (inv.status !== "sent") throw new UserError(`${inv.number} is ${inv.status}, so no more reminders will be sent.`);
  if (!inv.client_email) throw new UserError("This invoice has no client email.");
  const rem = await one<ReminderRow>(
    env.DB,
    "SELECT * FROM reminders WHERE invoice_id = ? AND status IN ('pending', 'failed') ORDER BY send_on, position LIMIT 1",
    inv.id,
  );
  if (!rem) throw new UserError("No reminders left to send. Add one in the Reminders section and save.");
  const r = await deliverReminder(env, ws, inv, rem, base, by, "sent early (manual)");
  if (!r.claimed) throw new UserError("That reminder is already being sent. Refresh in a moment.");
  if (!r.ok) throw new UserError(`The reminder could not be sent (${r.error}).`);
  return r;
}

/** Hourly cron. Sends due reminders for sent, unpaid invoices. If several are due for one invoice
 *  (e.g. after downtime), only the most recent is sent and the older ones are skipped: no bursts. */
export async function runDueReminders(env: Env): Promise<{ sent: number; skipped: number; failed: number }> {
  const today = todayIST();
  const base = appUrl(env);
  const due = await many<ReminderRow>(
    env.DB,
    `SELECT r.* FROM reminders r JOIN invoices i ON i.id = r.invoice_id
     WHERE r.status = 'pending' AND r.send_on <= ? AND i.status = 'sent' AND COALESCE(i.client_email, '') != ''
     ORDER BY r.invoice_id, r.send_on DESC, r.position DESC LIMIT 500`,
    today,
  );
  const latestPerInvoice = new Map<number, ReminderRow>();
  const older: number[] = [];
  for (const r of due) {
    if (latestPerInvoice.has(r.invoice_id)) older.push(r.id);
    else latestPerInvoice.set(r.invoice_id, r);
  }
  for (const id of older) await run(env.DB, "UPDATE reminders SET status = 'skipped' WHERE id = ? AND status = 'pending'", id);

  let sent = 0;
  let failed = 0;
  for (const rem of [...latestPerInvoice.values()].slice(0, 50)) {
    const inv = await one<InvoiceRow>(env.DB, "SELECT * FROM invoices WHERE id = ? AND status = 'sent'", rem.invoice_id);
    const ws = inv ? await one<Workspace>(env.DB, "SELECT * FROM workspaces WHERE id = ?", inv.workspace_id) : null;
    if (!inv || !ws || !inv.client_email) continue;
    const r = await deliverReminder(env, ws, inv, rem, base, "system", "sent on schedule");
    if (r.ok) sent++;
    else if (r.claimed) failed++;
  }
  return { sent, skipped: older.length, failed };
}
