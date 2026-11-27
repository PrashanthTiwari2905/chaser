// End-to-end test: bundles the real Worker and runs it in Node against an in-memory SQLite "D1".
// Covers the spec's section 16 acceptance checks without needing workerd (which needs macOS 13.5+).
// Run: npm test
import { execFileSync } from "node:child_process";
import { readFileSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test/.build/worker.mjs");
mkdirSync(path.dirname(out), { recursive: true });
execFileSync(path.join(root, "node_modules/.bin/esbuild"), [
  "src/index.ts", "--bundle", "--format=esm", "--platform=browser", "--log-level=warning", `--outfile=${out}`,
], { cwd: root, stdio: "inherit" });
const worker = (await import(out + "?t=" + Date.now())).default;

/* ---------- Minimal D1 on node:sqlite ---------- */
const sqlite = new DatabaseSync(":memory:");
sqlite.exec("PRAGMA foreign_keys = ON");
class Stmt {
  constructor(sql, params = []) { this.sql = sql; this.params = params; }
  bind(...p) {
    for (const v of p) if (v === undefined) throw new Error(`undefined bound in: ${this.sql.slice(0, 80)}`);
    return new Stmt(this.sql, p.map((v) => (typeof v === "boolean" ? Number(v) : v)));
  }
  runSync() {
    const s = sqlite.prepare(this.sql);
    if (/\breturning\b/i.test(this.sql)) { const rows = s.all(...this.params); return { success: true, results: rows, meta: { changes: rows.length } }; }
    const r = s.run(...this.params);
    return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
  async first() { return sqlite.prepare(this.sql).get(...this.params) ?? null; }
  async all() { return { success: true, results: sqlite.prepare(this.sql).all(...this.params), meta: {} }; }
  async run() { return this.runSync(); }
}
const DB = {
  prepare: (sql) => new Stmt(sql),
  async batch(stmts) {
    sqlite.exec("BEGIN");
    try { const r = stmts.map((s) => s.runSync()); sqlite.exec("COMMIT"); return r; } catch (e) { sqlite.exec("ROLLBACK"); throw e; }
  },
};
sqlite.exec(readFileSync(path.join(root, "migrations/0001_init.sql"), "utf8"));
sqlite.exec(readFileSync(path.join(root, "migrations/0002_google.sql"), "utf8"));
sqlite.exec(readFileSync(path.join(root, "seed/demo.sql"), "utf8"));

const env = { DB, APP_URL: "https://chaser.test.workers.dev", EMAIL_FROM: "Chaser <onboarding@resend.dev>" };
const BASE = env.APP_URL;
const DEMO = "demo-chaser-reviewer-2026-key-0001";

async function req(method, p, { body, headers = {}, cookie, cookies, e = env } = {}) {
  const pending = [];
  const h = { ...headers };
  if (cookie || cookies) h.cookie = [cookie ? `ck=${cookie}` : "", cookies ?? ""].filter(Boolean).join("; ");
  if (body !== undefined && typeof body !== "string") { body = JSON.stringify(body); h["content-type"] ??= "application/json"; }
  const res = await worker.fetch(new Request(BASE + p, { method, body, headers: h, redirect: "manual" }), e, { waitUntil: (x) => pending.push(x), passThroughOnException() {} });
  await Promise.all(pending);
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch {}
  return { status: res.status, headers: res.headers, text, json };
}
const MCP = `/mcp/${DEMO}`;
let rpcId = 0;
const rpc = (method, params) => req("POST", MCP, { body: { jsonrpc: "2.0", id: ++rpcId, method, params } });
const call = async (name, args) => (await rpc("tools/call", { name, arguments: args })).json.result;

let passed = 0, failed = 0;
function check(name, cond, info = "") {
  if (cond) { passed++; console.log(`  ✓ ${name}`); } else { failed++; console.log(`  ✗ ${name}${info ? `\n      ${String(info).slice(0, 400)}` : ""}`); }
}
function scriptsParse(html) {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  for (const s of scripts) { try { new Function(s); } catch (e) { return `${e.message} :: ${s.slice(0, 120)}`; } }
  return scripts.length ? true : "no scripts";
}

console.log("\nHealth and MCP protocol");
check("/health returns ok:true", (await req("GET", "/health")).json?.ok === true);
const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
check("initialize echoes protocol version", init.json?.result?.protocolVersion === "2025-06-18");
check("initialize has tools capability + instructions", !!init.json?.result?.capabilities?.tools && init.json.result.instructions.includes("DRAFTS"));
check("content-type is application/json", init.headers.get("content-type")?.includes("application/json"));
const notif = await req("POST", MCP, { body: { jsonrpc: "2.0", method: "notifications/initialized" } });
check("notification returns 202 empty", notif.status === 202 && notif.text === "");
const list = await rpc("tools/list");
const tools = list.json?.result?.tools ?? [];
check("tools/list returns exactly 5 tools", tools.length === 5, tools.map((t) => t.name));
check("tool schemas are clean objects", tools.every((t) => t.inputSchema.type === "object" && !t.inputSchema.$schema));
check("read-only hints set", tools.find((t) => t.name === "list_invoices").annotations.readOnlyHint === true);
check("ping returns {}", JSON.stringify((await rpc("ping")).json?.result) === "{}");
check("unknown method -32601", (await rpc("foo/bar")).json?.error?.code === -32601);
check("wrong token -> 401", (await req("POST", "/mcp/wrong-token-1234567890", { body: { jsonrpc: "2.0", id: 1, method: "ping" } })).status === 401);
const get405 = await req("GET", MCP);
check("GET /mcp -> 405 Allow: POST", get405.status === 405 && get405.headers.get("allow") === "POST");
const opt = await req("OPTIONS", MCP);
check("OPTIONS -> CORS", opt.status === 204 && opt.headers.get("access-control-allow-origin") === "*");
check("/.well-known/oauth-* -> 404", (await req("GET", "/.well-known/oauth-protected-resource")).status === 404);
check("MCP no-store", init.headers.get("cache-control") === "no-store");

console.log("\nClaude creates and reads invoices");
const listed = await call("list_invoices", {});
check("list_invoices shows seeded data", listed.content[0].text.includes("INV-0002") && listed.content[0].text.includes("overdue"), listed.content[0].text);
const created = await call("create_invoice", {
  client_name: "Acme Corp", client_email: "ap@acme.example", title: "April 2026 design work",
  items: [{ description: "Design work, April 2026", quantity: 1, unit_price: 85000 }], due_in_days: 15,
  reminders: [
    { days_from_due: -2, tone: "friendly", subject: "{{invoice_number}} due soon", body: "Hi {{client_name}}, {{amount}} is due {{due_date}}. {{pay_link}}" },
    { days_from_due: 3, tone: "polite", subject: "Following up on {{invoice_number}}", body: "Hi {{client_name}}, gentle nudge. {{pay_link}}" },
    { days_from_due: 7, tone: "firm", subject: "Overdue: {{invoice_number}}", body: "Hi {{client_name}}, this is now a week overdue. {{pay_link}}" },
  ],
});
const ctext = created.content[0].text;
check("create_invoice -> INV-0004 draft", !created.isError && ctext.includes("INV-0004") && ctext.includes("DRAFT"), ctext);
check("create returns review + public URLs", ctext.includes(`${BASE}/app/invoices/INV-0004`) && ctext.includes(`${BASE}/i/`));
check("total formatted ₹85,000", ctext.includes("₹85,000"));
check("3 reminders scheduled", (ctext.match(/^\s+\d\. .*(friendly|polite|firm)/gm) || []).length === 3, ctext);
const pubId = ctext.match(/\/i\/([A-Za-z0-9]+)/)[1];
const def = await call("create_invoice", { client_name: "Default Co", title: "Test", items: [{ description: "x", unit_price: 1000.5, quantity: 3 }], due_date: "2027-01-31" });
check("no reminders -> 3 defaults, decimal paise math", def.content[0].text.includes("₹3,001.50") && (def.content[0].text.match(/(friendly|polite|firm) · "/g) || []).length === 3, def.content[0].text);
const bad = await call("create_invoice", { client_name: "X", title: "Y", items: [] });
check("invalid input -> isError with field hint", bad.isError && /items/.test(bad.content[0].text), bad.content[0].text);
const nf = await call("get_invoice", { invoice_number: "INV-0042" });
check("not found -> actionable isError", nf.isError && nf.content[0].text.includes("list_invoices"));
const g = await call("get_invoice", { invoice_number: "4" });
check("get_invoice accepts '4'", !g.isError && g.content[0].text.includes("INV-0004"));
const ov = await call("list_invoices", { status: "overdue" });
check("list filter overdue", ov.content[0].text.includes("INV-0002") && !ov.content[0].text.includes("INV-0003"));

console.log("\nDashboard and editor");
check("/app without cookie redirects to login", (await req("GET", "/app")).status === 303);
const dash = await req("GET", "/app", { cookie: DEMO });
check("/app renders with Claude draft", dash.status === 200 && dash.text.includes("INV-0004") && dash.text.includes(`/mcp/${DEMO}`));
check("/app inline scripts parse", scriptsParse(dash.text) === true, scriptsParse(dash.text));
check("/app has CSP + no-store", !!dash.headers.get("content-security-policy") && dash.headers.get("cache-control") === "no-store");
const apiList = await req("GET", "/api/invoices", { cookie: DEMO });
check("/api/invoices JSON with stats", apiList.json?.invoices?.length === 5 && apiList.json.stats.overdueCount === 1, apiList.text.slice(0, 200));
check("claimed flag surfaces on dashboard", apiList.json.invoices.find((r) => r.number === "INV-0003").claimed === true);
const ed = await req("GET", "/app/invoices/INV-0004", { cookie: DEMO });
check("editor renders + scripts parse", ed.status === 200 && scriptsParse(ed.text) === true, scriptsParse(ed.text));
check("editor shows draft banner data", ed.text.includes('"createdBy":"claude"'));
check("editor 404 for unknown", (await req("GET", "/app/invoices/INV-0999", { cookie: DEMO })).status === 404);
const save = await req("POST", "/api/invoices/INV-0004", { cookie: DEMO, body: {
  client_name: "Acme Corp", client_email: "ap@acme.example", title: "April 2026 design work", notes: "Thanks!", issue_date: g.content[0].text.match(/Issued (\d+ \w+ \d+)/) ? undefined : undefined,
  items: [{ description: "Design work, April 2026", quantity: 1, unit_price: 85000 }, { description: "Rush fee", quantity: 2, unit_price: 2500 }],
  reminders: [{ days_from_due: 5, tone: "polite", subject: "Edited subject {{invoice_number}}", body: "Edited by a human. {{pay_link}}" }],
} });
check("dashboard save ok", save.json?.ok && save.json.changed.includes("line items"), save.text);
const after = (await call("get_invoice", { invoice_number: "INV-0004" })).content[0].text;
check("Claude sees human edit (₹90,000, edited reminder)", after.includes("₹90,000") && after.includes("Edited subject"), after);
const sameForm = {
  client_name: "Acme Corp", client_email: "ap@acme.example", title: "April 2026 design work", notes: "Thanks!",
  items: [{ description: "Design work, April 2026", quantity: 1, unit_price: 85000 }, { description: "Rush fee", quantity: 2, unit_price: 2500 }],
  reminders: [{ days_from_due: 5, tone: "polite", subject: "Edited subject {{invoice_number}}", body: "Edited by a human. {{pay_link}}" }],
};
const resave = await req("POST", "/api/invoices/INV-0004", { cookie: DEMO, body: sameForm });
check("re-saving an unchanged form logs no changes", resave.json?.ok && resave.json.changed.length === 0, resave.text);
const notesOnly = await req("POST", "/api/invoices/INV-0004", { cookie: DEMO, body: { ...sameForm, notes: "Late fee 1.5%" } });
check("editing only notes logs only notes", JSON.stringify(notesOnly.json?.changed) === '["notes"]', notesOnly.text);
check("form POST to API rejected (CSRF)", (await req("POST", "/api/invoices/INV-0004", { cookie: DEMO, body: "a=1", headers: { "content-type": "application/x-www-form-urlencoded" } })).status === 415);
check("bad save -> 400 message", (await req("POST", "/api/invoices/INV-0004", { cookie: DEMO, body: { items: [] } })).status === 400);

console.log("\nPublic pay page");
check("draft hidden from public (404)", (await req("GET", `/i/${pubId}`)).status === 404);
const prev = await req("GET", `/i/${pubId}`, { cookie: DEMO });
check("owner can preview draft", prev.status === 200 && prev.text.includes("Preview."));
const sendNoEmail = await req("POST", "/api/invoices/INV-0005/send", { cookie: DEMO, body: {} });
check("send without client email -> friendly 400", sendNoEmail.status === 400 && /email/i.test(sendNoEmail.json.error));
const sent = await req("POST", "/api/invoices/INV-0004/send", { cookie: DEMO, body: {} });
check("Send invoice (simulated)", sent.json?.ok && sent.json.simulated === true, sent.text);
check("double send blocked", (await req("POST", "/api/invoices/INV-0004/send", { cookie: DEMO, body: {} })).status === 400);
const pub = await req("GET", `/i/${pubId}`, { headers: { "user-agent": "Mozilla/5.0 (iPhone)" } });
check("public page renders invoice + QR + UPI link", pub.status === 200 && pub.text.includes("<svg") && pub.text.includes("upi://pay?pa=chaser-demo%40upi") && pub.text.includes("am=90000.00"));
check("public page noindex + scripts parse", pub.text.includes('name="robots" content="noindex"') && scriptsParse(pub.text) === true);
await req("GET", `/i/${pubId}`, { headers: { "user-agent": "WhatsApp/2.23" } });
await req("GET", `/i/${pubId}`, { cookie: DEMO, headers: { "user-agent": "Mozilla/5.0" } });
const viewed = (await call("get_invoice", { invoice_number: "INV-0004" })).content[0].text;
check("view counted once (bots + owner excluded)", viewed.includes("Viewed by client: 1 time"), viewed);
check("status derived as VIEWED", viewed.includes("Status: VIEWED"));

console.log("\nReminders, claims, payment");
const rem = await req("POST", "/api/invoices/INV-0004/remind", { cookie: DEMO, body: {} });
check("Send next reminder now", rem.json?.ok && rem.json.subject === "Edited subject INV-0004", rem.text);
const edAfter = await req("GET", "/app/invoices/INV-0004", { cookie: DEMO });
check("timeline holds rendered simulated email", edAfter.text.includes('"simulated":true') && edAfter.text.includes("Edited by a human."));
check("no reminders left -> friendly error", (await req("POST", "/api/invoices/INV-0004/remind", { cookie: DEMO, body: {} })).status === 400);
check("I've paid claim", (await req("POST", `/api/public/${pubId}/claimed`, { body: {} })).json?.ok === true);
check("claim visible to Claude", (await call("get_invoice", { invoice_number: "INV-0004" })).content[0].text.includes("client says they have paid"));
const paid = await call("mark_paid", { invoice_number: "INV-0004" });
check("mark_paid via Claude", paid.content[0].text.includes("PAID"));
check("mark_paid idempotent", (await call("mark_paid", { invoice_number: "INV-0004" })).content[0].text.includes("already"));
check("paid invoice not editable", (await call("update_invoice", { invoice_number: "INV-0004", title: "x" })).isError === true);
check("public shows Paid ribbon", (await req("GET", `/i/${pubId}`)).text.includes("Paid · thank you"));

console.log("\nScheduler (cron)");
const c1 = (await call("create_invoice", { client_name: "Cron Co", client_email: "c@cron.example", title: "Cron test", items: [{ description: "x", unit_price: 500 }], due_in_days: 2,
  reminders: [{ days_from_due: -5, tone: "friendly", subject: "past", body: "past {{pay_link}}" }, { days_from_due: -2, tone: "friendly", subject: "today", body: "today {{pay_link}}" }, { days_from_due: 1, tone: "firm", subject: "later", body: "later" }] })).content[0].text;
const cnum = c1.match(/INV-\d{4}/)[0];
const cs = await req("POST", `/api/invoices/${cnum}/send`, { cookie: DEMO, body: {} });
check("past reminder skipped at send (no burst)", cs.json?.skipped === 1, cs.text);
const pending = [];
await worker.scheduled({}, env, { waitUntil: (p) => pending.push(p) });
await Promise.all(pending);
const cg = (await call("get_invoice", { invoice_number: cnum })).content[0].text;
check("cron sent the reminder due today", /"today" · sent/.test(cg) && /"later" · pending/.test(cg) && /"past" · skipped/.test(cg), cg);
const p2 = [];
await worker.scheduled({}, env, { waitUntil: (p) => p2.push(p) });
await Promise.all(p2);
const evs = sqlite.prepare("SELECT COUNT(*) n FROM events e JOIN invoices i ON i.id = e.invoice_id WHERE i.number = ? AND e.type = 'reminder_sent'").get(cnum).n;
check("cron never double-sends", evs === 1, evs);
const upd = (await call("update_invoice", { invoice_number: cnum, due_date: "2027-06-30" })).content[0].text;
check("due date change reschedules pending reminders", upd.includes("1 Jul 2027"), upd);

console.log("\nAuth, signup, safety");
const signup = await req("POST", "/workspaces", { body: "name=Test+Studio&email=t%40studio.in&upi_id=", headers: { "content-type": "application/x-www-form-urlencoded" } });
const ck = signup.headers.get("set-cookie") || "";
check("signup sets secure HttpOnly cookie + redirect", signup.status === 303 && /HttpOnly/i.test(ck) && /Secure/i.test(ck) && /SameSite=Lax/i.test(ck), ck);
const newTok = ck.match(/ck=([^;]+)/)[1];
check("new token is 32 chars", newTok.length === 32);
const empty = await req("GET", "/app", { cookie: newTok });
check("fresh workspace shows empty state + connect card open", empty.text.includes("No invoices yet") || empty.text.includes("EXAMPLE"));
check("workspaces isolated", (await req("GET", "/app/invoices/INV-0001", { cookie: newTok })).status === 404);
const loginUrl = await req("POST", "/login", { body: `key=${encodeURIComponent(BASE + "/mcp/" + DEMO)}`, headers: { "content-type": "application/x-www-form-urlencoded" } });
check("login accepts full connector URL", loginUrl.status === 303);
check("bad login -> 401", (await req("POST", "/login", { body: "key=nope", headers: { "content-type": "application/x-www-form-urlencoded" } })).status === 401);
const xss = (await call("create_invoice", { client_name: "<script>alert(1)</script>", client_email: "x@x.example", title: "<img src=x onerror=alert(2)>", items: [{ description: "</script><script>alert(3)</script>", unit_price: 1 }], due_in_days: 1 })).content[0].text;
const xnum = xss.match(/INV-\d{4}/)[0];
const xed = await req("GET", `/app/invoices/${xnum}`, { cookie: DEMO });
const xdash = await req("GET", "/app", { cookie: DEMO });
check("XSS: editor escapes Claude text", !xed.text.includes("<script>alert") && !xed.text.includes("<img src=x") && scriptsParse(xed.text) === true);
check("XSS: dashboard escapes Claude text", !xdash.text.includes("<script>alert") && scriptsParse(xdash.text) === true);
await req("POST", `/api/invoices/${xnum}/send`, { cookie: DEMO, body: {} });
const xpub = await req("GET", `/i/${(xss.match(/\/i\/([A-Za-z0-9]+)/) || [])[1]}`);
check("XSS: public page escapes", xpub.status === 200 && !xpub.text.includes("<script>alert") && !xpub.text.includes("<img src=x"));
check("friendly 404 page", (await req("GET", "/nope")).text.includes("Page not found"));
check("landing + login pages render", (await req("GET", "/")).text.includes("Works with your Claude") && (await req("GET", "/login")).status === 200);
check("demo link logs in", (await req("GET", "/demo")).headers.get("set-cookie")?.includes(DEMO));
const sett = await req("POST", "/api/settings", { cookie: newTok, body: { name: "Test Studio", sender_name: "Test Studio", email: "t@studio.in", upi_id: "bad upi" } });
check("settings validates UPI id", sett.status === 400);
check("settings page scripts parse", scriptsParse((await req("GET", "/app/settings", { cookie: newTok })).text) === true);


console.log("\nSign in with Google + Gmail sending (fake Google)");
const genv = { ...env, GOOGLE_CLIENT_ID: "cid-123.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "test-secret", TOKEN_SECRET: "test-token-secret" };
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const google = { sent: [], revoked: [] };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  if (u === "https://oauth2.googleapis.com/token") {
    const f = new URLSearchParams(String(init.body));
    if (f.get("client_secret") !== "test-secret") return json({ error: "invalid_client" }, 401);
    if (f.get("grant_type") === "authorization_code") {
      const [kind, sub] = (f.get("code") || "").split("-");
      if (kind !== "good" && kind !== "nosend") return json({ error: "invalid_grant" }, 400);
      const idt = `${b64u({ alg: "RS256" })}.${b64u({ iss: "https://accounts.google.com", aud: genv.GOOGLE_CLIENT_ID, sub, email: `${sub}@gmail.com`, email_verified: true, name: `User ${sub}`, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
      return json({ id_token: idt, access_token: "at-x", refresh_token: `rt-${sub}`, expires_in: 3600,
        scope: kind === "good" ? "openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/gmail.send" : "openid https://www.googleapis.com/auth/userinfo.email" });
    }
    if (f.get("refresh_token") === "rt-revoked") return json({ error: "invalid_grant" }, 400);
    return json({ access_token: `at-for-${f.get("refresh_token")}`, expires_in: 3600 });
  }
  if (u === "https://gmail.googleapis.com/gmail/v1/users/me/messages/send") {
    google.sent.push({ auth: init.headers.Authorization, raw: Buffer.from(JSON.parse(init.body).raw, "base64url").toString("utf8") });
    return json({ id: `gm-${google.sent.length}` });
  }
  if (u === "https://oauth2.googleapis.com/revoke") { google.revoked.push(new URLSearchParams(String(init.body)).get("token")); return json({}); }
  return realFetch(url, init);
};
const cookieVal = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.match(new RegExp(`^${name}=([^;]*)`))?.[1]).find(Boolean);
async function googleRound(code, { mode = "login", ck } = {}) {
  const start = await req("GET", `/auth/google${mode === "connect" ? "?mode=connect" : ""}`, { e: genv, cookie: ck });
  const gst = cookieVal(start, "gst");
  const state = new URL(start.headers.get("location")).searchParams.get("state");
  return req("GET", `/auth/google/callback?state=${state}&code=${code}`, { e: genv, cookie: ck, cookies: `gst=${gst}` });
}
const wsRow = (where, v) => sqlite.prepare(`SELECT * FROM workspaces WHERE ${where} = ?`).get(v);

check("Google button hidden when not configured", !(await req("GET", "/login")).text.includes("/auth/google") && (await req("GET", "/auth/google")).status === 404);
check("Google button shown when configured", (await req("GET", "/login", { e: genv })).text.includes('href="/auth/google"') && (await req("GET", "/", { e: genv })).text.includes("Continue with Google"));
const start = await req("GET", "/auth/google", { e: genv });
const loc = new URL(start.headers.get("location") || "http://x");
check("/auth/google redirects to Google with gmail.send + offline access",
  start.status === 302 && loc.host === "accounts.google.com" && loc.searchParams.get("client_id") === genv.GOOGLE_CLIENT_ID &&
  loc.searchParams.get("scope").includes("https://www.googleapis.com/auth/gmail.send") && loc.searchParams.get("access_type") === "offline" &&
  loc.searchParams.get("redirect_uri") === `${BASE}/auth/google/callback`, loc.href);
check("state cookie is HttpOnly, Secure, scoped to /auth", /gst=[^;]+;.*Path=\/auth.*HttpOnly.*Secure/i.test(start.headers.get("set-cookie") || ""), start.headers.get("set-cookie"));
const badState = await req("GET", `/auth/google/callback?state=wrong&code=good-alice`, { e: genv, cookies: `gst=${cookieVal(start, "gst")}` });
check("callback rejects a mismatched state (CSRF)", badState.status === 400 && badState.text.includes("expired") && !cookieVal(badState, "ck"));
check("callback without state cookie is rejected", (await req("GET", `/auth/google/callback?state=x&code=good-alice`, { e: genv })).status === 400);
check("cancelled Google screen shows a friendly error", (await req("GET", `/auth/google/callback?error=access_denied&state=x`, { e: genv, cookies: "gst=x.login" })).text.includes("cancelled"));

const first = await googleRound("good-alice");
const aliceTok = cookieVal(first, "ck");
const alice = wsRow("google_sub", "alice");
check("first Google sign-in creates a workspace and logs in", first.status === 303 && first.headers.get("location") === "/app?welcome=1" && alice && aliceTok === alice.token, first.text);
check("workspace takes name + verified email from Google", alice?.name === "User alice" && alice?.email === "alice@gmail.com" && alice?.gmail_address === "alice@gmail.com");
check("refresh token is stored encrypted, never in plain text", alice?.gmail_refresh_token?.startsWith("v1:") && !alice.gmail_refresh_token.includes("rt-alice"));
const again = await googleRound("good-alice");
check("signing in again opens the same workspace", again.headers.get("location") === "/app" && cookieVal(again, "ck") === aliceTok && sqlite.prepare("SELECT COUNT(*) n FROM workspaces WHERE google_sub='alice'").get().n === 1);
const aliceSettings = await req("GET", "/app/settings", { e: genv, cookie: aliceTok });
check("settings shows the connected Gmail", aliceSettings.text.includes("Sending from") && aliceSettings.text.includes("alice@gmail.com") && scriptsParse(aliceSettings.text) === true);

const mk = await req("POST", `/mcp/${aliceTok}`, { e: genv, body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "create_invoice", arguments: {
  client_name: "Zoë Café ₹", client_email: "client.person@gmail.com", title: "Logo", items: [{ description: "Logo", unit_price: 5000 }], due_in_days: 10 } } } });
const anum = mk.json.result.content[0].text.match(/INV-\d{4}/)[0];
const sendRes = await req("POST", `/api/invoices/${anum}/send`, { e: genv, cookie: aliceTok, body: {} });
const mail = google.sent.at(-1);
check("send goes through the Gmail API, not simulated", sendRes.json?.ok && sendRes.json.simulated === false && google.sent.length === 1 && mail.auth === "Bearer at-for-rt-alice", sendRes.text);
check("Gmail message: from the user's Gmail, to the client", /^From: "User alice" <alice@gmail\.com>\r$/m.test(mail.raw) && /^To: client\.person@gmail\.com\r$/m.test(mail.raw));
const subj = mail.raw.match(/^Subject: =\?UTF-8\?B\?([^?]+)\?=/m);
check("non-ASCII subject is RFC 2047 encoded", !!subj && Buffer.from(subj[1], "base64").toString("utf8").includes(anum), mail.raw.slice(0, 400));
const parts = [...mail.raw.matchAll(/Content-Type: (text\/(?:plain|html)); charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+)/g)];
const plain = parts.find((p) => p[1] === "text/plain");
check("multipart/alternative with plain + html parts, body has the pay link", parts.length === 2 && Buffer.from(plain[2].replace(/\r\n/g, ""), "base64").toString("utf8").includes(`${BASE}/i/`));
check("no header injection possible (CRLF only between headers)", !/\r\n\r\n[\s\S]*^Bcc:/m.test(mail.raw) && !mail.raw.includes("\n\n"));
const aliceEd = await req("GET", `/app/invoices/${anum}`, { e: genv, cookie: aliceTok });
check("timeline marks the email as really delivered", aliceEd.text.includes(`"simulated":false`) && aliceEd.text.includes(`"simulatedEmail":false`));
await req("POST", `/api/invoices/${anum}/remind`, { e: genv, cookie: aliceTok, body: {} });
check("access token is cached between sends", google.sent.length === 2 && google.sent[1].auth === "Bearer at-for-rt-alice");

const ns = await googleRound("nosend-bob");
check("sign-in without the Gmail box ticked: logged in, told to connect", ns.headers.get("location") === "/app/settings?gmail=nosend" && !!cookieVal(ns, "ck") && wsRow("google_sub", "bob")?.gmail_refresh_token == null);

const rv = await googleRound("good-revoked");
const rvTok = cookieVal(rv, "ck");
const rmk = await req("POST", `/mcp/${rvTok}`, { e: genv, body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "create_invoice", arguments: {
  client_name: "R", client_email: "r@gmail.com", title: "T", items: [{ description: "x", unit_price: 100 }], due_in_days: 5 } } } });
const rnum = rmk.json.result.content[0].text.match(/INV-\d{4}/)[0];
const rsend = await req("POST", `/api/invoices/${rnum}/send`, { e: genv, cookie: rvTok, body: {} });
check("revoked Gmail access: clear error, invoice stays a draft, token wiped", rsend.status === 400 && rsend.json.error.includes("Reconnect Gmail") &&
  sqlite.prepare("SELECT status FROM invoices WHERE number = ? AND workspace_id = ?").get(rnum, wsRow("token", rvTok).id).status === "draft" && wsRow("token", rvTok).gmail_refresh_token === null, rsend.text);

check("demo workspace can't connect Gmail", (await req("GET", "/auth/google?mode=connect", { e: genv, cookie: DEMO })).headers.get("location") === "/app/settings?gmail=demo");
const keyWs = await req("POST", "/workspaces", { e: genv, body: "name=Key+Studio&email=key%40studio.in&upi_id=", headers: { "content-type": "application/x-www-form-urlencoded" } });
const keyTok = cookieVal(keyWs, "ck");
check("connect mode requires being logged in", (await req("GET", "/auth/google?mode=connect", { e: genv })).headers.get("location") === "/login");
const conn = await googleRound("good-carol", { mode: "connect", ck: keyTok });
check("key-created workspace can connect Gmail", conn.headers.get("location") === "/app/settings?gmail=connected" && wsRow("token", keyTok).gmail_address === "carol@gmail.com" && wsRow("token", keyTok).google_sub === "carol");
check("after connecting, Google sign-in opens that same workspace", cookieVal(await googleRound("good-carol"), "ck") === keyTok);
const taken = await googleRound("good-alice", { mode: "connect", ck: newTok });
check("a Google account can't be linked to two workspaces", taken.headers.get("location") === "/app/settings?gmail=taken" && wsRow("token", newTok).google_sub == null);
const off = await req("POST", "/api/gmail/disconnect", { e: genv, cookie: aliceTok, body: {} });
check("disconnect revokes at Google and deletes the token", off.json?.ok && google.revoked.includes("rt-alice") && wsRow("token", aliceTok).gmail_refresh_token === null && wsRow("token", aliceTok).google_sub === "alice");
const afterOff = await req("GET", "/app/settings", { e: genv, cookie: aliceTok });
check("after disconnect, email falls back to test mode", afterOff.text.includes("Connect Gmail") && afterOff.text.includes("Test mode"));
check("disconnect needs JSON (CSRF guard)", (await req("POST", "/api/gmail/disconnect", { e: genv, cookie: aliceTok, body: "x=1", headers: { "content-type": "application/x-www-form-urlencoded" } })).status === 415);
globalThis.fetch = realFetch;

const priv = await req("GET", "/privacy");
check("privacy policy page has Google's Limited Use statement", priv.status === 200 && priv.text.includes("Limited Use requirements") && priv.text.includes("gmail.send"));
const robots = (await req("GET", "/robots.txt")).text;
check("robots.txt opens only home/privacy/terms", robots.includes("Allow: /privacy") && robots.includes("Disallow: /") && !robots.includes("Allow: /i"));
check("landing + privacy indexable, app pages still noindex", !(await req("GET", "/")).text.includes("noindex") && !priv.text.includes("noindex") && (await req("GET", "/login")).text.includes("noindex"));
check("site verification meta tag rendered when set", (await req("GET", "/", { e: { ...env, GOOGLE_SITE_VERIFICATION: "abc123" } })).text.includes('<meta name="google-site-verification" content="abc123">'));
check("terms page renders, both linked from landing", (await req("GET", "/terms")).status === 200 && (await req("GET", "/")).text.includes('href="/privacy"'));

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
