// MSME protection. Indian law gives registered micro and small businesses two levers against late payers, and most
// never use them. Chaser puts both on the invoice, the pay page and every reminder, so the client's own accountant
// has a reason to pay on time:
//   - MSMED Act 2006, Section 15: the buyer must pay by the agreed date, and the agreed period can't exceed 45 days.
//   - Section 16: after that, compound interest with monthly rests at 3x the RBI bank rate.
//   - Income Tax Act, Section 43B(h) (from FY 2023-24): a buyer who pays late can deduct the expense only in the
//     year they actually pay, not the year they booked it.
// Covered: micro and small enterprises with a Udyam registration, in manufacturing or services. Not traders, not medium.
// Pure functions, no I/O. General information, not legal advice; the UI says so.
import type { Env, Workspace } from "../env";
import type { InvoiceRow } from "../db";
import { addDays, daysBetween, fmtDate, istDateOf, todayIST } from "./dates";
import { formatINR } from "./money";

export const UDYAM_RE = /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/;
export const LEGAL_MAX_DAYS = 45;
export const DEFAULT_BANK_RATE = 5.75;
export const MSME_SIZES = ["micro", "small"] as const;
export const MSME_ACTIVITIES = ["services", "manufacturing", "trading"] as const;

/** "udyam mh 12 0012345" or "UDYAM-MH-12-0012345 " -> "UDYAM-MH-12-0012345". */
export function normalizeUdyam(raw: string): string {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const m = s.match(/^UDYAM([A-Z]{2})(\d{2})(\d{7})$/);
  return m ? `UDYAM-${m[1]}-${m[2]}-${m[3]}` : raw.trim().toUpperCase();
}

export type MsmeFields = Pick<Workspace, "msme_udyam" | "msme_size" | "msme_activity"> & { msme_declared_at?: string | null };

/** Has the owner answered the one-time MSME question? Until then the dashboard and Claude are locked. */
export const setupDone = (ws: Pick<Workspace, "msme_answered_at">) => !!ws.msme_answered_at;

/** The declaration an owner ticks for a Udyam number. Built on the server from the saved values, so the stored
 *  record says exactly what was declared. The setup and settings pages show the same words. */
export function declarationText(business: string, udyam: string, size: string, activity: string): string {
  return `I, the owner of ${business}, declare that Udyam registration number ${udyam} belongs to this business, that it is a ${size} enterprise in ${activity}, and that these details are true. I understand that Chaser shows this number and the related payment rules to my clients, that Chaser does not verify it, and that I am responsible for it.`;
}

export function notRegisteredText(business: string): string {
  return `I, the owner of ${business}, declare that this business does not have a Udyam (MSME) registration. I will add it in Settings if that changes.`;
}

/** Is this workspace covered by Sections 15, 16 and 43B(h)? Needs a declared Udyam number. */
export function msmeProtected(ws: MsmeFields): boolean {
  return (
    !!ws.msme_udyam && UDYAM_RE.test(ws.msme_udyam) && !!ws.msme_declared_at &&
    (ws.msme_size === "micro" || ws.msme_size === "small") &&
    (ws.msme_activity === "services" || ws.msme_activity === "manufacturing")
  );
}

export function bankRate(env: Pick<Env, "RBI_BANK_RATE">): number {
  const n = Number(env.RBI_BANK_RATE);
  return Number.isFinite(n) && n > 0 && n < 50 ? n : DEFAULT_BANK_RATE;
}

/** Section 16 interest in paise: compound, monthly rests, at `annualPct` a year, for `days` days late.
 *  Months are counted as 30-day periods; a part month earns simple interest for its days. */
export function statutoryInterest(principalPaise: number, annualPct: number, days: number): number {
  if (days <= 0 || principalPaise <= 0) return 0;
  const r = annualPct / 100 / 12;
  const months = Math.floor(days / 30);
  const rest = days % 30;
  const amount = principalPaise * Math.pow(1 + r, months) * (1 + (r * rest) / 30);
  return Math.round(amount - principalPaise);
}

export interface MsmeInfo {
  udyam: string;
  size: string;
  /** The legal pay-by date: the due date, or invoice date + 45 days if that comes first. */
  deadline: string;
  /** The due date is later than the law allows, so the 45-day limit applies instead. */
  capped: boolean;
  /** Days until the deadline (negative once passed). */
  daysLeft: number;
  late: boolean;
  daysLate: number;
  /** Interest so far (or up to the day it was paid). */
  interestPaise: number;
  /** 3x the RBI bank rate, in percent a year. */
  annualRate: number;
  bankRate: number;
}

/** Legal dates and interest for one invoice, or null if the seller isn't covered or the invoice is cancelled.
 *  The 45 days are counted from the invoice date (the law counts from acceptance; the invoice date is the
 *  earliest and simplest stand-in, and the UI says so). */
export function msmeInfo(env: Pick<Env, "RBI_BANK_RATE">, ws: MsmeFields, inv: Pick<InvoiceRow, "issue_date" | "due_date" | "status" | "paid_at" | "currency" | "total_paise">, today = todayIST()): MsmeInfo | null {
  if (!msmeProtected(ws) || inv.status === "cancelled" || inv.currency !== "INR") return null;
  const cap = addDays(inv.issue_date, LEGAL_MAX_DAYS);
  const deadline = inv.due_date < cap ? inv.due_date : cap;
  const end = inv.status === "paid" && inv.paid_at ? istDateOf(inv.paid_at) : today;
  const daysLate = Math.max(0, daysBetween(deadline, end));
  const br = bankRate(env);
  const annualRate = Math.round(br * 3 * 100) / 100;
  return {
    udyam: ws.msme_udyam!,
    size: ws.msme_size!,
    deadline,
    capped: inv.due_date > cap,
    daysLeft: daysBetween(today, deadline),
    late: daysLate > 0,
    daysLate,
    interestPaise: statutoryInterest(inv.total_paise, annualRate, daysLate),
    annualRate,
    bankRate: br,
  };
}

const sizeWord = (s: string) => (s === "micro" ? "micro" : "small");

/** One short paragraph added to the invoice email and every reminder. Calm, factual, no threats. */
export function msmeEmailNote(m: MsmeInfo, sender: string): string {
  if (!m.late) {
    return `Please pay by ${fmtDate(m.deadline)}. ${sender} is a registered ${sizeWord(m.size)} enterprise (${m.udyam}), so if this is a business expense for you, paying by then keeps your tax deduction for this year (Section 43B(h), Income Tax Act).`;
  }
  return `The legal payment date for this invoice was ${fmtDate(m.deadline)} (${sender} is a registered ${sizeWord(m.size)} enterprise, ${m.udyam}). Under Section 16 of the MSMED Act, interest of about ${formatINR(m.interestPaise)} has built up so far, and the tax deduction under Section 43B(h) moves to the year it's paid.`;
}

/** One line for Claude (MCP get_invoice / list_invoices). */
export function msmeSummary(m: MsmeInfo, status: string): string {
  if (status === "paid") return m.late ? `paid ${m.daysLate} day(s) after the legal date of ${fmtDate(m.deadline)}; statutory interest for that delay: about ${formatINR(m.interestPaise)}` : `paid within the legal limit (${fmtDate(m.deadline)})`;
  if (m.late) return `${m.daysLate} day(s) past the legal pay-by date of ${fmtDate(m.deadline)}: the client has lost this year's 43B(h) tax deduction and owes about ${formatINR(m.interestPaise)} interest so far (MSMED Act s.16, ${m.annualRate}% a year)`;
  const left = m.daysLeft === 0 ? "today" : `in ${m.daysLeft} day(s)`;
  return `legal pay-by date ${fmtDate(m.deadline)} (${left}); paying after that costs the client their 43B(h) tax deduction for this year${m.capped ? ". Note: the due date is later than the 45-day legal limit, so the limit applies" : ""}`;
}

