// Tiny D1 helpers and row types. Every query is parameterised with .bind().
import type { Workspace } from "./env";

export type InvoiceStatus = "draft" | "sent" | "paid" | "cancelled";
export type ReminderStatus = "pending" | "sent" | "skipped" | "failed";
export type Tone = "friendly" | "polite" | "firm" | "final";

export interface InvoiceRow {
  id: number;
  workspace_id: number;
  number: string;
  public_id: string;
  client_name: string;
  client_email: string | null;
  title: string;
  notes: string | null;
  currency: string;
  issue_date: string;
  due_date: string;
  status: InvoiceStatus;
  total_paise: number;
  view_count: number;
  first_viewed_at: string | null;
  sent_at: string | null;
  paid_at: string | null;
  client_claimed_paid_at: string | null;
  /** UPI id for this invoice only; null = the workspace default. */
  upi_id?: string | null;
  client_claim_ref?: string | null;
  claim_rejected_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ItemRow {
  id: number;
  invoice_id: number;
  position: number;
  description: string;
  quantity: number;
  unit_price_paise: number;
}

export interface ReminderRow {
  id: number;
  invoice_id: number;
  position: number;
  days_from_due: number;
  tone: Tone;
  subject: string;
  body: string;
  send_on: string;
  status: ReminderStatus;
  sent_at: string | null;
}

export interface EventRow {
  id: number;
  invoice_id: number;
  type: string;
  detail: string | null;
  created_at: string;
}

export async function one<T>(db: D1Database, sql: string, ...params: unknown[]): Promise<T | null> {
  return db.prepare(sql).bind(...params).first<T>();
}

export async function many<T>(db: D1Database, sql: string, ...params: unknown[]): Promise<T[]> {
  const r = await db.prepare(sql).bind(...params).all<T>();
  return r.results ?? [];
}

export async function run(db: D1Database, sql: string, ...params: unknown[]): Promise<D1Result> {
  return db.prepare(sql).bind(...params).run();
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/** Cryptographically random id from an unambiguous alphabet (rejection sampling, no modulo bias). */
export function randomId(length: number, alphabet = ALPHABET): string {
  const max = 256 - (256 % alphabet.length);
  let out = "";
  while (out.length < length) {
    const buf = new Uint8Array(length * 2);
    crypto.getRandomValues(buf);
    for (const b of buf) {
      if (b < max) out += alphabet[b % alphabet.length];
      if (out.length === length) break;
    }
  }
  return out;
}

export async function workspaceByToken(db: D1Database, token: string | undefined | null): Promise<Workspace | null> {
  if (!token || token.length < 16 || token.length > 128) return null;
  return one<Workspace>(db, "SELECT * FROM workspaces WHERE token = ?", token);
}
