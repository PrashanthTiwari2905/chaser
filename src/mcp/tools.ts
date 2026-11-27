// MCP tool definitions. Descriptions are what Claude reads, so they are precise about units and safety.
import { z } from "zod";
import type { Env, Workspace } from "../env";
import {
  CreateInvoiceSchema,
  UpdateInvoiceSchema,
  ListInvoicesSchema,
  InvoiceNumberSchema,
} from "../services/schemas";
import { createInvoice, updateInvoice, listInvoices, getInvoice, markPaid, UserError, type InvoiceDetail } from "../services/invoices";
import { formatINR } from "../services/money";
import { fmtDate, fmtDateTime, offsetLabel, relativeDay, todayIST, daysBetween } from "../services/dates";
import { payLink } from "../services/reminders";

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

function describe(d: InvoiceDetail, base: string, full: boolean): string {
  const inv = d.invoice;
  const L: string[] = [];
  L.push(`${inv.number} · ${inv.client_name}${inv.client_email ? ` <${inv.client_email}>` : " (no client email yet)"}`);
  L.push(`Title: ${inv.title}`);
  L.push(`Status: ${d.status.toUpperCase()}${inv.client_claimed_paid_at && inv.status === "sent" ? " (client says they have paid, awaiting your confirmation)" : ""}`);
  L.push(`Total: ${formatINR(inv.total_paise)} · Issued ${fmtDate(inv.issue_date)} · Due ${fmtDate(inv.due_date)}${inv.status === "sent" ? ` (${dueWords(inv.due_date)})` : ""}`);
  if (inv.sent_at) L.push(`Sent: ${fmtDateTime(inv.sent_at)}`);
  if (inv.paid_at) L.push(`Paid: ${fmtDateTime(inv.paid_at)}`);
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

const DRAFT_NOTE =
  "This is a DRAFT. Nothing has been emailed. Tell the user to open the review link, check it, and press \"Send invoice\" in Chaser. You cannot send it yourself.";

export const TOOLS: Tool[] = [
  {
    name: "create_invoice",
    title: "Create draft invoice",
    description:
      "Create a DRAFT invoice with line items and a payment-reminder email sequence. Amounts are in rupees (major units). " +
      "Write the reminders yourself: ideally 3, escalating friendly → polite → firm (→ final), each a complete ready-to-send email in the user's voice. " +
      "Nothing is emailed: the user must review and press Send in the Chaser dashboard. Returns the invoice number, schedule and review link.",
    schema: CreateInvoiceSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    async run({ env, ws, base }, args) {
      const d = await createInvoice(env, ws, args, "claude");
      return `Created draft invoice ${d.invoice.number}.\n\n${describe(d, base, false)}\n\n${DRAFT_NOTE}`;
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
    async run({ env, ws, base }, args) {
      const { detail, changed } = await updateInvoice(env, ws, args, "claude");
      const head = changed.length ? `Updated ${detail.invoice.number}: ${changed.join(", ")}.` : `No changes were needed for ${detail.invoice.number}.`;
      return `${head}\n\n${describe(detail, base, true)}${detail.status === "draft" ? `\n\n${DRAFT_NOTE}` : ""}`;
    },
  },
  {
    name: "list_invoices",
    title: "List invoices",
    description:
      "List the user's invoices, newest first, as a compact table (number, client, total, due date, status). " +
      "Filter by status (draft, sent, viewed, overdue, paid, cancelled) and/or a client name substring. Use for questions like \"who owes me money?\".",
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
        return `${r.number} | ${r.client_name} | ${formatINR(r.total_paise)} | due ${fmtDate(r.due_date)} | ${r.display_status}${flag} | reminders ${r.reminders_sent}/${r.reminders_total}`;
      });
      const owed = rows.filter((r) => r.status === "sent").reduce((s, r) => s + r.total_paise, 0);
      return `number | client | total | due | status | reminders sent\n${lines.join("\n")}\n\n${rows.length} invoice(s) shown. Unpaid sent total in this list: ${formatINR(owed)}. Dashboard: ${base}/app`;
    },
  },
  {
    name: "get_invoice",
    title: "Get invoice details",
    description:
      "Full detail for one invoice by invoice_number: line items, status, whether and when the client viewed it, reminder schedule and what has been sent, and recent activity. " +
      "Use for \"has Acme paid?\" or \"when did they open it?\". Call list_invoices first if you do not know the number.",
    schema: InvoiceNumberSchema,
    annotations: { readOnlyHint: true, openWorldHint: false },
    async run({ env, ws, base }, args) {
      const d = await getInvoice(env, ws, args.invoice_number, 10);
      if (!d) throw new UserError(`Invoice ${args.invoice_number} not found. Call list_invoices to see valid numbers.`);
      return describe(d, base, true);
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
