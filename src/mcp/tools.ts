// MCP tool definitions. Descriptions are what Claude reads, so they are precise about units and safety.
import { z } from "zod";
import type { Env, Workspace } from "../env";
import {
  CreateInvoiceSchema,
  UpdateInvoiceSchema,
  ListInvoicesSchema,
  InvoiceNumberSchema,
  UpdateSettingsSchema,
  SendInvoiceSchema,
} from "../services/schemas";
import { sendInvoice, sendNextReminderNow, rejectClaim } from "../services/reminders";
import { loadInvoice } from "../services/invoices";
import { one, run } from "../db";
import { createInvoice, updateInvoice, listInvoices, getInvoice, markPaid, UserError, type InvoiceDetail } from "../services/invoices";
import { formatINR } from "../services/money";
import { fmtDate, fmtDateTime, offsetLabel, relativeDay, todayIST, daysBetween } from "../services/dates";
import { payLink } from "../services/reminders";
import { msmeInfo, msmeSummary, msmeProtected } from "../services/msme";

export interface ToolCtx {
  env: Env;
  ws: Workspace;
  base: string;
}

interface Tool {
  name: string;
  title: string;
  description: string;
  schema: z.ZodType;
  annotations: Record<string, boolean | string>;
  run: (ctx: ToolCtx, args: any) => Promise<string>;
}

const reviewUrl = (base: string, number: string) => `${base}/app/invoices/${number}`;

function dueWords(due: string): string {
  const n = daysBetween(todayIST(), due);
  if (n === 0) return "due today";
  return n > 0 ? `due in ${n} day${n === 1 ? "" : "s"}` : `${-n} day${n === -1 ? "" : "s"} overdue`;
}

function describe(d: InvoiceDetail, base: string, full: boolean, ctx?: ToolCtx): string {
  const inv = d.invoice;
  const L: string[] = [];
  const m = ctx ? msmeInfo(ctx.env, ctx.ws, inv) : null;
  L.push(`${inv.number} · ${inv.client_name}${inv.client_email ? ` <${inv.client_email}>` : " (no client email yet)"}`);
  L.push(`Title: ${inv.title}`);
  const claim = inv.status !== "sent" ? ""
    : inv.client_claimed_paid_at ? ` (client says they have paid${inv.client_claim_ref ? `, UPI reference ${inv.client_claim_ref}` : ", no UPI reference given"}; the user should check their bank, then mark_paid or payment_not_received)`
    : inv.claim_rejected_at ? " (the client said they paid, but the user marked it not received; reminders continue)" : "";
  L.push(`Status: ${d.status.toUpperCase()}${claim}`);
  const upi = inv.upi_id || ctx?.ws.upi_id;
  L.push(`Paid into UPI: ${upi ? `${upi}${inv.upi_id ? " (this invoice only)" : " (default from Settings)"}` : "none set, so the pay page has no QR code"}`);
  L.push(`Total: ${formatINR(inv.total_paise)} · Issued ${fmtDate(inv.issue_date)} · Due ${fmtDate(inv.due_date)}${inv.status === "sent" ? ` (${dueWords(inv.due_date)})` : ""}`);
  if (inv.sent_at) L.push(`Sent: ${fmtDateTime(inv.sent_at)}`);
  if (inv.paid_at) L.push(`Paid: ${fmtDateTime(inv.paid_at)}`);
  if (m) L.push(`MSME (${m.udyam}): ${msmeSummary(m, inv.status)}`);
  L.push(inv.view_count > 0 ? `Viewed by client: ${inv.view_count} time(s), first on ${fmtDateTime(inv.first_viewed_at)}` : "Viewed by client: not yet");
  if (full) {
    L.push("", "Line items:");
    for (const it of d.items) {
      const amt = formatINR(Math.round(it.quantity * it.unit_price_paise));
      L.push(`  ${it.position}. ${it.description}: ${it.quantity} × ${formatINR(it.unit_price_paise)} = ${amt}`);
    }
    if (inv.notes) L.push("", `Notes: ${inv.notes}`);
  }
  L.push("", d.status === "draft" ? "Reminder schedule (starts once the invoice is sent):" : "Reminders:");
  if (!d.reminders.length) L.push("  none");
  for (const r of d.reminders) {
    const when = r.status === "sent" ? `sent ${fmtDateTime(r.sent_at)}` : `${r.status} · ${fmtDate(r.send_on)} (${relativeDay(r.send_on)})`;
    L.push(`  ${r.position}. ${offsetLabel(r.days_from_due)} · ${r.tone} · "${r.subject}" · ${when}`);
  }
  if (full && d.events.length) {
    L.push("", "Recent activity (newest first):");
    for (const e of d.events.slice(0, 10)) {
      let msg = "";
      try {
        msg = (JSON.parse(e.detail || "{}") as { msg?: string }).msg ?? "";
      } catch {}
      L.push(`  ${fmtDateTime(e.created_at)} · ${e.type}${msg ? `: ${msg}` : ""}`);
    }
  }
  L.push("", `Review & edit: ${reviewUrl(base, inv.number)}`);
  L.push(`Client pay page: ${payLink(base, inv)}${inv.status === "draft" ? " (goes live once sent)" : ""}`);
  return L.join("\n");
}

function settingsText(ws: Workspace, base: string): string {
  const msme = msmeProtected(ws)
    ? `on (${ws.msme_udyam}, ${ws.msme_size}, ${ws.msme_activity}): invoices show the legal pay-by date`
    : ws.msme_udyam ? `saved (${ws.msme_udyam}) but not shown to clients: traders aren't covered by the MSME payment rules` : "off (not registered). The owner can add a Udyam number, with a declaration, in Settings";
  return [
    `Business name: ${ws.name}`,
    `Name clients see: ${ws.sender_name}`,
    `Email (replies and login, change it in Settings): ${ws.email}`,
    `Default UPI id: ${ws.upi_id ?? "not set: invoices without their own UPI id have no QR code"}`,
    `MSME protection: ${msme}`,
    `Settings page: ${base}/app/settings`,
  ].join("\n");
}

/** Claude may send only when the owner has switched it on in Settings. */
function requireSendPermission(ws: Workspace, base: string, number: string) {
  if (ws.claude_can_send) return;
  throw new UserError(
    `Sending through Claude is switched off for this workspace, so nothing was sent. The user can either press "Send" on the review page (${reviewUrl(base, number)}), ` +
      `or switch on "Let Claude send for me" in Settings (${base}/app/settings#claude-send) and ask again.`,
  );
}

const draftNote = (ws: Workspace) =>
  ws.claude_can_send
    ? "This is a DRAFT. Nothing has been emailed. The user can check it at the review link. If they ask you to send it, confirm the amount and client email with them, then call send_invoice."
    : "This is a DRAFT. Nothing has been emailed. Tell the user to open the review link, check it, and press \"Send invoice\" in Chaser. (Sending through Claude is switched off in their Settings.)";

export const TOOLS: Tool[] = [
  {
    name: "create_invoice",
    title: "Create draft invoice",
    description:
      "Create a DRAFT invoice with line items and a payment-reminder email sequence. Amounts are in rupees (major units). " +
      "If the user says which UPI id this invoice should be paid into, pass it as upi_id; otherwise the default from Settings is used. " +
      "Write the reminders yourself: ideally 3, escalating friendly → polite → firm (→ final), each a complete ready-to-send email in the user's voice. " +
      "Nothing is emailed: the user must review and press Send in the Chaser dashboard. Returns the invoice number, schedule and review link.",
    schema: CreateInvoiceSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    async run(ctx, args) {
      const { env, ws, base } = ctx;
      const d = await createInvoice(env, ws, args, "claude");
      const upi = d.invoice.upi_id || ws.upi_id ? "" : "\n\nNo UPI id is set, so the pay page has no QR code. Ask the user which UPI id this invoice should be paid into: set it on this invoice with update_invoice (upi_id), or save a default with update_settings.";
      return `Created draft invoice ${d.invoice.number}.\n\n${describe(d, base, false, ctx)}\n\n${draftNote(ws)}${upi}`;
    },
  },
  {
    name: "update_invoice",
    title: "Update invoice",
    description:
      "Edit a draft or sent invoice by invoice_number. Only pass the fields to change. Passing items replaces ALL line items; passing reminders replaces all reminders not yet sent. " +
      "Changing the due date reschedules pending reminders. Paid or cancelled invoices cannot be edited. Does not send anything.",
    schema: UpdateInvoiceSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async run(ctx, args) {
      const { env, ws, base } = ctx;
      const { detail, changed } = await updateInvoice(env, ws, args, "claude");
      const head = changed.length ? `Updated ${detail.invoice.number}: ${changed.join(", ")}.` : `No changes were needed for ${detail.invoice.number}.`;
      return `${head}\n\n${describe(detail, base, true, ctx)}${detail.status === "draft" ? `\n\n${draftNote(ws)}` : ""}`;
    },
  },
  {
    name: "list_invoices",
    title: "List invoices",
    description:
      "List the user's invoices, newest first, as a compact table (number, client, total, due date, status). " +
      "Filter by status (draft, sent, viewed, overdue, paid, cancelled) and/or a client name substring. Use for questions like \"who owes me money?\". " +
      "If the user is a registered MSME, each unpaid invoice also shows its legal pay-by date (or the statutory interest once passed), which answers \"which clients lose their tax deduction this week?\".",
    schema: ListInvoicesSchema,
    annotations: { readOnlyHint: true, openWorldHint: false },
    async run({ env, ws, base }, args) {
      const rows = await listInvoices(env, ws, args);
      if (!rows.length) {
        return args.status || args.client_name
          ? "No invoices match that filter."
          : `No invoices yet. Create one with create_invoice. Dashboard: ${base}/app`;
      }
      const lines = rows.map((r) => {
        const flag = r.status === "sent" && r.client_claimed_paid_at ? " (client says paid)" : "";
        const m = r.status === "sent" ? msmeInfo(env, ws, r) : null;
        const legal = m ? ` | ${m.late ? `${m.daysLate}d past legal date ${fmtDate(m.deadline)}, ~${formatINR(m.interestPaise)} interest` : `legal pay-by ${fmtDate(m.deadline)} (${m.daysLeft === 0 ? "today" : `in ${m.daysLeft}d`})`}` : "";
        return `${r.number} | ${r.client_name} | ${formatINR(r.total_paise)} | due ${fmtDate(r.due_date)} | ${r.display_status}${flag} | reminders ${r.reminders_sent}/${r.reminders_total}${legal}`;
      });
      const legalNote = msmeProtected(ws)
        ? "\n\nThe user is a registered MSME. 'legal pay-by' is the MSMED Act deadline (due date, max 45 days from the invoice date): a client who pays after it loses that year's tax deduction under Section 43B(h) and owes compound interest at 3x the RBI bank rate."
        : "";
      const owed = rows.filter((r) => r.status === "sent").reduce((s, r) => s + r.total_paise, 0);
      return `number | client | total | due | status | reminders sent${legalNote ? " | legal (MSME)" : ""}\n${lines.join("\n")}\n\n${rows.length} invoice(s) shown. Unpaid sent total in this list: ${formatINR(owed)}. Dashboard: ${base}/app${legalNote}`;
    },
  },
  {
    name: "get_invoice",
    title: "Get invoice details",
    description:
      "Full detail for one invoice by invoice_number: line items, status, whether and when the client viewed it, reminder schedule and what has been sent, and recent activity. " +
      "Use for \"has Acme paid?\" or \"when did they open it?\". For MSME users it also gives the legal pay-by date and any statutory interest. Call list_invoices first if you do not know the number.",
    schema: InvoiceNumberSchema,
    annotations: { readOnlyHint: true, openWorldHint: false },
    async run(ctx, args) {
      const { env, ws, base } = ctx;
      const d = await getInvoice(env, ws, args.invoice_number, 10);
      if (!d) throw new UserError(`Invoice ${args.invoice_number} not found. Call list_invoices to see valid numbers.`);
      return describe(d, base, true, ctx);
    },
  },
  {
    name: "mark_paid",
    title: "Mark invoice paid",
    description:
      "Mark an invoice as paid by invoice_number once the user confirms the money arrived. Stops all pending reminders. Safe to call twice.",
    schema: InvoiceNumberSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async run({ env, ws }, args) {
      const { detail, already } = await markPaid(env, ws, args.invoice_number, "claude");
      const skipped = detail.reminders.filter((r) => r.status === "skipped").length;
      return already
        ? `${detail.invoice.number} was already marked paid (${fmtDateTime(detail.invoice.paid_at)}).`
        : `${detail.invoice.number} for ${detail.invoice.client_name} (${formatINR(detail.invoice.total_paise)}) is now marked PAID. ${skipped} pending reminder(s) cancelled.`;
    },
  },
  {
    name: "update_settings",
    title: "Update business details",
    description:
      "Save the user's business details: business name, the name clients see, and the DEFAULT UPI id (used on every pay page unless an invoice has its own upi_id). " +
      "Pass only the fields the user actually told you; never guess a UPI id. The login email and the MSME (Udyam) registration can't be changed here: " +
      "the MSME registration needs the owner's own signed declaration, so send them to Settings for it. Sends nothing to anyone. Returns all saved settings.",
    schema: UpdateSettingsSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async run({ env, ws, base }, args) {
      const cur = (await one<Workspace>(env.DB, "SELECT * FROM workspaces WHERE id = ?", ws.id)) ?? ws;
      const next = {
        name: args.business_name ?? cur.name,
        sender_name: args.sender_name ?? cur.sender_name,
        upi_id: args.upi_id !== undefined ? args.upi_id || null : cur.upi_id,
      };
      const label = { name: "business name", sender_name: "name clients see", upi_id: "UPI id" } as const;
      const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) => (next[k] ?? null) !== (cur[k] ?? null));
      if (changed.length) await run(env.DB, "UPDATE workspaces SET name = ?, sender_name = ?, upi_id = ? WHERE id = ?", next.name, next.sender_name, next.upi_id, ws.id);
      const head = changed.length ? `Saved: ${changed.map((k) => label[k]).join(", ")}.` : "Nothing changed; these were already saved.";
      return `${head}\n\n${settingsText({ ...cur, ...next }, base)}\n\nThese apply to every invoice and pay page straight away, including ones already sent.`;
    },
  },
  {
    name: "send_invoice",
    title: "Send invoice to the client",
    description:
      "Email a DRAFT invoice to its client and start its reminder schedule. Works only if the owner has switched on \"Let Claude send for me\" in Chaser Settings; otherwise it explains how the user can send it. " +
      "Only call this when the user has clearly asked you to send this invoice in this conversation. Before calling, tell the user the invoice number, amount and client email, and get their confirmation. " +
      "Pass that email as confirm_client_email; Chaser refuses if it doesn't match the invoice.",
    schema: SendInvoiceSchema,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    async run({ env, ws, base }, args) {
      const inv = await loadInvoice(env, ws, args.invoice_number);
      requireSendPermission(ws, base, inv.number);
      if (!inv.client_email) throw new UserError(`${inv.number} has no client email. Add one with update_invoice, confirm it with the user, then send.`);
      if (args.confirm_client_email.toLowerCase() !== inv.client_email.toLowerCase()) {
        throw new UserError(`Not sent: ${inv.number} goes to ${inv.client_email}, but you confirmed ${args.confirm_client_email}. Check with the user which address is right.`);
      }
      const r = await sendInvoice(env, ws, inv.number, base, "claude");
      const d = (await getInvoice(env, ws, inv.number, 10))!;
      const pending = d.reminders.filter((x) => x.status === "pending").length;
      return `${r.simulated ? "Test mode: the email was written out in the invoice history but not delivered." : `Sent ${inv.number} to ${inv.client_email}.`} ` +
        `${pending} reminder(s) are scheduled and will go out automatically until it's paid.\n\n${describe(d, base, false, { env, ws, base })}`;
    },
  },
  {
    name: "send_reminder",
    title: "Send the next reminder now",
    description:
      "Send the next scheduled reminder for a SENT invoice right away, instead of waiting for its date. Works only if the owner has switched on \"Let Claude send for me\" in Settings. " +
      "Reminders already go out automatically on schedule, so only call this when the user explicitly asks to nudge the client now, after confirming the invoice and client email with them.",
    schema: SendInvoiceSchema,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    async run({ env, ws, base }, args) {
      const inv = await loadInvoice(env, ws, args.invoice_number);
      requireSendPermission(ws, base, inv.number);
      if (inv.client_email && args.confirm_client_email.toLowerCase() !== inv.client_email.toLowerCase()) {
        throw new UserError(`Not sent: ${inv.number} goes to ${inv.client_email}, but you confirmed ${args.confirm_client_email}. Check with the user which address is right.`);
      }
      const r = await sendNextReminderNow(env, ws, inv.number, base, "claude");
      return `${r.simulated ? "Test mode: reminder written out in the history, not delivered." : `Reminder sent to ${inv.client_email}.`} Subject: "${r.subject}".`;
    },
  },
  {
    name: "payment_not_received",
    title: "Payment not received",
    description:
      "Use when the client pressed \"I've paid\" but the user checked and the money hasn't arrived. Clears the claim, keeps reminders going, and emails the client politely " +
      "asking them to check and send their UPI reference (UTR). Emails the client, so it works only if the owner has switched on \"Let Claude send for me\" in Settings. " +
      "Only call after the user clearly says the payment did not arrive; confirm the invoice and client email with them first.",
    schema: SendInvoiceSchema,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    async run({ env, ws, base }, args) {
      const inv = await loadInvoice(env, ws, args.invoice_number);
      requireSendPermission(ws, base, inv.number);
      if (inv.client_email && args.confirm_client_email.toLowerCase() !== inv.client_email.toLowerCase()) {
        throw new UserError(`Nothing changed: ${inv.number} goes to ${inv.client_email}, but you confirmed ${args.confirm_client_email}. Check with the user.`);
      }
      const r = await rejectClaim(env, ws, inv.number, base, "claude");
      return `${inv.number} marked as not received. ${r.emailed ? (r.simulated ? "Test mode: the email to the client was written out in the history, not delivered." : `${inv.client_email} was asked to check and send their UPI reference.`) : "No client email on file, so nobody was emailed."} Reminders continue until it's paid.`;
    },
  },
];

function cleanSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(cleanSchema);
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === "$schema") continue;
      if (k === "pattern" && (node as Record<string, unknown>).format === "email") continue;
      out[k] = cleanSchema(v);
    }
    return out;
  }
  return node;
}

const LIST_CACHE = TOOLS.map((t) => ({
  name: t.name,
  title: t.title,
  description: t.description,
  inputSchema: cleanSchema(z.toJSONSchema(t.schema, { io: "input" })),
  annotations: { title: t.title, ...t.annotations },
}));

export const toolList = () => LIST_CACHE;
