// Input schemas shared by the MCP tools and the dashboard API. Amounts are RUPEES at this edge.
import { z } from "zod";

export const TONES = ["friendly", "polite", "firm", "final"] as const;
export const LIST_STATUSES = ["draft", "sent", "viewed", "overdue", "paid", "cancelled"] as const;
export const PLACEHOLDERS = "{{client_name}}, {{amount}}, {{due_date}}, {{invoice_number}}, {{pay_link}}";

const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD");

const emailOrBlank = z.union([z.email().max(254), z.literal("")]);
const UPI_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;
const upiOrBlank = z.union([z.literal(""), z.string().trim().regex(UPI_RE, "UPI id looks like name@bank")]);

export const ItemSchema = z.object({
  description: z.string().trim().min(1).max(500).describe('What was delivered, e.g. "Brand identity design, April 2026".'),
  quantity: z.number().positive().max(1_000_000).default(1).describe("Units or hours. Defaults to 1."),
  unit_price: z
    .number()
    .min(0)
    .max(100_000_000)
    .describe("Price per unit in RUPEES (major units), e.g. 85000 for ₹85,000. Never paise."),
});

export const ReminderSchema = z.object({
  days_from_due: z
    .number()
    .int()
    .min(-30)
    .max(180)
    .describe("When to send, relative to the due date: -2 = two days before, 0 = on the due date, 7 = a week after."),
  tone: z.enum(TONES).default("polite").describe("friendly (before/at due), polite, firm, final. Escalate across the sequence."),
  subject: z.string().trim().min(1).max(200).describe("Email subject line. Placeholders allowed."),
  body: z
    .string()
    .trim()
    .min(1)
    .max(5000)
    .describe(
      `Complete plain-text email body in the user's own voice, ready to send. Placeholders: ${PLACEHOLDERS}. A pay-link button and footer are appended automatically.`,
    ),
});

const fields = {
  client_name: z.string().trim().min(1).max(200).describe("Client or company being billed."),
  client_email: emailOrBlank.optional().describe("Where the invoice and reminders go. Needed before the user can send."),
  title: z.string().trim().min(1).max(200).describe('Short invoice title, e.g. "April 2026 design work".'),
  items: z.array(ItemSchema).min(1).max(50).describe("Line items (1 to 50)."),
  due_in_days: z.number().int().min(0).max(365).optional().describe("Days after the issue date that payment is due. Use this OR due_date."),
  due_date: ymd.optional().describe("Due date as YYYY-MM-DD. Use this OR due_in_days."),
  issue_date: ymd.optional().describe("YYYY-MM-DD. Defaults to today (India time)."),
  notes: z.string().trim().max(2000).optional().describe("Payment terms or a note shown on the invoice, e.g. bank details, GSTIN, late fee."),
  upi_id: upiOrBlank
    .optional()
    .describe('UPI id to collect THIS invoice into, e.g. "studio@okicici", when the user names a specific account. Leave it out to use the default UPI id from Settings. Never guess one.'),
  reminders: z
    .array(ReminderSchema)
    .max(10)
    .optional()
    .describe("Reminder email sequence (0 to 10). Write 3 with escalating tone. If omitted or empty, 3 default templates are used."),
};

export const CreateInvoiceSchema = z
  .object(fields)
  .refine((v) => v.due_in_days !== undefined || v.due_date !== undefined, {
    message: "Provide due_in_days or due_date",
    path: ["due_date"],
  });

export const InvoiceNumberSchema = z.object({
  invoice_number: z.string().trim().min(1).max(40).describe('Invoice number, e.g. "INV-0001" (also accepts "1" or "inv-1").'),
});

export const UpdateInvoiceSchema = z.object({
  invoice_number: InvoiceNumberSchema.shape.invoice_number,
  client_name: fields.client_name.optional(),
  client_email: emailOrBlank.nullable().optional().describe('New client email. Pass "" to clear.'),
  title: fields.title.optional(),
  items: fields.items.optional().describe("Replaces ALL line items when provided."),
  due_in_days: fields.due_in_days,
  due_date: fields.due_date,
  issue_date: fields.issue_date,
  notes: z.string().trim().max(2000).nullable().optional().describe('Replaces the notes. Pass "" to clear.'),
  upi_id: upiOrBlank.nullable().optional().describe('UPI id for this invoice only. Pass "" to go back to the default UPI id from Settings.'),
  reminders: z
    .array(ReminderSchema)
    .max(10)
    .optional()
    .describe("Replaces all reminders that have NOT been sent yet (already-sent reminders are kept as history)."),
});

export const SendInvoiceSchema = z.object({
  invoice_number: InvoiceNumberSchema.shape.invoice_number,
  confirm_client_email: z
    .string()
    .trim()
    .max(254)
    .describe("The client email address you are sending to, exactly as the user confirmed it. Chaser refuses to send if it doesn't match the invoice."),
});

export const ListInvoicesSchema = z.object({
  status: z.enum(LIST_STATUSES).optional().describe("Filter by status. viewed and overdue are derived from sent invoices."),
  client_name: z.string().trim().max(200).optional().describe("Case-insensitive substring match on client name."),
  limit: z.number().int().min(1).max(50).default(20).describe("Max rows (default 20, max 50)."),
});

export const SettingsSchema = z.object({
  name: z.string().trim().min(1).max(120),
  sender_name: z.string().trim().min(1).max(120),
  email: z.email().max(254),
  upi_id: z.union([
    z.literal(""),
    z.string().trim().regex(/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/, "UPI id looks like name@bank"),
  ]),
});

/** Business details Claude can save (MCP update_settings). Left out on purpose: the login email (it's how the owner
 *  signs in) and the MSME registration (it needs the owner's own declaration). Both change only in Settings. */
export const UpdateSettingsSchema = z
  .object({
    business_name: SettingsSchema.shape.name.optional().describe("Workspace / business name."),
    sender_name: SettingsSchema.shape.sender_name.optional().describe("The name clients see on invoices, emails and the pay page."),
    upi_id: SettingsSchema.shape.upi_id.optional().describe('UPI id for the scan-to-pay QR on every pay page, e.g. "name@okhdfc". Pass "" to remove it. Use exactly what the user typed; never guess or invent one.'),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: "Pass at least one setting to change" });

/** MSME protection settings. An empty Udyam number switches it off. */
export const MsmeSettingsSchema = z
  .object({
    msme_udyam: z.union([z.literal(""), z.string().trim().regex(/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/, "should look like UDYAM-MH-12-0012345")]),
    msme_size: z.enum(["", "micro", "small"]).default(""),
    msme_activity: z.enum(["", "services", "manufacturing", "trading"]).default(""),
  })
  .refine((v) => !v.msme_udyam || v.msme_size, { message: "choose micro or small", path: ["msme_size"] })
  .refine((v) => !v.msme_udyam || v.msme_activity, { message: "choose what your business does", path: ["msme_activity"] });

export const NewWorkspaceSchema = z.object({
  name: SettingsSchema.shape.name,
  email: SettingsSchema.shape.email,
  upi_id: SettingsSchema.shape.upi_id.optional(),
});

export type CreateInvoiceInput = z.infer<typeof CreateInvoiceSchema>;
export type UpdateInvoiceInput = z.infer<typeof UpdateInvoiceSchema>;
export type ListInvoicesInput = z.infer<typeof ListInvoicesSchema>;
export type ReminderInput = z.infer<typeof ReminderSchema>;

/** Flatten zod issues into one line Claude (or a person) can act on. */
/** Remove characters people can't see but copy-paste brings along: spaces, non-breaking and zero-width characters. */
export const cleanEmail = (v: unknown) => (typeof v === "string" ? v.replace(/[\s\u00a0\u200b-\u200d\u2060\ufeff]/g, "") : v);

/** Clean every email-ish field of an input object before validation. */
export function cleanEmails<T>(input: T): T {
  if (!input || typeof input !== "object") return input;
  const o = { ...(input as Record<string, unknown>) };
  for (const k of ["client_email", "email"]) if (k in o) o[k] = cleanEmail(o[k]);
  return o as T;
}

const FIELD_LABELS: Record<string, string> = {
  client_email: "Client email", client_name: "Client name", email: "Email", title: "Title", notes: "Notes",
  issue_date: "Issue date", due_date: "Due date", items: "Line item", reminders: "Reminder", upi_id: "UPI id",
  name: "Name", sender_name: "Name clients see", description: "description", quantity: "quantity", unit_price: "price",
  days_from_due: "days from due", subject: "subject", body: "email text",
  msme_udyam: "Udyam number", msme_size: "Enterprise size", msme_activity: "What you do",
};

/** Messages for people (dashboard/settings): "Client email doesn't look like an email address". */
export function formatForPeople(err: z.ZodError): string {
  return err.issues
    .slice(0, 3)
    .map((i) => {
      const parts = i.path.map((p) => (typeof p === "number" ? String(p + 1) : FIELD_LABELS[String(p)] ?? String(p)));
      const label = parts.join(" ");
      const msg = /email/i.test(i.message) ? "doesn't look like an email address. Check for typos" : i.message.replace(/^Invalid input: /, "").toLowerCase();
      return label ? `${label.charAt(0).toUpperCase()}${label.slice(1)}: ${msg}` : msg;
    })
    .join(". ");
}

export function formatZodError(err: z.ZodError): string {
  return err.issues
    .slice(0, 6)
    .map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message))
    .join("; ");
}
