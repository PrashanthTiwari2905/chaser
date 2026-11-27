// Sending through Gmail's SMTP server with an App Password: no OAuth screen, no "unverified app" warning, no domain.
// Runs on Cloudflare Workers via TCP sockets (cloudflare:sockets), implicit TLS on port 465.
// Every message goes out from SMTP_USER as "<Sender> via Chaser", with Reply-To set to the workspace owner.
import type { Env } from "../env";
import type { EmailMessage, EmailResult } from "./email";
import { buildMimeMessage } from "./google";

interface SocketLike {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  close(): Promise<void> | void;
}
type ConnectFn = (addr: { hostname: string; port: number }, opts: { secureTransport: "on" | "off" | "starttls" }) => SocketLike;

/** Local dev and tests run in Node, which has no cloudflare:sockets; they install a stand-in here. Never set in production. */
async function getConnect(): Promise<ConnectFn> {
  const override = (globalThis as { __CHASER_CONNECT__?: ConnectFn }).__CHASER_CONNECT__;
  if (override) return override;
  return (await import("cloudflare:sockets")).connect as unknown as ConnectFn;
}

export const smtpConfigured = (env: Env) => !!(env.SMTP_USER && env.SMTP_PASS);

class SmtpError extends Error {}

/** Minimal SMTP client: EHLO, AUTH PLAIN, MAIL, RCPT, DATA, QUIT. Multi-line replies handled. */
async function smtpSend(env: Env, from: string, to: string, data: string): Promise<void> {
  const connect = await getConnect();
  const socket = connect({ hostname: env.SMTP_HOST || "smtp.gmail.com", port: Number(env.SMTP_PORT || 465) }, { secureTransport: "on" });
  const reader = socket.readable.getReader();
  const writer = socket.writable.getWriter();
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let buf = "";

  async function reply(expect: number): Promise<string> {
    const lines: string[] = [];
    for (;;) {
      let nl: number;
      while ((nl = buf.indexOf("\r\n")) === -1) {
        const { value, done } = await reader.read();
        if (done) throw new SmtpError("connection closed by mail server");
        buf += dec.decode(value, { stream: true });
      }
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 2);
      lines.push(line);
      if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) break; // last line of a (possibly multi-line) reply
    }
    const last = lines[lines.length - 1];
    if (Number(last.slice(0, 3)) !== expect) throw new SmtpError(last.slice(0, 200));
    return lines.join("\n");
  }
  const send = (line: string) => writer.write(enc.encode(`${line}\r\n`));

  try {
    await reply(220);
    await send("EHLO chaser.workers.dev");
    await reply(250);
    const pass = (env.SMTP_PASS || "").replace(/\s+/g, ""); // Google shows app passwords as "abcd efgh ijkl mnop"
    await send(`AUTH PLAIN ${btoa(`\0${env.SMTP_USER}\0${pass}`)}`);
    await reply(235);
    await send(`MAIL FROM:<${from}>`);
    await reply(250);
    await send(`RCPT TO:<${to}>`);
    await reply(250);
    await send("DATA");
    await reply(354);
    // Dot-stuffing: a line starting with "." gets an extra "." so it can't end the message early.
    await writer.write(enc.encode(`${data.replace(/\r\n\./g, "\r\n..")}\r\n.\r\n`));
    await reply(250);
    await send("QUIT").catch(() => undefined);
  } finally {
    try { reader.releaseLock(); writer.releaseLock(); } catch { /* ignore */ }
    try { await socket.close(); } catch { /* ignore */ }
  }
}

function friendly(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/^535/.test(m)) return "Gmail rejected the app password. Create a new one at myaccount.google.com/apppasswords";
  if (/^550|^553/.test(m)) return `Gmail refused the recipient address (${m.slice(4, 120)})`;
  if (/timed out/.test(m)) return "The mail server took too long to answer";
  return `Mail server error: ${m.slice(0, 160)}`;
}

export async function sendViaSmtp(env: Env, msg: EmailMessage, opts: { fromName: string; replyTo?: string | null }): Promise<EmailResult> {
  const from = env.SMTP_USER!;
  if (/[\r\n<>]/.test(msg.to)) return { ok: false, simulated: false, error: "Invalid recipient address" };
  const data = buildMimeMessage({ fromName: opts.fromName, fromAddr: from, replyTo: opts.replyTo }, msg);
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new SmtpError("timed out")), 20_000); });
    await Promise.race([smtpSend(env, from, msg.to, data), timeout]).finally(() => timer && clearTimeout(timer));
    return { ok: true, simulated: false, via: "smtp" };
  } catch (e) {
    console.error("smtp send failed:", e instanceof Error ? e.message.slice(0, 200) : "unknown");
    return { ok: false, simulated: false, error: friendly(e) };
  }
}
