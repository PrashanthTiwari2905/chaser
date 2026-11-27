// Passwordless email login: a 6-digit code, valid 10 minutes, single use, 5 wrong tries max.
// Works for sign-up too (an unknown email gets a new workspace once the code proves they own it).
import type { Env, Workspace } from "../env";
import { one, run, randomId } from "../db";
import { nowISO } from "./dates";
import { UserError } from "./invoices";
import { sendViaGmail } from "./google";
import { smtpConfigured, sendViaSmtp } from "./smtp";
import { escape } from "../web/layout";

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_HOUR = 5;

interface CodeRow {
  id: number;
  salt: string;
  code_hash: string;
  attempts: number;
}

async function sha256Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time string compare (both are hex digests of equal length). */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export const normalizeEmail = (e: string) => e.replace(/[\s\u00a0\u200b-\u200d\u2060\ufeff]/g, "").toLowerCase();

/** Can this server deliver login codes at all? */
export function codesAvailable(env: Env): boolean {
  return smtpConfigured(env) || !!(env.SYSTEM_SENDER_EMAIL && env.GOOGLE_CLIENT_ID) || !!env.RESEND_API_KEY || env.DEV_LOG_CODES === "1";
}

async function deliver(env: Env, to: string, code: string): Promise<boolean> {
  const subject = `${code} is your Chaser login code`;
  const text = `Your Chaser login code is ${code}\n\nIt works once and expires in 10 minutes.\n\nIf you didn't try to log in, you can ignore this email. Nobody can get in without the code.`;
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;color:#1d1b17;line-height:1.55">
<p>Your Chaser login code is</p><p style="font-size:30px;font-weight:600;letter-spacing:6px;margin:8px 0 16px">${escape(code)}</p>
<p style="color:#5a554b">It works once and expires in 10 minutes.<br>If you didn't try to log in, ignore this email. Nobody can get in without the code.</p></div>`;

  if (env.DEV_LOG_CODES === "1") console.log(`\n  [dev] Login code for ${to}: ${code}\n`);

  if (smtpConfigured(env)) {
    const r = await sendViaSmtp(env, { to, subject, text, html }, { fromName: "Chaser" });
    if (r.ok) return true;
    console.error("login code via smtp failed:", r.error);
  }
  if (env.SYSTEM_SENDER_EMAIL && env.GOOGLE_CLIENT_ID) {
    const sender = await one<Workspace>(
      env.DB,
      "SELECT * FROM workspaces WHERE lower(gmail_address) = ? AND gmail_refresh_token IS NOT NULL ORDER BY id LIMIT 1",
      normalizeEmail(env.SYSTEM_SENDER_EMAIL),
    );
    if (sender) {
      const asSystem = { ...sender, sender_name: "Chaser", email: sender.gmail_address! }; // no Reply-To for system mail
      const r = await sendViaGmail(env, asSystem, { to, subject, text, html });
      if (r.ok) return true;
      console.error("login code via gmail failed:", r.error);
    }
  }
  if (env.RESEND_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EMAIL_FROM || "Chaser <onboarding@resend.dev>", to: [to], subject, text, html }),
    }).catch(() => null);
    if (res?.ok) return true;
  }
  return env.DEV_LOG_CODES === "1";
}

export async function requestLoginCode(env: Env, rawEmail: string): Promise<string> {
  const email = normalizeEmail(rawEmail);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new UserError("Enter a valid email address.");
  if (!codesAvailable(env)) throw new UserError("Email login isn't available right now. Use Continue with Google.");
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const recent = await one<{ n: number }>(env.DB, "SELECT COUNT(*) AS n FROM login_codes WHERE email = ? AND created_at > ?", email, hourAgo);
  if ((recent?.n ?? 0) >= MAX_CODES_PER_HOUR) throw new UserError("Too many codes were requested for this email. Wait an hour, or use Continue with Google.");

  const code = randomId(6, "0123456789");
  const salt = randomId(16);
  // Any older unused code for this email stops working: only the newest one counts.
  await run(env.DB, "UPDATE login_codes SET used_at = ? WHERE email = ? AND used_at IS NULL", nowISO(), email);
  const ins = await run(
    env.DB,
    "INSERT INTO login_codes (email, salt, code_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
    email, salt, await sha256Hex(`${salt}:${code}`), new Date(Date.now() + CODE_TTL_MS).toISOString(), nowISO(),
  );
  if (!(await deliver(env, email, code))) {
    await run(env.DB, "DELETE FROM login_codes WHERE id = ?", ins.meta.last_row_id);
    throw new UserError("We couldn't send the email just now. Please try again, or use Continue with Google.");
  }
  return email;
}

/** Check the code. On success returns the workspace (creating one for a new email). */
export async function verifyLoginCode(env: Env, rawEmail: string, rawCode: string): Promise<{ ws: Workspace; isNew: boolean }> {
  const email = normalizeEmail(rawEmail);
  const code = rawCode.replace(/\D/g, "");
  const row = await one<CodeRow>(
    env.DB,
    "SELECT id, salt, code_hash, attempts FROM login_codes WHERE email = ? AND used_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 1",
    email, nowISO(),
  );
  if (!row || row.attempts >= MAX_ATTEMPTS) throw new UserError("That code has expired. Request a new one.");
  if (code.length !== 6 || !same(await sha256Hex(`${row.salt}:${code}`), row.code_hash)) {
    await run(env.DB, "UPDATE login_codes SET attempts = attempts + 1 WHERE id = ?", row.id);
    const left = MAX_ATTEMPTS - row.attempts - 1;
    throw new UserError(left > 0 ? `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong tries. Request a new code.");
  }
  const claim = await run(env.DB, "UPDATE login_codes SET used_at = ? WHERE id = ? AND used_at IS NULL", nowISO(), row.id);
  if (claim.meta.changes !== 1) throw new UserError("That code was already used. Request a new one.");

  const existing = await one<Workspace>(
    env.DB,
    // Only workspaces whose email was proven (Google or a previous code), or whose connected Gmail is this address.
    // An old key-created workspace could carry someone else's email, so it is never opened this way.
    "SELECT * FROM workspaces WHERE (lower(email) = ? AND email_verified = 1) OR lower(gmail_address) = ? ORDER BY (google_sub IS NOT NULL) DESC, id DESC LIMIT 1",
    email, email,
  );
  if (existing) return { ws: existing, isNew: false };
  const name = email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (m) => m.toUpperCase()).slice(0, 120) || "My business";
  const token = randomId(32);
  await run(env.DB, "INSERT INTO workspaces (name, email, token, sender_name, upi_id, created_at, email_verified) VALUES (?, ?, ?, ?, NULL, ?, 1)", name, email, token, name, nowISO());
  return { ws: (await one<Workspace>(env.DB, "SELECT * FROM workspaces WHERE token = ?", token))!, isNew: true };
}
