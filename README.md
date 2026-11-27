# Chaser

**Claude writes the invoice. Chaser chases the payment.** A payment-chasing service for freelancers and small businesses in India that works from the Claude you already pay for.

**Live app:** https://chaser.prashanth-tiwari.workers.dev

> **No AI inside.** Chaser has no OpenAI, Anthropic or other AI SDKs or keys. Claude (on the customer's own plan) does all the thinking and writing over MCP. Chaser stores, hosts, schedules and sends.

## For reviewers: try it in 2 minutes

**1. Log in to the demo workspace**
Open `/login` and paste:

```
demo-chaser-reviewer-2026-key-0001
```

You can also open `/demo` to log straight in. The demo has 3 invoices already: one paid, one overdue with reminders sent, and one where the client pressed "I've paid". Email in the demo workspace is always **simulated**: every email is fully rendered into the invoice timeline but never delivered, so you can try Send safely.

**2. Connect Claude**
In Claude, open **Settings → Connectors → Add custom connector**. Menu names change sometimes, so check Claude's help page on custom connectors if you can't find it. Name it **Chaser** and paste:

```
https://chaser.prashanth-tiwari.workers.dev/mcp/demo-chaser-reviewer-2026-key-0001
```

No OAuth is needed. Then enable Chaser in a chat from the tools menu.

**3. Ask Claude**

> Create an invoice for Acme Corp, ₹85,000 for April design work, due in 15 days, with three reminders that get firmer.

**4. Review, edit, send**
Open the dashboard. The draft appears within 8 seconds without a refresh and is marked **NEW**. Open it, change a line item or a reminder, then press **Send invoice**. After that you can:
- open the client pay page in a private window (with UPI QR) and watch the view count go up,
- press **Send next reminder now** (the real scheduler runs every hour),
- press **I've paid** on the pay page, then **Confirm** in the dashboard.

Then ask Claude *"Has Acme paid?"* and it reads the live status back.

## What Claude can and can't do

| Tool | What it does |
|---|---|
| `create_invoice` | Creates a **draft** with line items and a reminder sequence that Claude writes |
| `update_invoice` | Edits a draft or sent invoice; reschedules reminders when the due date changes |
| `list_invoices` | Lists invoices with filters: draft, sent, viewed, overdue, paid, cancelled |
| `get_invoice` | Full detail: views, reminders sent and pending, recent activity |
| `mark_paid` | Marks an invoice paid and stops reminders (safe to repeat) |

**Human in the loop:** Claude can never email a client. Only a person pressing **Send** in the dashboard can.

## How it works

```
You ──"Invoice Acme ₹85k…"──▶ Claude ──MCP (JSON-RPC over HTTPS)──▶ Chaser on Cloudflare Workers
                                                                       ├─ D1 (SQLite): invoices, reminders, events
                                                                       ├─ Dashboard: review, edit, Send
                                                                       ├─ /i/:id pay page with UPI QR + view tracking
                                                                       └─ Hourly cron → Resend email (or simulated)
```

- **Stack:** Cloudflare Workers + D1 + Cron Triggers, Hono, zod, qrcode-generator. Pages are rendered on the server with a little plain JavaScript. There is no frontend framework and no build step apart from wrangler.
- **MCP:** a stateless, hand-written JSON-RPC handler (Streamable HTTP, JSON responses) at `POST /mcp/:token`. It does not use an MCP SDK.
- **Money** is stored as whole paise. **Dates** are in IST. Every SQL query is parameterised. Everything Claude writes is HTML-escaped before display.
- **Reminders** are claimed atomically before sending, so the same email can't go out twice. Reminders whose dates passed before the invoice was sent are skipped instead of all being sent at once.

## Run and deploy

```bash
npm install
npm test                                   # 74 end-to-end checks in Node (no workerd needed)
npx wrangler login
npx wrangler d1 create chaser-db           # paste the id into wrangler.toml
npm run db:migrate                         # applies migrations/0001_init.sql with --remote
npm run db:seed                            # (re)creates the reviewer demo workspace
npx wrangler deploy                        # then set APP_URL in wrangler.toml and deploy again
npx wrangler secret put RESEND_API_KEY     # optional: real email delivery (otherwise simulated)
```

`npm test` bundles the real Worker and runs it against an in-memory SQLite copy of D1. It covers the MCP protocol, every tool, the dashboard API, the pay page, view tracking, sending, the cron, auth, CSRF and XSS escaping. It also syntax-checks every inline browser script.
