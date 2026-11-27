# Chaser

**Claude writes the invoice. Chaser chases the payment.** A payment-chasing service for freelancers and small businesses in India that works from the Claude you already pay for.

**Live app:** https://chaser.prashanth-tiwari.workers.dev

> **No AI inside.** Chaser has no OpenAI, Anthropic or other AI SDKs or keys. Claude (on the customer's own plan) does all the thinking and writing over MCP. Chaser stores, hosts, schedules and sends.

## For reviewers: try it in 2 minutes

**1. Log in to the demo workspace**
Open `/demo`, or open `/login`, click **Log in with a workspace key** and paste:

```
demo-chaser-reviewer-2026-key-0001
```

The demo has 3 invoices already: one paid, one overdue with reminders sent, and one where the client pressed "I've paid". Email in the demo workspace is always **simulated**: every email is fully rendered into the invoice timeline but never delivered, so you can try Send safely.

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

**5. Optional: sign up with Google and send a real email from your own Gmail**
The demo never delivers email. To see real delivery, follow these steps. There's nothing to set up on your side.
1. Open `/` and click **Continue with Google**. This is a normal Google sign-in that only asks for your name and email. You get your own empty workspace.
2. Go to **Settings → Email → Connect Gmail**. Google will say *"Google hasn't verified this app"*, because this is an assignment, not a reviewed product. Click **Advanced → Go to Chaser**, and keep **Send email on your behalf** ticked. Chaser can only send; it can never read your mail. **Disconnect Gmail** in Settings revokes the access.
3. Your workspace has its own connector URL in **Settings**. Add it to Claude as in step 2 above, then ask for an invoice with a second email address of yours as the client, and press **Send**. The email arrives from your Gmail, and it also appears in your **Sent** folder.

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

## Sign in with Google and real Gmail sending (optional)

With a Google OAuth client configured, new users sign up with **Continue with Google**, so every account has a verified email. Sign-in asks only for `openid email profile`, which isn't a sensitive scope, so there's no "unverified app" screen and no Google review is needed. Sending is a separate, optional step: **Settings → Connect Gmail** asks for `gmail.send` (incremental authorization), and invoices then go **from the user's own Gmail** to any client address. Existing workspaces can still log in with their key, and `/demo` stays open for reviewers. Without Google configured, sign-up uses workspace keys and email stays in test mode.

- **Scopes:** sign-in uses `openid email profile` only. **Connect Gmail** adds `gmail.send`. Chaser can send, never read.
- **Storage:** refresh tokens are encrypted with AES-GCM before they're stored in D1.
- **Disconnect:** revokes the token at Google and deletes it.
- **Demo workspace:** never sends real email.

**Google Cloud setup (free, about 10 minutes):**
1. At [console.cloud.google.com](https://console.cloud.google.com), create a project.
2. Go to **APIs & Services → Library** and enable the **Gmail API**.
3. Open **Google Auth Platform → Get started**. Enter the app name *Chaser* and your support email, choose Audience **External**, and finish.
4. Under **Data access → Add or remove scopes**, add `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` and `.../auth/gmail.send`.
5. Under **Audience → Test users**, add every Google account that will sign in (yours, and the reviewer's).
6. Under **Clients → Create client**, choose **Web application** and add these authorized redirect URIs:
   - `http://localhost:8787/auth/google/callback`
   - `https://chaser.prashanth-tiwari.workers.dev/auth/google/callback`
7. Copy the Client ID and Client secret.

**Run locally:** create `.dev.vars` (git ignores it) with these lines:
```
GOOGLE_CLIENT_ID=...apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=...
TOKEN_SECRET=any-long-random-string
```
Then run `npm run local` and open http://localhost:8787/login.

**Deploy:**
```
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put TOKEN_SECRET
npm run db:migrate:google
npm run deploy
```

> While the app's publishing status is **Testing**, Google expires refresh tokens after 7 days. When that happens, the next send fails with "Reconnect Gmail in Settings", and the invoice stays a draft. To avoid this, set the status to **In production** without applying for verification. Users then see a "Google hasn't verified this app" screen (click Advanced, then continue), the limit stays at 100 users, and tokens stop expiring.

## Email login codes

The login page also offers **Email me a login code**: a 6-digit code, valid for 10 minutes and usable once. Each code allows 5 wrong tries, an email can request at most 5 codes an hour, and only a salted hash of each code is stored. It doubles as sign-up: a new email gets a new workspace once the code proves the person owns that address. It only opens a workspace whose email was verified (by Google or an earlier code), so an old key-created workspace can never be taken over by someone who shares its email.

Codes are sent from the Gmail set in `SYSTEM_SENDER_EMAIL`, which must be connected in some workspace via **Settings → Connect Gmail**. Locally, `npm run local` also prints every code in the terminal.

Deploy with `npm run db:migrate:codes`, then set `SYSTEM_SENDER_EMAIL` in `wrangler.toml` and run `npm run deploy`.

## Sending with a Gmail App Password (recommended: no warnings, no domain)

Chaser can send every email, invoices, reminders and login codes alike, through one Gmail account using Gmail's SMTP server and an **App Password**. Nobody sees a Google permission screen, and there's nothing to verify or buy. Invoice emails arrive as **"Business Name via Chaser"**, and **Reply-To** is the business owner's email, so client replies go straight to them. Gmail allows about 500 emails a day.

1. On the sending Google account, turn on **2-Step Verification**. Then, at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords), create a password named `Chaser`.
2. Locally: add `SMTP_USER=you@gmail.com` and `SMTP_PASS=the16letters` to `.dev.vars`.
3. Production: set `SMTP_USER` in `wrangler.toml` under `[vars]`, run `npx wrangler secret put SMTP_PASS`, then `npm run deploy`.

With SMTP set up, **Connect Gmail** is hidden. Any workspace that already connected its Gmail keeps sending from that Gmail. Under the hood, the Worker opens a TLS socket to `smtp.gmail.com:465` with `cloudflare:sockets` and speaks plain SMTP (EHLO, AUTH PLAIN, MAIL, RCPT, DATA). The tests run that client against a fake SMTP server.
