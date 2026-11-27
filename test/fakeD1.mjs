// A minimal Cloudflare D1 stand-in on Node's built-in SQLite, for local testing only.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

export function createD1(file = ":memory:") {
  const sqlite = new DatabaseSync(file);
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
  return { DB, sqlite };
}

/** Bundle the real Worker (src/index.ts) with esbuild and import it. */
export async function loadWorker(root) {
  const out = path.join(root, "test/.build/worker.mjs");
  execFileSync(path.join(root, "node_modules/.bin/esbuild"), [
    "src/index.ts", "--bundle", "--format=esm", "--platform=browser", "--log-level=warning", "--external:cloudflare:sockets", `--outfile=${out}`,
  ], { cwd: root, stdio: "inherit" });
  return (await import(out + "?t=" + Date.now())).default;
}

export function applySql(sqlite, root, rel) {
  sqlite.exec(readFileSync(path.join(root, rel), "utf8"));
}

/** Apply every migrations/*.sql once, in order (tracked in a local-only table). */
export function applyMigrations(sqlite, root) {
  sqlite.exec("CREATE TABLE IF NOT EXISTS _local_migrations (name TEXT PRIMARY KEY)");
  for (const f of readdirSync(path.join(root, "migrations")).filter((f) => f.endsWith(".sql")).sort()) {
    if (sqlite.prepare("SELECT 1 FROM _local_migrations WHERE name = ?").get(f)) continue;
    applySql(sqlite, root, `migrations/${f}`);
    sqlite.prepare("INSERT INTO _local_migrations (name) VALUES (?)").run(f);
  }
}

/** Read KEY=VALUE lines from .dev.vars (the same file wrangler uses for local secrets). */
export function readDevVars(root) {
  const file = path.join(root, ".dev.vars");
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

/** Stand-in for cloudflare:sockets in Node (local dev): real TCP/TLS sockets as web streams. */
export async function installNodeSockets() {
  const tls = await import("node:tls");
  const net = await import("node:net");
  const { Duplex } = await import("node:stream");
  globalThis.__CHASER_CONNECT__ = ({ hostname, port }, { secureTransport }) => {
    const sock = secureTransport === "on" ? tls.connect({ host: hostname, port, servername: hostname }) : net.connect({ host: hostname, port });
    sock.on("error", (e) => console.error("  smtp socket:", e.message));
    const { readable, writable } = Duplex.toWeb(sock);
    return { readable, writable, close: () => sock.destroy() };
  };
}

export { existsSync };
