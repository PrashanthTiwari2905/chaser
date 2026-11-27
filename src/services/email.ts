// Email delivery. Order: the workspace's own Gmail (if connected), then Chaser's Gmail over SMTP (App Password),
// then Resend (if RESEND_API_KEY is set),
// otherwise simulated mode: the email is fully rendered and kept in the timeline, but not delivered.
import { DEMO_TOKEN, type Env, type Workspace } from "../env";
import { gmailConnected, sendViaGmail } from "./google";
import { smtpConfigured, sendViaSmtp } from "./smtp";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailResult {
  ok: boolean;
  simulated: boolean;
  error?: string;
  id?: string;
  via?: "gmail" | "smtp" | "resend";
}

export function isSimulated(env: Env, ws: Workspace): boolean {
  // The shared reviewer workspace never sends real email, so it cannot be used to spam anyone.
  if (ws.token === DEMO_TOKEN) return true;
  return !gmailConnected(env, ws) && !smtpConfigured(env) && !env.RESEND_API_KEY;
}

/** "Riya Sharma via Chaser <onboarding@resend.dev>" */
function fromHeader(env: Env, ws: Workspace): string {
  const raw = env.EMAIL_FROM || "Chaser <onboarding@resend.dev>";
  const addr = raw.match(/<([^>]+)>/)?.[1] ?? raw.trim();
  const name = ws.sender_name.replace(/["<>\r\n\\]/g, "").slice(0, 60);
  return `"${name} via Chaser" <${addr}>`;
}

export async function sendEmail(env: Env, ws: Workspace, msg: EmailMessage): Promise<EmailResult> {
  if (isSimulated(env, ws)) return { ok: true, simulated: true };
  if (gmailConnected(env, ws)) return sendViaGmail(env, ws, msg);
  if (smtpConfigured(env)) {
    const name = ws.sender_name.replace(/["<>\r\n\\]/g, "").slice(0, 60);
    return sendViaSmtp(env, msg, { fromName: `${name} via Chaser`, replyTo: ws.email });
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: fromHeader(env, ws),
        to: [msg.to],
        reply_to: ws.email,
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) return { ok: false, simulated: false, error: (data.message || `Email provider returned ${res.status}`).slice(0, 300) };
    return { ok: true, simulated: false, id: data.id, via: "resend" };
  } catch {
    return { ok: false, simulated: false, error: "Could not reach the email provider" };
  }
}
