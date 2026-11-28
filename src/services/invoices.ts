// ALL invoice business logic. Used by the MCP tools and the dashboard API alike.
import type { Env, Workspace } from "../env";
import { one, many, randomId, type InvoiceRow, type ItemRow, type ReminderRow, type EventRow } from "../db";
import { addDays, nowISO, todayIST, isYmd, daysBetween, istMonthStartUtcISO } from "./dates";
import { toPaise, lineTotalPaise } from "./money";
import type { CreateInvoiceInput, UpdateInvoiceInput, ListInvoicesInput, ReminderInput } from "./schemas";
import { defaultReminders } from "./templates";

/** An error the caller (Claude or a person) can fix. Message is safe to show. */
export class UserError extends Error {}

export type Actor = "claude" | "you" | "client" | "system";
export type DisplayStatus = "draft" | "sent" | "viewed" | "overdue" | "paid" | "cancelled";

export interface InvoiceDetail {
  invoice: InvoiceRow;
  items: ItemRow[];
  reminders: ReminderRow[];
  events: EventRow[];
  status: DisplayStatus;
}

export interface InvoiceSummary extends InvoiceRow {
  display_status: DisplayStatus;
  reminders_sent: number;
  reminders_total: number;
}

/** Derived display status. Priority: Paid > Cancelled > Overdue > Viewed > Sent > Draft. */
export function derivedStatus(inv: Pick<InvoiceRow, "status" | "due_date" | "view_count">, today = todayIST()): DisplayStatus {
  if (inv.status === "paid" || inv.status === "cancelled" || inv.status === "draft") return inv.status;
  if (today > inv.due_date) return "overdue";
  if (inv.view_count > 0) return "viewed";
  return "sent";
}

/** Accepts "INV-0001", "inv-1", "#1", "1" -> "INV-0001". */
export function normalizeNumber(raw: string): string | null {
  const m = String(raw).trim().match(/^#?\s*(?:inv[-\s_]?)?0*(\d{1,7})$/i);
  return m ? `INV-${m[1].padStart(4, "0")}` : null;
}

export function eventDetail(by: Actor, msg?: string, extra?: Record<string, unknown>): string {
  return JSON.stringify({ by, ...(msg ? { msg } : {}), ...(extra ?? {}) });
}

export function eventStmt(env: Env, invoiceId: number, type: string, detail: string): D1PreparedStatement {
  return env.DB.prepare("INSERT INTO events (invoice_id, type, detail, created_at) VALUES (?, ?, ?, ?)").bind(invoiceId, type, detail, nowISO());
}

function itemStmts(env: Env, invoiceRef: { publicId?: string; id?: number }, items: CreateInvoiceInput["items"]) {
  return items.map((it, i) => {
    const sql = invoiceRef.id
      ? "INSERT INTO invoice_items (invoice_id, position, description, quantity, unit_price_paise) VALUES (?, ?, ?, ?, ?)"
      : "INSERT INTO invoice_items (invoice_id, position, description, quantity, unit_price_paise) VALUES ((SELECT id FROM invoices WHERE public_id = ?), ?, ?, ?, ?)";
    return env.DB.prepare(sql).bind(invoiceRef.id ?? invoiceRef.publicId, i + 1, it.description, it.quantity ?? 1, toPaise(it.unit_price));
  });
}

function reminderStmts(env: Env, invoiceRef: { publicId?: string; id?: number }, list: ReminderInput[], dueDate: string, startPos = 1) {
  return list.map((r, i) => {
    const sql = invoiceRef.id
      ? "INSERT INTO reminders (invoice_id, position, days_from_due, tone, subject, body, send_on) VALUES (?, ?, ?, ?, ?, ?, ?)"
      : "INSERT INTO reminders (invoice_id, position, days_from_due, tone, subject, body, send_on) VALUES ((SELECT id FROM invoices WHERE public_id = ?), ?, ?, ?, ?, ?, ?)";
    return env.DB.prepare(sql).bind(invoiceRef.id ?? invoiceRef.publicId, startPos + i, r.days_from_due, r.tone ?? "polite", r.subject, r.body, addDays(dueDate, r.days_from_due));
  });
}

const totalOf = (items: CreateInvoiceInput["items"]) => items.reduce((s, it) => s + lineTotalPaise(it.quantity ?? 1, toPaise(it.unit_price)), 0);

function sortReminders(list: ReminderInput[]): ReminderInput[] {
  return [...list].sort((a, b) => a.days_from_due - b.days_from_due);
}

async function sameItems(env: Env, invoiceId: number, items: CreateInvoiceInput["items"]): Promise<boolean> {
  const cur = await many<ItemRow>(env.DB, "SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY position", invoiceId);
  return (
    cur.length === items.length &&
    cur.every((c, i) => c.description === items[i].description && c.quantity === (items[i].quantity ?? 1) && c.unit_price_paise === toPaise(items[i].unit_price))
  );
}

/** Compares against reminders not yet sent (sent ones are history and are never replaced). */
async function sameReminders(env: Env, invoiceId: number, list: ReminderInput[]): Promise<boolean> {
  const cur = await many<ReminderRow>(
    env.DB,
    "SELECT * FROM reminders WHERE invoice_id = ? AND status != 'sent' ORDER BY days_from_due, position",
    invoiceId,
  );
  const next = sortReminders(list);
  return (
    cur.length === next.length &&
    cur.every((c, i) => c.days_from_due === next[i].days_from_due && c.tone === (next[i].tone ?? "polite") && c.subject === next[i].subject && c.body === next[i].body)
  );
}

function checkDates(issue: string, due: string) {
  if (!isYmd(issue)) throw new UserError(`issue_date ${issue} is not a real date (use YYYY-MM-DD).`);
  if (!isYmd(due)) throw new UserError(`due_date ${due} is not a real date (use YYYY-MM-DD).`);
  if (due < issue) throw new UserError(`The due date (${due}) is before the issue date (${issue}).`);
  if (daysBetween(issue, due) > 730) throw new UserError("The due date must be within 2 years of the issue date.");
}

export async function createInvoice(env: Env, ws: Workspace, input: CreateInvoiceInput, by: Actor): Promise<InvoiceDetail> {
  const issue = input.issue_date ?? todayIST();
  const due = input.due_date ?? addDays(issue, input.due_in_days ?? 0);
  checkDates(issue, due);
  const reminders = sortReminders(input.reminders?.length ? input.reminders : defaultReminders());

  const seqRow = await one<{ seq: number }>(
    env.DB,
    "UPDATE workspaces SET next_invoice_seq = next_invoice_seq + 1 WHERE id = ? RETURNING next_invoice_seq - 1 AS seq",
    ws.id,
  );
  if (!seqRow) throw new Error("workspace vanished");
  const number = `INV-${String(seqRow.seq).padStart(4, "0")}`;
  const publicId = randomId(12);
  const now = nowISO();

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO invoices (workspace_id, number, public_id, client_name, client_email, title, notes, issue_date, due_date, status, total_paise, created_at, updated_at, upi_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)`,
    ).bind(ws.id, number, publicId, input.client_name, input.client_email || null, input.title, input.notes || null, issue, due, totalOf(input.items), now, now, input.upi_id || null),
    ...itemStmts(env, { publicId }, input.items),
    ...reminderStmts(env, { publicId }, reminders, due),
    env.DB.prepare("INSERT INTO events (invoice_id, type, detail, created_at) VALUES ((SELECT id FROM invoices WHERE public_id = ?), 'created', ?, ?)").bind(
      publicId,
      eventDetail(by, by === "claude" ? "Drafted by Claude" : "Created"),
      now,
    ),
  ]);
  return (await getInvoice(env, ws, number))!;
}

export async function loadInvoice(env: Env, ws: Workspace, rawNumber: string): Promise<InvoiceRow> {
  const number = normalizeNumber(rawNumber);
  const inv = number ? await one<InvoiceRow>(env.DB, "SELECT * FROM invoices WHERE workspace_id = ? AND number = ?", ws.id, number) : null;
  if (!inv) throw new UserError(`Invoice ${String(rawNumber).slice(0, 40)} not found. Call list_invoices to see valid numbers.`);
  return inv;
}

export async function getInvoice(env: Env, ws: Workspace, rawNumber: string, eventLimit = 50): Promise<InvoiceDetail | null> {
  const number = normalizeNumber(rawNumber);
  if (!number) return null;
  const invoice = await one<InvoiceRow>(env.DB, "SELECT * FROM invoices WHERE workspace_id = ? AND number = ?", ws.id, number);
  if (!invoice) return null;
  const [items, reminders, events] = await Promise.all([
    many<ItemRow>(env.DB, "SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY position", invoice.id),
    many<ReminderRow>(env.DB, "SELECT * FROM reminders WHERE invoice_id = ? ORDER BY send_on, position", invoice.id),
    many<EventRow>(env.DB, "SELECT * FROM events WHERE invoice_id = ? ORDER BY id DESC LIMIT ?", invoice.id, eventLimit),
  ]);
  return { invoice, items, reminders, events, status: derivedStatus(invoice) };
}

export async function updateInvoice(env: Env, ws: Workspace, input: UpdateInvoiceInput, by: Actor): Promise<{ detail: InvoiceDetail; changed: string[] }> {
  const inv = await loadInvoice(env, ws, input.invoice_number);
  if (inv.status === "paid" || inv.status === "cancelled") {
    throw new UserError(`Invoice ${inv.number} is ${inv.status} and can no longer be edited.`);
  }
  const changed: string[] = [];
  const set: Record<string, unknown> = {};
  const field = (key: keyof InvoiceRow, label: string, value: unknown) => {
    if (value !== undefined && value !== inv[key]) {
      set[key] = value;
      changed.push(label);
    }
  };
  field("client_name", "client name", input.client_name);
  if (input.client_email !== undefined) field("client_email", "client email", input.client_email || null);
  field("title", "title", input.title);
  if (input.notes !== undefined) field("notes", "notes", input.notes || null);
  if (input.upi_id !== undefined) field("upi_id", "UPI id", input.upi_id || null);

  const issue = input.issue_date ?? inv.issue_date;
  const due = input.due_date ?? (input.due_in_days !== undefined ? addDays(issue, input.due_in_days) : inv.due_date);
  if (issue !== inv.issue_date || due !== inv.due_date) checkDates(issue, due);
  field("issue_date", "issue date", issue);
  field("due_date", "due date", due);

  const stmts: D1PreparedStatement[] = [];
  const ref = { id: inv.id };
  // The dashboard sends the whole form on every save, so only treat lists as changed if their content differs.
  if (input.items && !(await sameItems(env, inv.id, input.items))) {
    set.total_paise = totalOf(input.items);
    changed.push("line items");
    stmts.push(env.DB.prepare("DELETE FROM invoice_items WHERE invoice_id = ?").bind(inv.id), ...itemStmts(env, ref, input.items));
  }
  if (input.reminders && !(await sameReminders(env, inv.id, input.reminders))) {
    changed.push("reminders");
    const keep = await one<{ n: number }>(env.DB, "SELECT COALESCE(MAX(position), 0) AS n FROM reminders WHERE invoice_id = ? AND status = 'sent'", inv.id);
    stmts.push(
      env.DB.prepare("DELETE FROM reminders WHERE invoice_id = ? AND status != 'sent'").bind(inv.id),
      ...reminderStmts(env, ref, sortReminders(input.reminders), due, (keep?.n ?? 0) + 1),
    );
  } else if (due !== inv.due_date) {
    // Recompute every pending reminder's send_on from the new due date.
    stmts.push(
      env.DB.prepare(
        "UPDATE reminders SET send_on = date(?, printf('%+d days', days_from_due)) WHERE invoice_id = ? AND status IN ('pending', 'failed')",
      ).bind(due, inv.id),
    );
  }
  if (inv.status === "sent") {
    // Never burst-send reminders whose date has already passed.
    stmts.push(env.DB.prepare("UPDATE reminders SET status = 'skipped' WHERE invoice_id = ? AND status = 'pending' AND send_on < ?").bind(inv.id, todayIST()));
  }

  if (changed.length === 0) return { detail: (await getInvoice(env, ws, inv.number))!, changed };

  set.updated_at = nowISO();
  const keys = Object.keys(set);
  stmts.unshift(
    env.DB.prepare(`UPDATE invoices SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).bind(...keys.map((k) => set[k]), inv.id),
  );
  stmts.push(eventStmt(env, inv.id, "edited", eventDetail(by, `Changed ${changed.join(", ")}`)));
  await env.DB.batch(stmts);
  return { detail: (await getInvoice(env, ws, inv.number))!, changed };
}

export async function listInvoices(env: Env, ws: Workspace, f: Partial<ListInvoicesInput> = {}): Promise<InvoiceSummary[]> {
  const params: unknown[] = [ws.id];
  let where = "i.workspace_id = ?";
  if (f.client_name) {
    where += " AND i.client_name LIKE ? ESCAPE '\\'";
    params.push(`%${f.client_name.replace(/[\\%_]/g, (m) => "\\" + m)}%`);
  }
  if (f.status && ["draft", "paid", "cancelled"].includes(f.status)) {
    where += " AND i.status = ?";
    params.push(f.status);
  } else if (f.status) {
    where += " AND i.status = 'sent'";
  }
  const rows = await many<InvoiceRow & { reminders_sent: number; reminders_total: number }>(
    env.DB,
    `SELECT i.*,
       (SELECT COUNT(*) FROM reminders r WHERE r.invoice_id = i.id AND r.status = 'sent') AS reminders_sent,
       (SELECT COUNT(*) FROM reminders r WHERE r.invoice_id = i.id AND r.status != 'skipped') AS reminders_total
     FROM invoices i WHERE ${where} ORDER BY i.id DESC LIMIT 500`,
    ...params,
  );
  const today = todayIST();
  return rows
    .map((r) => ({ ...r, display_status: derivedStatus(r, today) }))
    .filter((r) => !f.status || r.display_status === f.status)
    .slice(0, f.limit ?? 500);
}

export async function workspaceStats(env: Env, ws: Workspace) {
  const today = todayIST();
  const r = await one<Record<string, number>>(
    env.DB,
    `SELECT
       COALESCE(SUM(CASE WHEN status = 'sent' THEN total_paise END), 0) AS outstanding,
       COUNT(CASE WHEN status = 'sent' THEN 1 END) AS outstanding_count,
       COALESCE(SUM(CASE WHEN status = 'sent' AND due_date < ? THEN total_paise END), 0) AS overdue,
       COUNT(CASE WHEN status = 'sent' AND due_date < ? THEN 1 END) AS overdue_count,
       COALESCE(SUM(CASE WHEN status = 'paid' AND paid_at >= ? THEN total_paise END), 0) AS paid_month,
       COUNT(CASE WHEN status = 'paid' AND paid_at >= ? THEN 1 END) AS paid_month_count,
       COUNT(CASE WHEN status = 'draft' THEN 1 END) AS drafts
     FROM invoices WHERE workspace_id = ?`,
    today,
    today,
    istMonthStartUtcISO(),
    istMonthStartUtcISO(),
    ws.id,
  );
  return r ?? {};
}

export async function markPaid(env: Env, ws: Workspace, rawNumber: string, by: Actor): Promise<{ detail: InvoiceDetail; already: boolean }> {
  const inv = await loadInvoice(env, ws, rawNumber);
  if (inv.status === "paid") return { detail: (await getInvoice(env, ws, inv.number))!, already: true };
  if (inv.status === "cancelled") throw new UserError(`Invoice ${inv.number} is cancelled, so it cannot be marked paid.`);
  const now = nowISO();
  await env.DB.batch([
    env.DB.prepare("UPDATE invoices SET status = 'paid', paid_at = ?, updated_at = ? WHERE id = ? AND status IN ('draft', 'sent')").bind(now, now, inv.id),
    env.DB.prepare("UPDATE reminders SET status = 'skipped' WHERE invoice_id = ? AND status IN ('pending', 'failed')").bind(inv.id),
    eventStmt(env, inv.id, "paid", eventDetail(by, inv.client_claimed_paid_at ? "Payment confirmed (client had said paid)" : "Marked paid")),
  ]);
  return { detail: (await getInvoice(env, ws, inv.number))!, already: false };
}

export async function cancelInvoice(env: Env, ws: Workspace, rawNumber: string, by: Actor): Promise<InvoiceDetail> {
  const inv = await loadInvoice(env, ws, rawNumber);
  if (inv.status === "paid") throw new UserError(`Invoice ${inv.number} is already paid and cannot be cancelled.`);
  if (inv.status !== "cancelled") {
    const now = nowISO();
    await env.DB.batch([
      env.DB.prepare("UPDATE invoices SET status = 'cancelled', updated_at = ? WHERE id = ?").bind(now, inv.id),
      env.DB.prepare("UPDATE reminders SET status = 'skipped' WHERE invoice_id = ? AND status IN ('pending', 'failed')").bind(inv.id),
      eventStmt(env, inv.id, "cancelled", eventDetail(by, "Invoice cancelled; pending reminders stopped")),
    ]);
  }
  return (await getInvoice(env, ws, inv.number))!;
}

/** Permanently delete an invoice with its items, reminders and history. Its pay link stops working and no more
 *  reminders go out. Invoice numbers are not reused. */
export async function deleteInvoice(env: Env, ws: Workspace, rawNumber: string): Promise<{ number: string }> {
  const inv = await loadInvoice(env, ws, rawNumber);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM reminders WHERE invoice_id = ?").bind(inv.id),
    env.DB.prepare("DELETE FROM invoice_items WHERE invoice_id = ?").bind(inv.id),
    env.DB.prepare("DELETE FROM events WHERE invoice_id = ?").bind(inv.id),
    env.DB.prepare("DELETE FROM invoices WHERE id = ? AND workspace_id = ?").bind(inv.id, ws.id),
  ]);
  return { number: inv.number };
}

/* ---------- Public pay page ---------- */

export async function invoiceByPublicId(env: Env, publicId: string) {
  if (!/^[A-Za-z0-9]{8,32}$/.test(publicId)) return null;
  const invoice = await one<InvoiceRow>(env.DB, "SELECT * FROM invoices WHERE public_id = ?", publicId);
  if (!invoice) return null;
  const [items, ws] = await Promise.all([
    many<ItemRow>(env.DB, "SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY position", invoice.id),
    one<Workspace>(env.DB, "SELECT * FROM workspaces WHERE id = ?", invoice.workspace_id),
  ]);
  return ws ? { invoice, items, ws } : null;
}

export async function recordView(env: Env, inv: InvoiceRow): Promise<void> {
  const now = nowISO();
  await env.DB.batch([
    env.DB.prepare("UPDATE invoices SET view_count = view_count + 1, first_viewed_at = COALESCE(first_viewed_at, ?) WHERE id = ?").bind(now, inv.id),
    eventStmt(env, inv.id, "viewed", eventDetail("client", inv.view_count === 0 ? "Client opened the invoice for the first time" : "Client viewed the invoice")),
  ]);
}

/** UTR / UPI transaction reference as typed by a client: letters and digits only, up to 35. */
export function cleanRef(raw: unknown): string | null {
  const s = typeof raw === "string" ? raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 35) : "";
  return s.length >= 6 ? s : null;
}

export async function claimPaid(env: Env, publicId: string, rawRef?: unknown): Promise<"ok" | "not_found" | "closed"> {
  const found = await invoiceByPublicId(env, publicId);
  if (!found || found.invoice.status === "draft") return "not_found";
  const inv = found.invoice;
  if (inv.status !== "sent") return "closed";
  const ref = cleanRef(rawRef);
  if (!inv.client_claimed_paid_at) {
    const now = nowISO();
    await env.DB.batch([
      env.DB.prepare("UPDATE invoices SET client_claimed_paid_at = ?, client_claim_ref = ?, claim_rejected_at = NULL, updated_at = ? WHERE id = ? AND client_claimed_paid_at IS NULL").bind(now, ref, now, inv.id),
      eventStmt(env, inv.id, "claimed_paid", eventDetail("client", `Client says they have paid${ref ? ` (UPI reference ${ref})` : ""}. Check your bank, then confirm or mark not received.`)),
    ]);
  } else if (ref && !inv.client_claim_ref) {
    await env.DB.batch([
      env.DB.prepare("UPDATE invoices SET client_claim_ref = ? WHERE id = ? AND client_claim_ref IS NULL").bind(ref, inv.id),
      eventStmt(env, inv.id, "claimed_paid", eventDetail("client", `Client added the UPI reference ${ref}`)),
    ]);
  }
  return "ok";
}
