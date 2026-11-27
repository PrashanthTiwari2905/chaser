// Run Chaser locally at http://localhost:8787 without workerd (works on macOS 12).
// Same app code as production; D1 is a local SQLite file at .local/chaser.db.
// Email is simulated unless you put Google OAuth keys in .dev.vars and connect a Gmail (then it really sends).
// Usage: npm run local            (keeps data between runs)
//        npm run local -- --reset (wipe and reseed the demo data)
import http from "node:http";
import { mkdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createD1, loadWorker, applySql, applyMigrations, readDevVars, existsSync, installNodeSockets } from "./fakeD1.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 8787);
const dbFile = path.join(root, ".local/chaser.db");
mkdirSync(path.dirname(dbFile), { recursive: true });
if (process.argv.includes("--reset")) rmSync(dbFile, { force: true });
const fresh = !existsSync(dbFile);

const { DB, sqlite } = createD1(dbFile);
applyMigrations(sqlite, root);
if (fresh) applySql(sqlite, root, "seed/demo.sql");
await installNodeSockets(); // lets Gmail SMTP work locally
const worker = await loadWorker(root);
const BASE = `http://localhost:${PORT}`;
const devVars = readDevVars(root); // optional GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / TOKEN_SECRET for real Gmail locally
const env = { DB, APP_URL: BASE, EMAIL_FROM: "Chaser <onboarding@resend.dev>", ...devVars, RESEND_API_KEY: undefined, DEV_LOG_CODES: "1" }; // login codes also print here

async function runCron() {
  const pending = [];
  await worker.scheduled({}, env, { waitUntil: (p) => pending.push(p) });
  await Promise.all(pending);
}

http
  .createServer(async (req, res) => {
    try {
      // Local-only helper: trigger the hourly reminder job on demand.
      if (req.url === "/__cron" && req.method === "POST") {
        await runCron();
        res.writeHead(200, { "content-type": "text/plain" }).end("cron ran\n");
        return;
      }
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = chunks.length && !["GET", "HEAD"].includes(req.method) ? Buffer.concat(chunks) : undefined;
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
      const pending = [];
      const r = await worker.fetch(new Request(BASE + req.url, { method: req.method, headers, body, redirect: "manual" }), env, {
        waitUntil: (p) => pending.push(p),
        passThroughOnException() {},
      });
      const out = Buffer.from(await r.arrayBuffer());
      const h = {};
      r.headers.forEach((v, k) => { if (k !== "set-cookie") h[k] = v; });
      const cookies = r.headers.getSetCookie?.() ?? [];
      // Browsers drop "Secure" cookies on plain http in some cases; strip it for localhost only.
      if (cookies.length) h["set-cookie"] = cookies.map((c) => c.replace(/;\s*Secure/i, ""));
      res.writeHead(r.status, h).end(out);
      await Promise.all(pending);
      if (r.status >= 500) console.log(`  ${req.method} ${req.url} -> ${r.status}`);
    } catch (e) {
      console.error(e);
      res.writeHead(500).end("local server error");
    }
  })
  .listen(PORT, () => {
    console.log(`\nChaser running locally: ${BASE}${fresh ? "  (fresh demo data)" : ""}`);
    console.log(`  Demo login:   ${BASE}/demo   (or paste demo-chaser-reviewer-2026-key-0001 at /login)`);
    console.log(`  Fake Claude:  npm run fake-claude          (in a second terminal)`);
    console.log(`  Run cron:     curl -X POST ${BASE}/__cron`);
    console.log(`  Email login:  codes are printed in this terminal as "[dev] Login code for ..."`);
    if (env.SMTP_USER && env.SMTP_PASS) console.log(`  Email: LIVE via Gmail SMTP as ${env.SMTP_USER}. Real emails are sent.`);
    console.log(env.GOOGLE_CLIENT_ID
      ? `  Google sign-in: ON (from .dev.vars). Connected Gmail accounts send REAL email.\n`
      : `  Email is simulated: every email appears in the invoice history. Add Google keys to .dev.vars for real Gmail.\n`);
  });
