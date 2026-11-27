// Sign in with Google (OpenID Connect) and sending mail through the user's own Gmail (Gmail API, gmail.send scope).
// Plain HTTPS calls to Google; no SDK. Refresh tokens are encrypted with AES-GCM before they touch the database.
import type { Env, Workspace } from "../env";
import { run } from "../db";
import type { EmailMessage, EmailResult } from "./email";

export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
// Sign-in asks only for identity (no "unverified app" screen, no Google review needed).
// Gmail sending is asked for separately, only when the user clicks "Connect Gmail" (incremental authorization).
const LOGIN_SCOPES = ["openid", "email", "profile"];
const CONNECT_SCOPES = [...LOGIN_SCOPES, GMAIL_SEND_SCOPE];
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";

export const googleConfigured = (env: Env) => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
export const gmailConnected = (env: Env, ws: Workspace) => googleConfigured(env) && !!ws.gmail_refresh_token && !!ws.gmail_address;
export const redirectUri = (base: string) => `${base}/auth/google/callback`;

export function authUrl(env: Env, base: string, state: string, mode: "login" | "connect", loginHint?: string): string {
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(base),
    response_type: "code",
    state,
  });
  if (mode === "connect") {
    q.set("scope", CONNECT_SCOPES.join(" "));
    q.set("access_type", "offline"); // a refresh token, so reminders can go out days later
    q.set("prompt", "consent"); // always return a refresh token, even on reconnect
    q.set("include_granted_scopes", "true");
  } else {
    q.set("scope", LOGIN_SCOPES.join(" "));
    q.set("prompt", "select_account");
  }
  if (loginHint) q.set("login_hint", loginHint);
  return `${AUTH_URL}?${q}`;
}

export interface GoogleIdentity {
  sub: string;
  email: string;
  name: string;
  refreshToken: string | null;
  canSend: boolean;
}

/** Exchange the authorization code. The ID token comes straight from Google's token endpoint over TLS, so its
 *  claims are trusted without a signature check (OpenID Connect Core 3.1.3.7); we still check iss, aud and expiry. */
export async function exchangeCode(env: Env, code: string, base: string): Promise<GoogleIdentity> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(base),
      grant_type: "authorization_code",
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { id_token?: string; refresh_token?: string; scope?: string; error?: string };
  if (!res.ok || !data.id_token) throw new Error(`token exchange failed: ${data.error ?? res.status}`);
  const c = decodeJwtPayload(data.id_token);
  const iss = String(c.iss ?? "");
  if (iss !== "https://accounts.google.com" && iss !== "accounts.google.com") throw new Error("bad issuer");
  if (c.aud !== env.GOOGLE_CLIENT_ID) throw new Error("bad audience");
  if (typeof c.exp !== "number" || c.exp * 1000 < Date.now() - 60_000) throw new Error("expired id token");
  if (!c.sub || !c.email) throw new Error("missing claims");
  if (c.email_verified !== true && c.email_verified !== "true") throw new Error("email not verified");
  const email = String(c.email).toLowerCase();
  return {
    sub: String(c.sub),
    email,
    name: String(c.name || email.split("@")[0]).slice(0, 120),
    refreshToken: data.refresh_token ?? null,
    canSend: (data.scope ?? "").split(" ").includes(GMAIL_SEND_SCOPE),
  };
}

function decodeJwtPayload(jwt: string): Record<string, unknown> {
  const part = jwt.split(".")[1];
  if (!part) throw new Error("malformed id token");
  return JSON.parse(new TextDecoder().decode(b64urlDecode(part)));
}

/* ---------- Token encryption (AES-GCM, 256-bit key derived from the secret) ---------- */

async function aesKey(env: Env): Promise<CryptoKey> {
  const secret = env.TOKEN_SECRET || env.GOOGLE_CLIENT_SECRET;
  if (!secret) throw new Error("no token secret");
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`chaser-token-v1:${secret}`));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptToken(env: Env, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(env), new TextEncoder().encode(plain)));
  const all = new Uint8Array(iv.length + ct.length);
  all.set(iv);
  all.set(ct, iv.length);
  return `v1:${b64urlEncode(all)}`;
}

export async function decryptToken(env: Env, stored: string): Promise<string> {
  if (!stored.startsWith("v1:")) throw new Error("unknown token format");
  const all = b64urlDecode(stored.slice(3));
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, await aesKey(env), all.slice(12));
  return new TextDecoder().decode(pt);
}

/* ---------- Access tokens ---------- */

const accessCache = new Map<number, { token: string; exp: number }>();

class GmailRevoked extends Error {}

async function accessToken(env: Env, ws: Workspace): Promise<string> {
  const hit = accessCache.get(ws.id);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  const refresh = await decryptToken(env, ws.gmail_refresh_token!);
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, refresh_token: refresh, grant_type: "refresh_token" }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (data.error === "invalid_grant") throw new GmailRevoked();
  if (!res.ok || !data.access_token) throw new Error(`Google returned ${data.error ?? res.status}`);
  accessCache.set(ws.id, { token: data.access_token, exp: Date.now() + (data.expires_in ?? 3600) * 1000 });
  return data.access_token;
}

/* ---------- Sending ---------- */

export async function sendViaGmail(env: Env, ws: Workspace, msg: EmailMessage): Promise<EmailResult> {
  try {
    const token = await accessToken(env, ws);
    const res = await fetch(SEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ raw: b64urlEncode(new TextEncoder().encode(buildMime(ws, msg))) }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; error?: { message?: string; status?: string } };
    if (res.status === 401) accessCache.delete(ws.id);
    if (!res.ok) return { ok: false, simulated: false, error: `Gmail: ${(data.error?.message || `error ${res.status}`).slice(0, 200)}` };
    return { ok: true, simulated: false, id: data.id, via: "gmail" };
  } catch (e) {
    if (e instanceof GmailRevoked) {
      await disconnectGmail(env, ws, false);
      return { ok: false, simulated: false, error: "Gmail access was removed in your Google account. Reconnect Gmail in Settings" };
    }
    return { ok: false, simulated: false, error: "Could not reach Gmail" };
  }
}

export async function disconnectGmail(env: Env, ws: Workspace, revoke = true): Promise<void> {
  accessCache.delete(ws.id);
  if (revoke && ws.gmail_refresh_token) {
    try {
      const token = await decryptToken(env, ws.gmail_refresh_token);
      await fetch(REVOKE_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token }) });
    } catch {
      /* best effort: the local copy is deleted either way */
    }
  }
  await run(env.DB, "UPDATE workspaces SET gmail_refresh_token = NULL, gmail_address = NULL, gmail_connected_at = NULL WHERE id = ?", ws.id);
}

/* ---------- MIME ---------- */

const clean = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
/** RFC 2047 encoded-word, so names and subjects with ₹ or Hindi survive every mail client. */
const encWord = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64Encode(new TextEncoder().encode(s))}?=`);
const quoteName = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? `"${s.replace(/["\\]/g, "")}"` : encWord(s));
const wrap76 = (s: string) => s.replace(/.{1,76}/g, "$&\r\n");

export interface MimeAddressing {
  fromName: string;
  fromAddr: string;
  replyTo?: string | null;
}

/** RFC 5322 message with plain + HTML alternatives, base64 bodies, RFC 2047 headers. CR/LF stripped from every header. */
export function buildMimeMessage(a: MimeAddressing, msg: EmailMessage): string {
  const boundary = `chaser_${crypto.randomUUID().replace(/-/g, "")}`;
  const headers = [
    `From: ${quoteName(clean(a.fromName).slice(0, 80))} <${clean(a.fromAddr)}>`,
    `To: ${clean(msg.to)}`,
    a.replyTo && a.replyTo.toLowerCase() !== a.fromAddr.toLowerCase() ? `Reply-To: ${clean(a.replyTo)}` : "",
    `Subject: ${encWord(clean(msg.subject))}`,
    `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ].filter(Boolean);
  const part = (type: string, body: string) =>
    `--${boundary}\r\nContent-Type: ${type}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(b64Encode(new TextEncoder().encode(body)))}`;
  return `${headers.join("\r\n")}\r\n\r\n${part("text/plain", msg.text)}${part("text/html", msg.html)}--${boundary}--\r\n`;
}

/** The user's own Gmail (Connect Gmail): from them, replies to their workspace email if different. */
export const buildMime = (ws: Workspace, msg: EmailMessage) =>
  buildMimeMessage({ fromName: ws.sender_name, fromAddr: ws.gmail_address!, replyTo: ws.email }, msg);

/* ---------- base64 ---------- */

function b64Encode(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const b64urlEncode = (bytes: Uint8Array) => b64Encode(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function b64urlDecode(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(b, (ch) => ch.charCodeAt(0));
}
