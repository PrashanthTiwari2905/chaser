# Chaser

**Claude writes the invoice. Chaser gets you paid.**

Chaser is invoicing and payment collection for freelancers and small businesses in India, run from the owner's own Claude. The owner asks Claude for an invoice in plain words. Chaser saves it as a draft the owner can edit, then hosts a UPI pay page, sends reminders on schedule, tracks whether the client opened it, and stops chasing the moment the invoice is paid.

> **No AI inside.** Chaser contains no OpenAI, Anthropic or other AI SDK, model or API key. The customer's own Claude does all the thinking and writing over MCP; Chaser stores, hosts, schedules and sends. Runtime dependencies: `hono`, `zod`, `qrcode-generator`.

---

## For reviewers

| | |
|---|---|
| **Live app** | https://chaser.prashanth-tiwari.workers.dev |
| **Test login** | One click: **https://chaser.prashanth-tiwari.workers.dev/demo**<br>Or go to `/login` → *Log in with a workspace key* → `demo-chaser-reviewer-2026-key-0001` |
| **MCP link** | `https://chaser.prashanth-tiwari.workers.dev/mcp/demo-chaser-reviewer-2026-key-0001` |

**Connect it to Claude (1 minute)**
1. In Claude, open **Settings → Connectors → Add custom connector**.
2. Name it **Chaser**, paste the MCP link above, and choose **No sign-in** (the key in the link is the credential).
3. In a new chat, switch Chaser on from the tools menu and ask:
   > Create an invoice for Acme Corp, ₹85,000 for April design work, due in 15 days, with three reminders that get firmer.
4. Open the dashboard. The draft appears within 8 seconds, marked **NEW**. Open it and edit anything.

The demo workspace is shared and **never delivers real email**: every email is written out in full in the invoice history instead, so every button is safe to press.

### Assignment checklist

| Requirement | Where to see it |
|---|---|
| Not a website builder or online shop | Invoicing and payment collection for Indian freelancers and small businesses |
| **Works from Claude:** a request in Claude creates something real | `create_invoice` saves a real invoice with line items and a reminder schedule, visible on the dashboard within seconds |
| **A person can change it** | The invoice page edits client, items, dates, notes, UPI id and every reminder email; Claude sees the edits |
| **Live on the internet** | Cloudflare Workers + D1, with an hourly scheduler that keeps working after the chat ends |
| **No AI inside** | No AI SDKs or keys in code, config or secrets (see `package.json` and [Configuration](#configuration)) |

---

## Contents

1. [The problem](#the-problem)
2. [What Chaser does](#what-chaser-does)
3. [Claude's tools](#claudes-tools)
4. [Getting paid](#getting-paid)
5. [MSME protection](#msme-protection)
6. [Architecture](#architecture)
7. [Flows](#flows)
8. [Data model](#data-model)
9. [Email delivery](#email-delivery)
10. [Accounts and sign-in](#accounts-and-sign-in)
11. [Security and correctness](#security-and-correctness)
12. [Business model](#business-model)
13. [Development](#development)
14. [Deployment](#deployment)
15. [Configuration](#configuration)
16. [Limitations and roadmap](#limitations-and-roadmap)

---

## The problem

Indian freelancers and small businesses lose time and cash flow chasing payments. Writing an invoice is easy; the hard part is the follow-up: remembering who owes what, writing reminders that are polite but firm, and knowing whether the client even opened the invoice.

Claude can write a good invoice and a good reminder, but on its own it can't **send email next Tuesday**, **host a pay page** for the client, **notice when the client opens it**, or **keep a record** after the chat ends. Chaser is the part that stays live: Claude writes, Chaser runs.

---

## What Chaser does

1. **Draft from Claude.** The owner describes the work in Claude. Claude writes the line items and a reminder sequence in the owner's voice, and Chaser saves it as a draft.
2. **Review and edit.** The draft appears on the dashboard. The owner can change anything, preview each reminder, and press **Send**, or cancel or delete the invoice.
3. **A pay page for the client.** Each invoice gets a public page with the invoice, a UPI QR code (on a computer) or a one-tap "Pay with UPI app" button (on a phone), and a PDF download.
4. **Reminders on schedule.** An hourly job sends each reminder on its date, escalating from friendly to firm, and stops the moment the invoice is paid or cancelled.
5. **Status at a glance.** Views, overdue days, reminders sent and payment claims appear on the dashboard, and Claude can read them back ("Who still owes me money?").

---

## Claude's tools

Chaser exposes nine MCP tools. Six are always available; the three that email a client are **off by default**.

| Tool | What it does |
|---|---|
| `create_invoice` | Creates a **draft** with line items and a reminder sequence written by Claude. Optional `upi_id` when the owner names the account for this invoice |
| `update_invoice` | Edits a draft or sent invoice. Changing the due date reschedules pending reminders |
| `list_invoices` | Lists invoices, filtered by draft, sent, viewed, overdue, paid or cancelled |
| `get_invoice` | Full detail: views, reminders sent and pending, payment claims, activity |
| `mark_paid` | Marks an invoice paid and stops its reminders. Safe to repeat |
| `update_settings` | Saves the business name, the name clients see, and the default UPI id |
| `send_invoice` | *Opt-in.* Emails a draft to its client |
| `send_reminder` | *Opt-in.* Sends the next reminder now |
| `payment_not_received` | *Opt-in.* Rejects a false "I've paid" claim and asks the client politely for their UPI reference |

**A person stays in control.** By default, only the owner pressing **Send** can email a client; if asked to send, Claude replies with the review link. The owner can switch on **"Let Claude send for me"** in Settings. Even then, Claude is instructed to confirm the invoice, amount and client email first, the three tools are marked destructive so Claude's app asks for approval, Chaser refuses if the confirmed email doesn't match the invoice, and every send is recorded as "by Claude".

Claude cannot change the login email or the MSME declaration; those need the owner.

---

## Getting paid

| | |
|---|---|
| **On a computer** | The pay page shows a UPI QR code to scan with any UPI app; the amount is pre-filled |
| **On a phone** | A single **"Pay ₹X with UPI app"** button opens GPay, PhonePe, Paytm or any UPI app. Arriving from the email's *View & pay* button (`?pay=1`), the UPI app opens straight away. A "Show the QR code" link covers paying from another phone |
| **Per-invoice UPI id** | Each invoice uses the default UPI id from Settings unless the owner names another account for it |
| **"I've paid"** | The client can tell the owner they've paid, optionally with the UPI reference (UTR). The owner sees it on the invoice and confirms, which stops the reminders |
| **"Not received"** | If the money hasn't arrived, the owner presses **Not received**: the claim is cleared, reminders continue, the client is emailed to check and send the UTR, and the pay page shows a note |

Device detection uses the User-Agent and is refined in the browser by screen size and touch input.

---

## MSME protection

Clients ignore reminders because ignoring them costs nothing. For registered micro and small enterprises, Indian law says otherwise, and almost nobody uses it:

| Law | What it says |
|---|---|
| **MSMED Act 2006, s.15** | A buyer must pay a registered micro or small enterprise by the agreed date, and never later than **45 days** |
| **MSMED Act, s.16** | A late payment carries **compound interest, monthly, at 3× the RBI bank rate** (17.25% a year at 5.75%) |
| **Income Tax Act, s.43B(h)** (from FY 2023-24) | A buyer who pays late can deduct the expense **only in the year they pay** |

Existing tools apply these rules on the **buyer's** side, to warn payables teams. Chaser applies them for the **seller**: the reminder becomes a deadline the client's own accountant cares about.

**What it shows.** For each invoice from a declared MSME, Chaser works out the legal pay-by date (the due date, or invoice date + 45 days if earlier) and, once that passes, the interest so far.

| Where | Before the legal date | After it |
|---|---|---|
| Client pay page | "Pay by 12 Dec 2026 to keep your tax deduction on this invoice" | "The legal payment date was 12 Dec 2026", days late, interest so far |
| Invoice email and reminders | One calm paragraph added by Chaser (Claude's text is unchanged) | The same, with the interest |
| Dashboard and invoice page | Legal date, days left | Interest so far |
| Claude | "Which clients lose their tax deduction this week?" | Days late and interest |

```mermaid
flowchart LR
    S["Owner declares Udyam number<br/>(micro or small; services or manufacturing)"] --> D["Legal pay-by date<br/>= earlier of due date and invoice date + 45 days"]
    D --> B{"Paid by then?"}
    B -- yes --> OK["Client keeps their tax deduction"]
    B -- no --> I["Interest: 3x bank rate, monthly<br/>Deduction moves to the year it's paid"]
    D -.-> P["Pay page, emails, dashboard, Claude"]
    I -.-> P
```

**One-time setup with a declaration.** Before first use, every account answers one question at `/app/setup`: *is your business a registered MSME?* "Yes" requires the Udyam number, size and activity; "No" is also declared. The owner ticks a declaration built from those exact details, and Chaser stores the answer, the time and the words. It is never asked again; changing the details in Settings requires a fresh declaration. Until setup is done, the dashboard, API and Claude's tools are locked.

**Verification.** Chaser checks the number's format. There is no free official API and the government lookup has a captcha, so the pay page states the number was *declared by* the seller and links to [udyamregistration.gov.in](https://udyamregistration.gov.in/) for the client to check. In production, a paid KYC API would verify it automatically.

**Scope.** Only micro and small enterprises in manufacturing or services are covered; traders and medium enterprises are not, so nothing is shown for them. All of it is labelled general information, not legal advice. The logic is pure functions in [`src/services/msme.ts`](src/services/msme.ts).

---

## Architecture

```mermaid
flowchart TB
    U["Business owner<br/>browser"]
    CL["Claude<br/>owner's own plan"]
    C["Client<br/>opens the emailed link"]

    subgraph CF["Cloudflare Worker: Chaser"]
        AUTH["Sign-in and setup<br/>/login · /auth/google · /app/setup"]
        WEB["Dashboard and editor<br/>/app · /api"]
        MCP["MCP server<br/>POST /mcp/:token"]
        PAY["Pay page<br/>/i/:publicId · UPI"]
        CRON["Scheduler<br/>every hour"]
        SVC["Services<br/>invoices · reminders · email · MSME"]
        DB[("D1 · SQLite")]
    end

    GO["Google sign-in<br/>OpenID Connect"]
    SMTP["Gmail SMTP<br/>to the client's inbox"]

    U --> AUTH
    U --> WEB
    CL -- "tools/call" --> MCP
    C --> PAY
    AUTH --> SVC
    WEB --> SVC
    MCP --> SVC
    PAY --> SVC
    CRON --> SVC
    SVC <--> DB
    AUTH <--> GO
    SVC -- "invoices, reminders, codes" --> SMTP
```

| Layer | Choice | Why |
|---|---|---|
| Runtime | Cloudflare Workers | Always on, global, free tier, no servers to manage |
| Database | Cloudflare D1 (SQLite) | Relational data with atomic batches, next to the Worker |
| Scheduler | Cron Trigger, hourly | Reminders go out long after the chat has ended |
| Routing | Hono | Small, fast, typed bindings |
| Validation | zod 4 | One set of schemas validates dashboard input and generates the MCP `inputSchema` |
| UI | Server-rendered HTML, plain JS | No framework or client build; fast and easy to audit |
| QR | qrcode-generator | SVG rendered on the server; crisp on screen and in print |
| Email | Gmail SMTP over `cloudflare:sockets` | Real delivery with no domain to buy |

**MCP server.** A hand-written, stateless JSON-RPC 2.0 handler over Streamable HTTP with JSON responses (no SDK). `initialize` echoes the client's protocol version, notifications return `202`, `GET` returns `405`, an unknown key returns `401`, and `/.well-known/*` returns `404` so Claude connects with **No sign-in**. Tool errors come back as `isError` results Claude can act on.

---

## Flows

### Claude drafts an invoice

```mermaid
sequenceDiagram
    actor Owner
    participant Claude
    participant Chaser as Chaser (Worker)
    participant DB as D1
    participant Dash as Dashboard

    Owner->>Claude: "Invoice Acme ₹85,000, due in 15 days, firmer after a week"
    Claude->>Chaser: tools/call create_invoice {client, items, due_in_days, reminders[]}
    Chaser->>Chaser: validate (zod), rupees to paise, dates in IST
    Chaser->>DB: insert draft, items, reminders, event "created by Claude"
    Chaser-->>Claude: INV-0004 draft + review link
    Claude-->>Owner: "Draft ready. Review it and press Send."
    loop every 8 seconds
        Dash->>Chaser: GET /api/invoices
    end
    Chaser-->>Dash: new row, marked NEW
```

### Sending, reminding, getting paid

```mermaid
sequenceDiagram
    actor Owner
    participant Chaser as Chaser (Worker)
    participant DB as D1
    participant Mail as Gmail SMTP
    actor Client
    participant Cron as Hourly job

    Owner->>Chaser: Send invoice
    Chaser->>DB: status draft to sent (atomic claim)
    Chaser->>Mail: invoice email ("Owner via Chaser", Reply-To owner)
    Mail->>Client: email with View & pay link
    Client->>Chaser: open pay page (view counted)
    loop every hour
        Cron->>DB: claim reminders due today (atomic)
        Cron->>Mail: reminder email
    end
    Client->>Chaser: "I've paid" (+ optional UPI reference)
    alt money arrived
        Owner->>Chaser: Confirm (or Claude: mark_paid)
        Chaser->>DB: status paid, reminders stopped
    else not received
        Owner->>Chaser: Not received
        Chaser->>Mail: "payment hasn't arrived yet, please send the UTR"
        Chaser->>DB: claim cleared, reminders continue
    end
```

### Invoice lifecycle

The stored status is `draft`, `sent`, `paid` or `cancelled`. **Viewed** and **Overdue** are derived from views and the due date when displayed.

```mermaid
stateDiagram-v2
    [*] --> Draft: create_invoice or dashboard
    Draft --> Draft: edits by Claude or owner
    Draft --> Sent: owner presses Send (or Claude, if allowed)
    Sent --> Sent: reminders, edits, claims
    state Sent {
        [*] --> Waiting
        Waiting --> Viewed: client opens pay page
        Waiting --> Overdue: due date passes
        Viewed --> Overdue: due date passes
    }
    Sent --> Paid: owner confirms or mark_paid
    Draft --> Cancelled
    Sent --> Cancelled
    Paid --> [*]
    Cancelled --> [*]
```

### Signing in

```mermaid
flowchart TD
    L["/login"] --> G["Continue with Google"]
    L --> E["Email me a login code"]
    L --> K["Workspace key<br/>(demo and reviewers)"]
    G --> GO["Google OpenID Connect<br/>state and ID token checked"]
    E --> V["6-digit code<br/>hashed, 10 min, single use, 5 tries"]
    GO --> W{"Workspace for this<br/>verified identity?"}
    V --> W
    K --> KW{"Key matches?"}
    W -- yes --> S{"Setup answered?"}
    W -- no --> NEW["Create workspace"] --> S
    KW -- yes --> S
    KW -- no --> L
    S -- yes --> APP["/app dashboard"]
    S -- no --> SET["/app/setup<br/>MSME question + declaration"] --> APP
```

---

## Data model

```mermaid
erDiagram
    workspaces ||--o{ invoices : owns
    invoices ||--|{ invoice_items : has
    invoices ||--o{ reminders : schedules
    invoices ||--o{ events : logs

    workspaces {
        int id PK
        text name
        text email
        text token UK "MCP link + login key"
        text sender_name
        text upi_id "default UPI id"
        text google_sub UK
        int email_verified
        text msme_udyam
        text msme_answered_at "setup done"
        text msme_declaration "exact words declared"
        int claude_can_send "opt-in, default 0"
    }
    invoices {
        int id PK
        int workspace_id FK
        text number "INV-0001"
        text public_id UK "pay page id"
        text client_name
        text client_email
        text upi_id "null = default"
        text status "draft sent paid cancelled"
        int total_paise
        text due_date "IST YYYY-MM-DD"
        int view_count
        text client_claimed_paid_at
        text client_claim_ref "UTR"
        text claim_rejected_at
    }
    invoice_items {
        int id PK
        int invoice_id FK
        text description
        real quantity
        int unit_price_paise
    }
    reminders {
        int id PK
        int invoice_id FK
        int days_from_due
        text tone "friendly polite firm final"
        text subject
        text body "with placeholders"
        text send_on
        text status "pending sent skipped failed"
    }
    events {
        int id PK
        int invoice_id FK
        text type
        text detail "JSON: by, message, email"
    }
    login_codes {
        int id PK
        text email
        text code_hash "salted SHA-256"
        int attempts
        text expires_at
    }
```

- **Money** is stored in whole paise (no floating-point rounding) and shown in en-IN format, e.g. ₹1,25,000.
- **Dates** are IST calendar dates (`YYYY-MM-DD`); timestamps are ISO UTC.
- **Migrations** `0001`–`0008` live in [`migrations/`](migrations): core schema, Google, login codes, MSME, MSME declaration, Claude sending switch, per-invoice UPI id, payment-claim review.

---

## Email delivery

All email goes through `sendEmail()`, which picks the first available channel:

```mermaid
flowchart LR
    S["sendEmail()"] --> D{"Demo workspace?"}
    D -- yes --> SIM["Simulated<br/>kept in history"]
    D -- no --> GC{"Owner connected<br/>their own Gmail?"}
    GC -- yes --> GAPI["Gmail API"]
    GC -- no --> SM{"SMTP configured?"}
    SM -- yes --> SMTP["Gmail SMTP<br/>'Name via Chaser'"]
    SM -- no --> RS{"Resend key?"}
    RS -- yes --> RES["Resend"]
    RS -- no --> SIM
```

- The live app sends through **Gmail SMTP** with an App Password: the Worker opens a TLS socket to `smtp.gmail.com:465` and speaks SMTP directly. Emails show as *"Owner's name via Chaser"*, and replies go to the owner.
- Messages are standard MIME (`multipart/alternative`, plain text + HTML) with RFC 2047 headers, so ₹ and Indian scripts display correctly. Line breaks are stripped from headers to prevent injection.
- Reminder text is Claude's, with `{{client_name}}`, `{{amount}}`, `{{due_date}}`, `{{invoice_number}}` and `{{pay_link}}` filled in at send time.
- A failed send is recorded in the history: the invoice returns to draft, or the reminder can be retried.

---

## Accounts and sign-in

| Method | How it's verified |
|---|---|
| **Continue with Google** | OpenID Connect with identity scopes only (no "unverified app" screen); CSRF state cookie; ID token `iss`, `aud`, `exp` and `email_verified` checked |
| **Email login code** | 6 digits, 10 minutes, single use, 5 tries, 5 codes per hour; only a salted hash is stored. Also signs up new emails |
| **Workspace key** | 32-character random token; also the last part of the MCP link. Used for the demo |

- Every new account has a verified email (Google or code).
- An email code opens a workspace only if its email was verified, and changing the email clears that flag until the new address is proven.
- Signing in again, by either method, opens the same workspace, so the MCP link never changes.
- The session cookie is HttpOnly, Secure and SameSite=Lax.

---

## Security and correctness

- **No double sends.** Every invoice send and reminder is claimed with a conditional `UPDATE` before any email goes out.
- **No reminder bursts.** Reminders whose dates passed before sending are skipped; the scheduler sends at most one per invoice per run.
- **Escaping.** Everything written by Claude, the owner or the client is HTML-escaped; data embedded for page scripts escapes `<`, U+2028 and U+2029.
- **SQL.** Every query is parameterised.
- **CSRF.** State-changing API calls must be JSON; Google sign-in uses a state cookie.
- **Headers.** Content Security Policy, `X-Frame-Options: DENY`, `nosniff`, and `no-store` on private pages.
- **Secrets.** Cloudflare secrets only, never in git; stored Gmail tokens are AES-GCM encrypted.
- **Privacy.** Only `/`, `/privacy` and `/terms` are indexable. The owner's own visits and link-preview bots aren't counted as views.
- **Demo safety.** The shared demo workspace can never deliver real email.

---

## Business model

| | |
|---|---|
| **Customer** | Indian freelancers, agencies and micro businesses who invoice clients and wait to be paid |
| **Running cost** | About ₹2–10 per customer per month (Workers and D1 free tiers; email is the main cost). **AI cost: ₹0**, because the customer's own Claude does the writing |
| **Price** | Free for 3 active invoices; ₹499/month or ₹4,999/year for unlimited |
| **First 100 customers** | Freelancer communities, CA and bookkeeping firms who refer their clients, and Udyam-registered micro businesses, for whom MSME protection is a reason to switch |
| **Year 1** | 1,000 paying users; payment-gateway collection with automatic confirmation; WhatsApp reminders |
| **Year 3** | Tally and Zoho integrations, team plans, and financing against overdue invoices |

---

## Development

### Project structure

```
src/
  index.ts            Routes, auth and setup gate, security headers, cron entry
  env.ts              Bindings and config types
  db.ts               D1 helpers and row types
  mcp/
    handler.ts        JSON-RPC 2.0 over Streamable HTTP, server instructions
    tools.ts          The nine tools
  services/
    invoices.ts       Create, update, list, paid, cancel, views, claims
    reminders.ts      Send invoice, send reminder, "not received", hourly runner
    email.ts          Delivery channel selection
    smtp.ts           SMTP client over cloudflare:sockets
    google.ts         OAuth, ID token checks, token encryption, Gmail API, MIME
    loginCode.ts      Email login codes
    msme.ts           Legal pay-by date, s.16 interest, declarations (pure functions)
    templates.ts      Default reminders and email rendering
    schemas.ts        zod schemas and friendly errors
    money.ts dates.ts Paise maths, INR formatting, IST dates
  web/
    layout.ts         Page shell, design tokens (light and dark), escaping
    landing.ts        Landing, login and code pages
    setup.ts          One-time MSME setup
    dashboard.ts      Totals, connector, live invoice table
    editor.ts         Invoice page (+ editorScript.ts for the browser)
    publicPage.ts     Client pay page, SVG QR, device-aware payment
    settings.ts       Business details, MSME, sending, email
    legal.ts          Privacy policy and terms
migrations/           0001–0008
seed/demo.sql         Reviewer demo workspace (dates relative to today; safe to re-run)
test/                 End-to-end suite, local server, MCP client stand-in
```

### Run locally

The local server runs the **same Worker code** in Node 22+ against a SQLite file (Wrangler's local runtime needs macOS 13.5+).

```bash
npm install
npm run local                  # http://localhost:8787   (npm run local -- --reset wipes local data)
```

- Log in at `/demo`, or with an email code (codes are also printed in the terminal).
- Claude can't reach `localhost`, so `fake-claude` sends the same MCP calls:
  ```bash
  MCP_URL=http://localhost:8787/mcp/<key> npm run fake-claude            # create an invoice
  MCP_URL=... npm run fake-claude -- list | get INV-0001 | paid INV-0001
  ```
- Run the hourly job now: `curl -X POST localhost:8787/__cron`

Optional local secrets go in `.dev.vars` (git-ignored): `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TOKEN_SECRET`, `SMTP_USER`, `SMTP_PASS`. With SMTP set, local runs send **real** email.

### Tests

```bash
npm test                       # 253 checks, ~5 seconds, no network
```

The suite bundles the real Worker with esbuild and runs it against an in-memory D1, with stand-ins for Google and an SMTP server. It covers the MCP protocol and all nine tools; invoice maths and rescheduling; atomic sends, reminders and the scheduler; payment claims, UPI references and "not received"; phone and computer pay pages; per-invoice UPI ids; deleting invoices; the opt-in sending switch; Google sign-in, email codes and SMTP; the setup gate and declarations; MSME dates and interest (checked against an independent calculation); and escaping, CSRF and indexing rules.

---

## Deployment

```bash
npm install
npx wrangler login
npx wrangler d1 create chaser-db        # put the database_id in wrangler.toml
npm run db:migrate                      # 0001
npm run db:migrate:google               # 0002
npm run db:migrate:codes                # 0003
npm run db:migrate:msme                 # 0004, 0005
npm run db:migrate:send                 # 0006, 0007, 0008
npm run db:seed                         # demo workspace (after all migrations)
npx wrangler secret put SMTP_PASS       # Gmail App Password
npx wrangler secret put GOOGLE_CLIENT_ID       # optional: Continue with Google
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put TOKEN_SECRET
npm run deploy
```

**Gmail App Password:** turn on 2-Step Verification for the sending Google account, create a password at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords), set the address as `SMTP_USER` and the password as the `SMTP_PASS` secret.

**Google sign-in:** create a Google Cloud project; configure the consent screen (External) with the `openid`, `email` and `profile` scopes and Branding (home page, `/privacy`, `/terms`); create a Web client with the redirect URI `https://<your-app>/auth/google/callback`; put the Search Console verification code in `GOOGLE_SITE_VERIFICATION`.

---

## Configuration

| Name | Kind | Purpose |
|---|---|---|
| `APP_URL` | var | Public base URL for links and the OAuth redirect |
| `SMTP_USER` | var | Gmail address that sends email |
| `SMTP_PASS` | secret | Its App Password |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | secret | Continue with Google |
| `TOKEN_SECRET` | secret | Encrypts stored Gmail tokens |
| `RBI_BANK_RATE` | var | Bank rate (%) for MSME interest; default `5.75` |
| `CONTACT_EMAIL` | var | Contact shown on `/privacy` and `/terms` |
| `GOOGLE_SITE_VERIFICATION` | var | Search Console ownership tag |
| `RESEND_API_KEY`, `EMAIL_FROM` | secret, var | Optional alternative email provider |
| `SMTP_HOST`, `SMTP_PORT` | var | Override `smtp.gmail.com:465` |
| `SYSTEM_SENDER_EMAIL` | var | Legacy login-code sender via a connected Gmail (not needed with SMTP) |

---

## Limitations and roadmap

- **Payment confirmation is manual.** With a plain UPI id, no bank or app tells a third party that money arrived, so the owner confirms (or rejects) each claim. Automatic confirmation, with the UTR filled in, needs a payment gateway; Razorpay integration is the next planned step.
- **Gmail limit.** About 500 emails a day per Gmail account. For volume, use Google Workspace or a transactional provider with a custom domain.
- **MSME figures are approximations.** The law counts 45 days from acceptance of the goods or services; Chaser uses the invoice date, counts months as 30 days, and takes the bank rate from configuration. Pages say "about" and "not legal advice".
- **Reminder timing.** Reminders go out in the hourly run on their date (IST), not at an exact minute.
- **Data deletion** is handled on request via the contact on `/privacy`.
