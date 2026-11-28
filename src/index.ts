// Chaser: Hono app (routes only; business logic lives in services/) and the hourly cron.
import { Hono, type Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { appUrl, DEMO_TOKEN, type Env, type Workspace } from "./env";
import { workspaceByToken, randomId, run, one } from "./db";
import { nowISO } from "./services/dates";
import { normalizeUdyam, bankRate, msmeInfo, setupDone, declarationText, notRegisteredText } from "./services/msme";
import { setupPage } from "./web/setup";
import { UpdateInvoiceSchema, SettingsSchema, MsmeSettingsSchema, NewWorkspaceSchema, formatZodError, formatForPeople, cleanEmails } from "./services/schemas";
import { UserError, deleteInvoice, listInvoices, workspaceStats, getInvoice, updateInvoice, markPaid, cancelInvoice, invoiceByPublicId, recordView, claimPaid } from "./services/invoices";
import { rejectClaim, sendInvoice, sendNextReminderNow, runDueReminders, payLink } from "./services/reminders";
import { isSimulated } from "./services/email";
import { googleConfigured, gmailConnected, authUrl, exchangeCode, encryptToken, disconnectGmail } from "./services/google";
import { handleMcp, rpcResponse, CORS_HEADERS } from "./mcp/handler";
import { errorPage } from "./web/layout";
import { landingPage, loginPage, codePage } from "./web/landing";
import { codesAvailable, requestLoginCode, verifyLoginCode } from "./services/loginCode";
import { smtpConfigured } from "./services/smtp";
import { dashboardPage, rowsForClient, statsForClient } from "./web/dashboard";
import { editorPage } from "./web/editor";
import { publicPage, notAvailablePage, isPhoneUA } from "./web/publicPage";
import { settingsPage } from "./web/settings";
import { privacyPage, termsPage } from "./web/legal";

type App = { Bindings: Env; Variables: { ws: Workspace } };
type C = Context<App>;
const app = new Hono<App>();

const COOKIE = "ck";
const base = (c: C) => appUrl(c.env, new URL(c.req.url).origin);
const mcpUrl = (c: C, ws: Workspace) => `${base(c)}/mcp/${ws.token}`;
const CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const BOT_UA = /bot|crawler|spider|preview|facebookexternalhit|whatsapp|headless|slurp/i;

function login(c: C, token: string) {
  setCookie(c, COOKIE, token, { httpOnly: true, secure: true, sameSite: "Lax", path: "/", maxAge: 31536000 });
}

/* ---------- Global headers ---------- */
app.use("*", async (c, next) => {
  await next();
  const p = c.req.path;
  c.res.headers.set("X-Content-Type-Options", "nosniff");
  c.res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  if (!p.startsWith("/mcp/")) {
    c.res.headers.set("X-Frame-Options", "DENY");
    if ((c.res.headers.get("content-type") || "").includes("text/html")) c.res.headers.set("Content-Security-Policy", CSP);
  }
  if (/^\/(app|api|mcp|i|auth)(\/|$)/.test(p) || p === "/login") c.res.headers.set("Cache-Control", "no-store");
});

app.get("/health", (c) => c.json({ ok: true }));
app.get("/privacy", (c) => c.html(privacyPage(c.env.CONTACT_EMAIL ?? "")));
app.get("/terms", (c) => c.html(termsPage(c.env.CONTACT_EMAIL ?? "")));
// Only the home, privacy and terms pages are public. Dashboards, the API, connector and pay pages stay out of search.
app.get("/robots.txt", (c) => c.text("User-agent: *\nAllow: /$\nAllow: /privacy\nAllow: /terms\nDisallow: /\n"));
app.all("/.well-known/*", (c) => c.json({ error: "not_found" }, 404)); // no OAuth: authless connector

/* ---------- MCP (the connector URL is the credential) ---------- */
app.all("/mcp/:token", async (c) => {
  const m = c.req.method;
  if (m === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (m !== "POST") return new Response(JSON.stringify({ error: "Use POST for MCP requests" }), { status: 405, headers: { Allow: "POST", "Content-Type": "application/json", ...CORS_HEADERS } });
  const ws = await workspaceByToken(c.env.DB, c.req.param("token"));
  if (!ws) return rpcResponse({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unknown workspace key. Copy the connector URL from your Chaser dashboard." } }, 401);
  return handleMcp(c.req.raw, c.env, ws, base(c));
});

/* ---------- Landing, signup, login ---------- */
app.get("/", (c) => c.html(landingPage({ google: googleConfigured(c.env), siteVerification: c.env.GOOGLE_SITE_VERIFICATION })));

app.post("/workspaces", async (c) => {
  // With Google configured, new accounts must sign up with a verified Google identity.
  if (googleConfigured(c.env)) return c.redirect("/auth/google", 303);
  const form = await c.req.parseBody();
  const values = { name: String(form.name ?? "").trim(), email: String(form.email ?? "").trim(), upi_id: String(form.upi_id ?? "").trim() };
  const parsed = NewWorkspaceSchema.safeParse(cleanEmails(values));
  if (!parsed.success) return c.html(landingPage({ error: formatZodError(parsed.error), values, google: googleConfigured(c.env) }), 400);
  const token = randomId(32);
  await run(
    c.env.DB,
    "INSERT INTO workspaces (name, email, token, sender_name, upi_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    parsed.data.name, parsed.data.email, token, parsed.data.name, parsed.data.upi_id || null, nowISO(),
  );
  login(c, token);
  return c.redirect("/app?welcome=1", 303);
});

const loginOpts = (c: C, extra: { email?: string; keyOpen?: boolean } = {}) => ({ google: googleConfigured(c.env), codes: codesAvailable(c.env), ...extra });
app.get("/login", (c) => c.html(loginPage(undefined, loginOpts(c))));
app.post("/login", async (c) => {
  const form = await c.req.parseBody();
  let key = String(form.key ?? "").trim();
  const fromUrl = key.match(/\/mcp\/([^/?#\s]+)/);
  if (fromUrl) key = fromUrl[1];
  const ws = await workspaceByToken(c.env.DB, key);
  if (!ws) return c.html(loginPage("That key doesn't match any workspace. Check for missing characters.", loginOpts(c, { keyOpen: true })), 401);
  login(c, ws.token);
  return c.redirect("/app", 303);
});
/* ---------- Sign in with Google + Connect Gmail ---------- */
// mode=login: find or create the workspace for this Google account. mode=connect: attach Gmail to the logged-in workspace.
// CSRF: a random state is kept in a short-lived HttpOnly cookie and must match what Google sends back.
const STATE_COOKIE = "gst";
app.get("/auth/google", async (c) => {
  if (!googleConfigured(c.env)) return c.html(errorPage(404, "Google sign-in isn't set up", "Log in with your workspace key instead."), 404);
  const mode = c.req.query("mode") === "connect" ? "connect" : "login";
  let hint: string | undefined;
  if (mode === "connect") {
    const ws = await workspaceByToken(c.env.DB, getCookie(c, COOKIE));
    if (!ws) return c.redirect("/login", 303);
    if (ws.token === DEMO_TOKEN) return c.redirect("/app/settings?gmail=demo", 303);
    hint = ws.gmail_address ?? ws.email;
  }
  const state = randomId(32);
  setCookie(c, STATE_COOKIE, `${state}.${mode}`, { httpOnly: true, secure: true, sameSite: "Lax", path: "/auth", maxAge: 600 });
  return c.redirect(authUrl(c.env, base(c), state, mode, hint), 302);
});

app.get("/auth/google/callback", async (c) => {
  const [savedState, mode] = (getCookie(c, STATE_COOKIE) || "").split(".");
  deleteCookie(c, STATE_COOKIE, { path: "/auth", secure: true });
  const g = googleConfigured(c.env);
  const failLogin = (msg: string) => c.html(loginPage(msg, loginOpts(c)), 400);
  const toSettings = (code: string) => c.redirect(`/app/settings?gmail=${code}`, 303);
  if (!g) return failLogin("Google sign-in isn't set up on this server.");
  if (c.req.query("error")) return mode === "connect" ? toSettings("denied") : failLogin("Google sign-in was cancelled.");
  const state = c.req.query("state") || "";
  if (!savedState || state.length !== savedState.length || state !== savedState) return failLogin("That sign-in attempt expired. Please try again.");

  let id;
  try {
    id = await exchangeCode(c.env, c.req.query("code") || "", base(c));
  } catch (e) {
    console.error("google callback:", e instanceof Error ? e.message : "unknown");
    return mode === "connect" ? toSettings("error") : failLogin("Google sign-in failed. Please try again.");
  }

  let ws: Workspace | null;
  let isNew = false;
  if (mode === "connect") {
    ws = await workspaceByToken(c.env.DB, getCookie(c, COOKIE));
    if (!ws) return c.redirect("/login", 303);
    if (ws.token === DEMO_TOKEN) return toSettings("demo");
    if (ws.google_sub && ws.google_sub !== id.sub) return toSettings("mismatch");
    const other = await one<{ id: number }>(c.env.DB, "SELECT id FROM workspaces WHERE google_sub = ? AND id != ?", id.sub, ws.id);
    if (other) return toSettings("taken");
    if (!ws.google_sub) await run(c.env.DB, "UPDATE workspaces SET google_sub = ? WHERE id = ?", id.sub, ws.id);
  } else {
    ws = await one<Workspace>(c.env.DB, "SELECT * FROM workspaces WHERE google_sub = ?", id.sub);
    if (!ws) {
      // Signed up with an email code before? Google has verified this address too, so open that same workspace
      // (and keep its connector link) instead of making a second one. Unverified, key-created workspaces are never matched.
      const byEmail = await one<Workspace>(c.env.DB, "SELECT * FROM workspaces WHERE lower(email) = ? AND email_verified = 1 AND google_sub IS NULL ORDER BY id LIMIT 1", id.email);
      if (byEmail) {
        await run(c.env.DB, "UPDATE workspaces SET google_sub = ? WHERE id = ? AND google_sub IS NULL", id.sub, byEmail.id);
        ws = { ...byEmail, google_sub: id.sub };
      }
    }
    if (!ws) {
      isNew = true;
      const token = randomId(32);
      await run(
        c.env.DB,
        "INSERT INTO workspaces (name, email, token, sender_name, upi_id, created_at, google_sub, email_verified) VALUES (?, ?, ?, ?, NULL, ?, ?, 1)",
        id.name, id.email, token, id.name, nowISO(), id.sub,
      );
      ws = (await workspaceByToken(c.env.DB, token))!;
    }
  }

  if (id.canSend && id.refreshToken) {
    await run(
      c.env.DB,
      "UPDATE workspaces SET gmail_address = ?, gmail_refresh_token = ?, gmail_connected_at = ? WHERE id = ?",
      id.email, await encryptToken(c.env, id.refreshToken), nowISO(), ws.id,
    );
    ws = { ...ws, gmail_address: id.email, gmail_refresh_token: "set" };
  }
  login(c, ws.token);
  if (mode === "connect") return toSettings(gmailConnected(c.env, ws) ? "connected" : "nosend");
  return c.redirect(isNew ? "/app?welcome=1" : "/app", 303);
});

/* ---------- Email login code (passwordless; also signs up new emails) ---------- */
app.post("/login/code", async (c) => {
  const email = String((await c.req.parseBody()).email ?? "").slice(0, 300);
  try {
    const sentTo = await requestLoginCode(c.env, email);
    return c.html(codePage(sentTo));
  } catch (e) {
    if (e instanceof UserError) return c.html(loginPage(e.message, loginOpts(c, { email })), 400);
    throw e;
  }
});
app.post("/login/verify", async (c) => {
  const form = await c.req.parseBody();
  const email = String(form.email ?? "").slice(0, 300);
  try {
    const { ws, isNew } = await verifyLoginCode(c.env, email, String(form.code ?? "").slice(0, 20));
    login(c, ws.token);
    return c.redirect(isNew ? "/app?welcome=1" : "/app", 303);
  } catch (e) {
    if (e instanceof UserError) return c.html(codePage(email.trim().toLowerCase(), e.message), 400);
    throw e;
  }
});

app.get("/demo", async (c) => {
  const ws = await workspaceByToken(c.env.DB, DEMO_TOKEN);
  if (!ws) return c.html(errorPage(404, "Demo not set up", "The demo workspace hasn't been seeded yet."), 404);
  login(c, ws.token);
  return c.redirect("/app", 303);
});
app.get("/logout", (c) => {
  deleteCookie(c, COOKIE, { path: "/", secure: true });
  return c.redirect("/", 303);
});

/* ---------- Auth for /app and /api (except the public claim endpoint) ---------- */
const auth = async (c: C, next: () => Promise<void>) => {
  const isApi = c.req.path.startsWith("/api/");
  if (c.req.path.startsWith("/api/public/")) return next();
  const ws = await workspaceByToken(c.env.DB, getCookie(c, COOKIE));
  if (!ws) return isApi ? c.json({ error: "Not logged in" }, 401) : c.redirect("/login", 303);
  if (isApi && c.req.method !== "GET" && !(c.req.header("content-type") || "").includes("application/json")) {
    return c.json({ error: "Send JSON" }, 415);
  }
  c.set("ws", ws);
  // One-time MSME setup: nothing else opens until the owner has answered and declared.
  const p = c.req.path;
  if (!setupDone(ws) && p !== "/app/setup" && p !== "/api/setup") {
    return isApi ? c.json({ error: "Finish the one-time setup first.", setup: "/app/setup" }, 403) : c.redirect("/app/setup", 303);
  }
  await next();
};
app.use("/app", auth);
app.use("/app/*", auth);
app.use("/api/*", auth);

/** Run an API action: UserError -> 400 with a friendly message; anything else -> 500 without details. */
async function api(c: C, fn: () => Promise<object>) {
  try {
    return c.json({ ok: true, ...(await fn()) });
  } catch (e) {
    if (e instanceof UserError) return c.json({ error: e.message }, 400);
    console.error("api error:", c.req.path.replace(/\/mcp\/[^/]+/, "/mcp/***"), e instanceof Error ? e.message : "unknown");
    return c.json({ error: "Something went wrong. Please try again." }, 500);
  }
}
async function jsonBody(c: C): Promise<Record<string, unknown>> {
  const raw = await c.req.text();
  if (raw.length > 100 * 1024) throw new UserError("Request too large.");
  try {
    const v = JSON.parse(raw || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    throw new UserError("Invalid JSON.");
  }
}

/* ---------- Dashboard pages ---------- */
app.get("/app", async (c) => {
  const ws = c.get("ws");
  const [rows, stats] = await Promise.all([listInvoices(c.env, ws), workspaceStats(c.env, ws)]);
  const emailHint = googleConfigured(c.env) && ws.token !== DEMO_TOKEN && isSimulated(c.env, ws);
  return c.html(dashboardPage(ws, mcpUrl(c, ws), rows, stats, emailHint, (r) => msmeInfo(c.env, ws, r)));
});
app.get("/app/setup", (c) => {
  const ws = c.get("ws");
  if (setupDone(ws)) return c.redirect("/app", 303); // answered once; changes happen in Settings
  return c.html(setupPage(ws));
});
app.get("/app/settings", (c) => {
  const ws = c.get("ws");
  return c.html(settingsPage(ws, mcpUrl(c, ws), isSimulated(c.env, ws), {
    google: googleConfigured(c.env),
    gmail: gmailConnected(c.env, ws) ? ws.gmail_address! : null,
    demo: ws.token === DEMO_TOKEN,
    smtp: smtpConfigured(c.env) ? c.env.SMTP_USER! : null,
    notice: c.req.query("gmail") ?? null,
    bankRate: bankRate(c.env),
  }));
});
app.get("/app/invoices/:number", async (c) => {
  const ws = c.get("ws");
  const d = await getInvoice(c.env, ws, c.req.param("number"));
  if (!d) return c.html(errorPage(404, "Invoice not found", "It may have been created in a different workspace."), 404);
  if (d.invoice.number !== c.req.param("number")) return c.redirect(`/app/invoices/${d.invoice.number}`, 302);
  return c.html(editorPage(ws, d, payLink(base(c), d.invoice), isSimulated(c.env, ws), msmeInfo(c.env, ws, d.invoice)));
});

/* ---------- Dashboard API (JSON) ---------- */
app.get("/api/invoices", async (c) => {
  const ws = c.get("ws");
  const [rows, stats] = await Promise.all([listInvoices(c.env, ws), workspaceStats(c.env, ws)]);
  return c.json({ invoices: rowsForClient(rows, (r) => msmeInfo(c.env, ws, r)), stats: statsForClient(stats) });
});
app.post("/api/invoices/:number", (c) =>
  api(c, async () => {
    const parsed = UpdateInvoiceSchema.safeParse(cleanEmails({ ...(await jsonBody(c)), invoice_number: c.req.param("number") }));
    if (!parsed.success) throw new UserError(formatForPeople(parsed.error));
    const { changed } = await updateInvoice(c.env, c.get("ws"), parsed.data, "you");
    return { changed };
  }),
);
app.post("/api/invoices/:number/send", (c) => api(c, () => sendInvoice(c.env, c.get("ws"), c.req.param("number"), base(c), "you")));
app.post("/api/invoices/:number/remind", (c) => api(c, () => sendNextReminderNow(c.env, c.get("ws"), c.req.param("number"), base(c), "you")));
app.post("/api/invoices/:number/paid", (c) => api(c, async () => ({ already: (await markPaid(c.env, c.get("ws"), c.req.param("number"), "you")).already })));
app.post("/api/invoices/:number/not-received", (c) => api(c, () => rejectClaim(c.env, c.get("ws"), c.req.param("number"), base(c), "you")));
app.post("/api/invoices/:number/delete", (c) => api(c, () => deleteInvoice(c.env, c.get("ws"), c.req.param("number"))));
app.post("/api/invoices/:number/cancel", (c) => api(c, async () => (await cancelInvoice(c.env, c.get("ws"), c.req.param("number"), "you"), {})));
app.post("/api/gmail/disconnect", (c) => api(c, async () => (await disconnectGmail(c.env, c.get("ws")), {})));
app.post("/api/settings", (c) =>
  api(c, async () => {
    const parsed = SettingsSchema.safeParse(cleanEmails(await jsonBody(c)));
    if (!parsed.success) throw new UserError(formatForPeople(parsed.error));
    const s = parsed.data;
    // A new email isn't proven yet, so email-code login stops opening this workspace until it is (Google sign-in still works).
    await run(c.env.DB, "UPDATE workspaces SET name = ?, sender_name = ?, email_verified = CASE WHEN lower(email) = lower(?) THEN email_verified ELSE 0 END, email = ?, upi_id = ? WHERE id = ?",
      s.name, s.sender_name, s.email, s.email, s.upi_id || null, c.get("ws").id);
    return {};
  }),
);

/** Save a Udyam registration (or "not registered") with its declaration. Used by the setup page and Settings. */
async function saveMsme(c: C, body: Record<string, unknown>, registered: boolean, wsIn?: Workspace) {
  const ws = wsIn ?? c.get("ws");
  const now = nowISO();
  if (!registered) {
    if (body.declare !== true) throw new UserError("Tick the declaration to continue.");
    await run(c.env.DB, "UPDATE workspaces SET msme_udyam = NULL, msme_size = NULL, msme_activity = NULL, msme_answered_at = ?, msme_declared_at = ?, msme_declaration = ? WHERE id = ?",
      now, now, notRegisteredText(ws.name), ws.id);
    return { covered: false, udyam: "" };
  }
  if (typeof body.msme_udyam === "string") body.msme_udyam = normalizeUdyam(body.msme_udyam);
  const parsed = MsmeSettingsSchema.safeParse(body);
  if (!parsed.success) throw new UserError(formatForPeople(parsed.error));
  const m = parsed.data;
  if (!m.msme_udyam) throw new UserError("Enter your Udyam registration number.");
  const same = ws.msme_declared_at && ws.msme_udyam === m.msme_udyam && ws.msme_size === m.msme_size && ws.msme_activity === m.msme_activity;
  if (!same && body.declare !== true) throw new UserError("Tick the declaration to confirm these Udyam details are your business's.");
  if (!same) {
    await run(c.env.DB, "UPDATE workspaces SET msme_udyam = ?, msme_size = ?, msme_activity = ?, msme_answered_at = COALESCE(msme_answered_at, ?), msme_declared_at = ?, msme_declaration = ? WHERE id = ?",
      m.msme_udyam, m.msme_size, m.msme_activity, now, now, declarationText(ws.name, m.msme_udyam, m.msme_size, m.msme_activity), ws.id);
  }
  return { covered: m.msme_activity !== "trading", udyam: m.msme_udyam };
}

app.post("/api/setup", (c) =>
  api(c, async () => {
    const ws = c.get("ws");
    if (setupDone(ws)) return { next: "/app" };
    const body = await jsonBody(c);
    // The business name is confirmed here: sign-ups by email code only have a guess made from the email address.
    const name = typeof body.business_name === "string" ? body.business_name.trim().replace(/\s+/g, " ") : "";
    if (!name || name.length > 120) throw new UserError("Enter your business name (up to 120 characters).");
    const named = { ...ws, name, sender_name: ws.sender_name === ws.name ? name : ws.sender_name };
    await saveMsme(c, body, body.registered === true, named);
    await run(c.env.DB, "UPDATE workspaces SET name = ?, sender_name = ? WHERE id = ?", named.name, named.sender_name, ws.id);
    return { next: "/app?welcome=1" };
  }),
);
app.post("/api/settings/claude-send", (c) =>
  api(c, async () => {
    const body = await jsonBody(c);
    if (typeof body.enabled !== "boolean") throw new UserError("Send enabled: true or false.");
    await run(c.env.DB, "UPDATE workspaces SET claude_can_send = ? WHERE id = ?", body.enabled ? 1 : 0, c.get("ws").id);
    return { enabled: body.enabled };
  }),
);
app.post("/api/settings/msme", (c) =>
  api(c, async () => {
    const body = await jsonBody(c);
    const off = typeof body.msme_udyam === "string" && !body.msme_udyam.trim();
    return saveMsme(c, body, !off);
  }),
);

/* ---------- Public pay page ---------- */
app.post("/api/public/:publicId/claimed", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const r = await claimPaid(c.env, c.req.param("publicId"), (body as { ref?: unknown })?.ref);
  return r === "not_found" ? c.json({ error: "Not found" }, 404) : c.json({ ok: true });
});
app.get("/i/:publicId", async (c) => {
  const found = await invoiceByPublicId(c.env, c.req.param("publicId"));
  if (!found) return c.html(notAvailablePage(), 404);
  const viewer = await workspaceByToken(c.env.DB, getCookie(c, COOKIE));
  const isOwner = viewer?.id === found.invoice.workspace_id;
  if (found.invoice.status === "draft" && !isOwner) return c.html(notAvailablePage(), 404);
  const ua = c.req.header("user-agent") || "";
  if (!isOwner && c.req.method === "GET" && ua && !BOT_UA.test(ua)) {
    c.executionCtx.waitUntil(recordView(c.env, found.invoice).catch(() => undefined));
  }
  return c.html(publicPage(found.ws, found.invoice, found.items, {
    ownerPreview: isOwner,
    msme: msmeInfo(c.env, found.ws, found.invoice),
    phone: isPhoneUA(ua),
    autoPay: c.req.query("pay") === "1", // arrived from the email's Pay button
  }));
});

/* ---------- Errors ---------- */
app.notFound((c) => {
  const p = c.req.path;
  if (p.startsWith("/api/") || p.startsWith("/mcp")) return c.json({ error: "Not found" }, 404);
  return c.html(errorPage(404, "Page not found", "The page you're looking for doesn't exist."), 404);
});
app.onError((err, c) => {
  console.error("unhandled:", c.req.path.startsWith("/mcp/") ? "/mcp/***" : c.req.path, err.message);
  if (c.req.path.startsWith("/api/") || c.req.path.startsWith("/mcp")) return c.json({ error: "Something went wrong" }, 500);
  return c.html(errorPage(500, "Something went wrong", "Please try again in a moment."), 500);
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      runDueReminders(env).then(
        (r) => console.log(`cron: sent ${r.sent}, skipped ${r.skipped}, failed ${r.failed}`),
        (e) => console.error("cron failed:", e instanceof Error ? e.message : "unknown"),
      ),
    );
  },
} satisfies ExportedHandler<Env>;

