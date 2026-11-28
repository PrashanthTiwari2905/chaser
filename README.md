# Chaser

**Claude writes the invoice. Chaser chases the payment.**

Chaser is a payment-chasing service for freelancers and small businesses in India. You ask Claude for an invoice in plain words. Chaser stores it as a draft, and you review it and press Send. From then on, Chaser hosts a UPI pay page, sends polite-then-firm reminders on schedule, notices when the client opens the invoice, and stops chasing the moment you're paid.

**Live app:** https://chaser.prashanth-tiwari.workers.dev

> **No AI inside.** Chaser has no OpenAI, Anthropic or other AI SDKs or API keys. Claude, on the customer's own plan, does all the thinking and writing over MCP. Chaser stores, hosts, schedules and sends.

---

## Contents

1. [Try it in 2 minutes](#try-it-in-2-minutes)
2. [What Claude can and can't do](#what-claude-can-and-cant-do)
3. [Getting paid: phone or computer, and "I've paid"](#getting-paid-phone-or-computer-and-ive-paid)
4. [MSME protection: the law as a payment reminder](#msme-protection-the-law-as-a-payment-reminder)
5. [Architecture](#architecture)
6. [How it flows](#how-it-flows)
7. [Data model](#data-model)
8. [Email delivery](#email-delivery)
9. [Sign-up and login](#sign-up-and-login)
10. [Security and correctness](#security-and-correctness)
11. [Project structure](#project-structure)
12. [Run it locally](#run-it-locally)
13. [Tests](#tests)
14. [Deploy your own](#deploy-your-own)
15. [Configuration reference](#configuration-reference)
16. [Limits and known caveats](#limits-and-known-caveats)

---

## Try it in 2 minutes

### 1. Open the demo workspace
Open **https://chaser.prashanth-tiwari.workers.dev/demo**. Or go to `/login`, click **Log in with a workspace key**, and paste:

```
demo-chaser-reviewer-2026-key-0001
```

The demo already has three invoices: one paid, one overdue with two reminders sent, and one where the client pressed "I've paid". The demo business is set up as a registered micro enterprise, so the two unpaid pay pages also show [MSME protection](#msme-protection-the-law-as-a-payment-reminder): one with a legal pay-by date, the other with interest building up. **Email in the demo is always simulated:** every email is written out in full in the invoice's history but never delivered, so Send is safe to try.

### 2. Connect Claude
In Claude, open **Settings → Connectors → Add custom connector**, name it **Chaser**, choose **No sign-in**, and paste:

```
https://chaser.prashanth-tiwari.workers.dev/mcp/demo-chaser-reviewer-2026-key-0001
```

Then switch Chaser on in a chat from the tools menu.

### 3. Ask Claude

> Create an invoice for Acme Corp, ₹85,000 for April design work, due in 15 days, with three reminders that get firmer.

### 4. Review, edit, send
Open the dashboard. The draft appears within 8 seconds, without a refresh, and is marked **NEW**. Open it, change anything, and press **Send invoice**. Then:
- Open the client pay page in a private window. You'll see the UPI QR, and the view count goes up.
- Press **Send next reminder now**. The real scheduler also runs every hour.
- Press **I've paid** on the pay page, then **Confirm** in the dashboard, or ask Claude to mark it paid.
- Ask Claude *"Who still owes me money?"* It reads the live status back.

### 5. Optional: real email delivery
The demo never delivers email. To see real delivery:
1. On `/login`, click **Continue with Google**, or enter your email and use **Email me a login code**. Either one gives you your own empty workspace.
2. In **Settings**, add your UPI id and copy your connector URL. Add the URL to Claude as in step 2.
3. Ask Claude for an invoice, set the client email to **another address of yours**, and press **Send**. The email arrives as **"Your Name via Chaser"**, and pressing Reply addresses it to you.

> These emails are real. Please only send to addresses you own.

---

## What Claude can and can't do

| MCP tool | What it does |
|---|---|
| `create_invoice` | Creates a **draft**, with line items and a reminder sequence that Claude writes in the user's voice. Takes an optional `upi_id` when the user names the account this invoice should be paid into; otherwise the default UPI id is used |
| `update_invoice` | Edits a draft or sent invoice. Changing the due date reschedules pending reminders |
| `list_invoices` | Lists invoices, filtered by draft, sent, viewed, overdue, paid or cancelled |
| `get_invoice` | Full detail: views, reminders sent and pending, recent activity, and whether the client says they've paid |
| `mark_paid` | Marks an invoice paid and cancels its pending reminders. Safe to repeat |
| `send_invoice` | **Opt-in, off by default.** Emails a draft to its client once the owner has switched on "Let Claude send for me". Claude must pass the client email the user confirmed, and Chaser refuses if it doesn't match |
| `send_reminder` | **Opt-in, off by default.** Sends the next reminder right away, under the same switch and check |
| `payment_not_received` | **Opt-in, off by default.** When the client pressed "I've paid" but the money didn't arrive: clears the claim, keeps reminders going and politely asks the client for their UPI reference |
| `update_settings` | Saves business details the owner tells Claude: business name, the name clients see, and the **default UPI id**. Never the login email or the MSME registration, which needs the owner's own declaration |

**Human in the loop, by default.** Out of the box, Claude can draft, edit, read, mark paid and save business details, but **only a person pressing Send** can email a client, exactly as the spec requires. If you ask Claude to send, it gives you the review link. After you press Send once, every reminder goes out on its own schedule.

**Beyond the spec, owner-controlled:**
- **"Let Claude send for me"** (Settings, off by default). When the owner switches it on, `send_invoice`, `send_reminder` and `payment_not_received` work. Claude is told to confirm the invoice, amount and client email first, the tools are marked destructive so Claude's app asks before running them, and Chaser checks the confirmed email against the invoice. Every send is recorded as "by Claude" in the history. Switched off, both tools refuse and explain how the user can send.
- **`update_settings`** lets the owner say *"my UPI is riya@okhdfc"* instead of opening Settings. It never contacts anyone, and it can't change the login email or the MSME declaration.

---

## Getting paid: phone or computer, and "I've paid"

- **The pay page adapts to the device.** On a computer it shows the UPI QR code to scan with a phone. On a phone it shows one big **"Pay ₹X with UPI app"** button that opens GPay, PhonePe, Paytm or any UPI app with the amount filled in, plus a "Show the QR code" link for paying from another phone. The email's **View & pay** button adds `?pay=1`, so on a phone the UPI app opens straight away. Detection uses the User-Agent and is refined in the browser by screen size and touch.
- **"I've paid" with a UPI reference.** The client can add their UTR (transaction reference) when they press "I've paid", so the owner can match it in their bank statement.
- **"Not received."** If the money isn't there, the owner presses **Not received**. Chaser clears the claim, keeps the reminders going, emails the client asking them to check and send the UTR, shows a note on the pay page, and records it in the history. The client can claim again.

---

## MSME protection: the law as a payment reminder

Every invoicing app sends reminders, and clients learn to ignore them, because ignoring them costs nothing. Indian law changed that for small businesses, but almost nobody uses it:

| Law | What it says |
|---|---|
| **MSMED Act 2006, Section 15** | A buyer must pay a registered micro or small enterprise by the agreed date, and the agreed period can't exceed **45 days** |
| **MSMED Act, Section 16** | Paid late, the amount carries **compound interest, added monthly, at 3× the RBI bank rate** (17.25% a year at a 5.75% bank rate) |
| **Income Tax Act, Section 43B(h)** (from FY 2023-24) | A buyer who pays late can deduct the expense **only in the year they actually pay**, not the year they booked it |

The tools that know these rules today work for the **buyer** (they warn payables teams about MSME bills). Chaser uses them for the **seller**: the reminder stops being a favour the seller asks for and becomes a deadline the client's own accountant cares about.

**One-time setup with a declaration.** Before anyone can use Chaser (dashboard, API or Claude), they answer one question at `/app/setup`: *is your business a registered MSME?*
- **Yes:** they enter the Udyam number, size and activity, and tick a declaration that the number belongs to their business, that the details are true, that Chaser shows it to clients without verifying it, and that they're responsible for it.
- **No:** they tick a declaration that the business isn't registered.

Chaser stores the answer, the time and the **exact words declared**, and never asks again. Changing the details later in **Settings** needs a fresh declaration. Claude can't do any of this: until setup is done, every Claude tool replies with the setup link.

**Is the number genuine?** Chaser checks the format only. There's no free official API, and the government's lookup page has a captcha. So each pay page says the number was *declared by* the seller and links to [udyamregistration.gov.in](https://udyamregistration.gov.in/), where the client can check it. A client's finance team has to check this anyway, because their own tax deduction depends on it. For production, a paid KYC API (several Indian providers offer Udyam lookups) would confirm the number automatically.

**How it works.** For each invoice of a declared MSME, Chaser works out:
- **Legal pay-by date:** the due date, or invoice date + 45 days if that comes first. If the due date is later than the law allows, the owner is warned.
- **Interest so far:** from the day after that date, compounded monthly at 3× `RBI_BANK_RATE`. It stops counting on the day the invoice is paid.

And it shows them where each person will see them:

| Where | Before the legal date | After it |
|---|---|---|
| Client pay page | "Pay by 12 Dec 2026 to keep your tax deduction on this invoice", with the days left | "The legal payment date was 12 Dec 2026", with days late and interest so far |
| Invoice email and every reminder | One calm paragraph under the message, added by Chaser (Claude's text is never changed) | The same, with the interest figure |
| Owner's dashboard and invoice page | Legal date and days left | Interest so far, in red |
| Claude (`get_invoice`, `list_invoices`) | Legal date, so you can ask *"which clients lose their tax deduction this week?"* | Days late and interest |

```mermaid
flowchart LR
    S["Owner adds Udyam number<br/>(micro or small; services or manufacturing)"] --> D["Legal pay-by date<br/>= earlier of due date and invoice date + 45 days"]
    D --> B{"Paid by then?"}
    B -- yes --> OK["Client keeps their tax deduction"]
    B -- no --> I["Interest builds up: 3x bank rate, monthly<br/>Deduction moves to the year it's paid"]
    D -.-> P["Pay page, emails, dashboard, Claude"]
    I -.-> P
```

**Who's covered.** Only micro and small enterprises with a Udyam registration, in manufacturing or services. Traders and medium enterprises aren't covered by these rules, so Chaser saves their details but shows clients nothing. Everything is labelled as general information, not legal advice. The logic is a few pure functions in [`src/services/msme.ts`](src/services/msme.ts).

**Why it matters beyond Chaser.** It's the same rule from the other side: every bill a company receives from a micro or small supplier has a date after which that company loses a tax deduction. A spend-management or bill-pay product could flag those bills and pay them first.

---

## Architecture

```mermaid
flowchart TB
    U["Business owner<br/>browser"]
    CL["Claude<br/>user's own plan"]
    C["Client<br/>opens the emailed link"]

    subgraph CF["Cloudflare Worker: Chaser"]
        AUTH["Sign-in<br/>/login · /auth/google"]
        WEB["Dashboard + editor<br/>/app · /api"]
        MCP["MCP server<br/>POST /mcp/:token"]
        PAY["Pay page<br/>/i/:publicId · UPI QR"]
        CRON["Cron<br/>every hour"]
        SVC["Services<br/>invoices · reminders · email · login codes"]
        DB[("D1 · SQLite<br/>workspaces · invoices · items<br/>reminders · events · login_codes")]
    end

    GO["Google sign-in<br/>OpenID Connect"]
    SMTP["Gmail SMTP · smtp.gmail.com:465<br/>delivers to the client's inbox<br/>as 'Name via Chaser'"]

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
    SVC -- "invoices, reminders, login codes" --> SMTP
```

| Layer | Choice | Why |
|---|---|---|
| Runtime | Cloudflare Workers | Always on, free tier, cron built in, no servers |
| Database | Cloudflare D1 (SQLite) | Relational data with transactions (`batch`) next to the Worker |
| Scheduler | Cron Trigger `0 * * * *` | Reminders go out hourly, long after the chat has ended |
| Routing | Hono | Small and fast, with cookies and typed bindings |
| Validation | zod 4 | The same schemas validate dashboard input and generate the MCP tool `inputSchema` |
| UI | Server-rendered HTML with a little plain JS | No framework and no client build; pages work instantly and are easy to audit |
| QR | qrcode-generator | QR codes rendered as SVG on the server, so they're crisp and print well |
| Email | Gmail SMTP from the Worker (`cloudflare:sockets`) | Real Gmail delivery with no domain to buy and no OAuth warning for users |

**MCP** is a stateless, hand-written JSON-RPC 2.0 handler using Streamable HTTP with JSON responses. It uses no MCP SDK.
- `initialize` echoes the client's protocol version.
- Notifications get `202`.
- `GET` gets `405`.
- An unknown token gets `401` with a JSON-RPC error.
- `/.well-known/*` returns `404`, so Claude connects with **No sign-in**: the token in the URL is the credential.

---

## How it flows

### 1. Claude drafts an invoice

```mermaid
sequenceDiagram
    actor Owner
    participant Claude
    participant Chaser as Chaser (Worker)
    participant DB as D1
    participant Dash as Dashboard (browser)

    Owner->>Claude: "Invoice Acme ₹85,000, due in 15 days, firmer after a week"
    Claude->>Chaser: tools/call create_invoice {client, items, due_in_days, reminders[]}
    Chaser->>Chaser: validate with zod, money to paise, dates in IST
    Chaser->>DB: insert invoice (draft), items, reminders, event "created by claude"
    Chaser-->>Claude: INV-0004 DRAFT, review link, "you cannot send it"
    Claude-->>Owner: "Draft ready, review and press Send"
    loop every 8 s
        Dash->>Chaser: GET /api/invoices
    end
    Chaser-->>Dash: new row, flagged NEW
```

### 2. Sending, chasing, getting paid

```mermaid
sequenceDiagram
    actor Owner
    participant Chaser as Chaser (Worker)
    participant DB as D1
    participant Gmail as Gmail SMTP
    actor Client
    participant Cron as Hourly cron

    Owner->>Chaser: Send invoice
    Chaser->>DB: UPDATE status='sent' WHERE status='draft' (atomic claim)
    Chaser->>Gmail: invoice email (From "Owner via Chaser", Reply-To owner)
    Gmail->>Client: email with pay link
    Client->>Chaser: GET /i/:publicId
    Chaser->>DB: view_count + 1 (owner and bots not counted)
    loop every hour
        Cron->>DB: reminders due today on unpaid invoices
        Cron->>DB: claim each reminder (pending to sent, atomic)
        Cron->>Gmail: reminder email, placeholders filled in
    end
    Client->>Chaser: "I've paid" on the pay page
    Chaser->>DB: client_claimed_paid_at, event "client says paid"
    Owner->>Chaser: Confirm (or Claude calls mark_paid)
    Chaser->>DB: status='paid', pending reminders cancelled
```

### 3. Invoice lifecycle

The stored status is one of `draft`, `sent`, `paid` or `cancelled`. **Viewed** and **Overdue** are worked out when displayed, from views and the due date. When several apply, the order is Paid, then Cancelled, then Overdue, then Viewed, then Sent, then Draft.

```mermaid
stateDiagram-v2
    [*] --> Draft: create_invoice (Claude) or dashboard
    Draft --> Draft: edit (Claude or owner)
    Draft --> Sent: owner presses Send
    Sent --> Sent: reminders on schedule, edits
    state Sent {
        [*] --> Waiting
        Waiting --> Viewed: client opens pay page
        Waiting --> Overdue: due date passes
        Viewed --> Overdue: due date passes
    }
    Sent --> Paid: owner confirms or Claude calls mark_paid
    Draft --> Cancelled
    Sent --> Cancelled
    Paid --> [*]
    Cancelled --> [*]
```

### 4. Signing in

```mermaid
flowchart TD
    L["/login"] --> G["Continue with Google"]
    L --> E["Email me a login code"]
    L --> K["Workspace key<br/>(folded away; used by reviewers)"]
    G --> GO["Google sign-in<br/>scopes: openid email profile<br/>no 'unverified app' screen"]
    GO --> CB["/auth/google/callback<br/>state cookie checked, id_token checked"]
    E --> SEND["6-digit code emailed<br/>hash stored, 10 min, single use"]
    SEND --> V["/login/verify<br/>5 tries max"]
    CB --> W{"Workspace for this<br/>verified identity?"}
    V --> W
    K --> KW{"Key matches?"}
    W -- yes --> APP["/app dashboard"]
    W -- no --> NEW["Create workspace<br/>email_verified = 1"] --> APP
    KW -- yes --> APP
    KW -- no --> L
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
        text token UK "MCP URL + login key"
        text sender_name
        text upi_id
        int next_invoice_seq
        text google_sub UK
        int email_verified
        text gmail_address "optional Connect Gmail"
        text gmail_refresh_token "AES-GCM encrypted"
        text msme_udyam "UDYAM-XX-00-0000000"
        text msme_size "micro or small"
        text msme_activity "services, manufacturing, trading"
        text msme_answered_at "one-time setup done"
        text msme_declaration "exact words declared"
    }
    invoices {
        int id PK
        int workspace_id FK
        text number "INV-0001, per workspace"
        text public_id UK "pay page id"
        text client_name
        text client_email
        text upi_id "this invoice only; null = default"
        text status "draft sent paid cancelled"
        int total_paise
        text issue_date "IST YYYY-MM-DD"
        text due_date
        int view_count
        text client_claimed_paid_at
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
        int days_from_due "-2, +3, +10"
        text tone "friendly polite firm final"
        text subject
        text body "with placeholders"
        text send_on
        text status "pending sent skipped cancelled failed"
    }
    events {
        int id PK
        int invoice_id FK
        text type "created edited sent reminder_sent viewed paid"
        text detail "JSON: by, msg, rendered email"
    }
    login_codes {
        int id PK
        text email
        text code_hash "SHA-256 with salt"
        int attempts
        text expires_at
    }
```

**Conventions:**
- **Money:** whole **paise**, so there's no floating-point rounding; shown with `Intl` en-IN, for example ₹1,25,000.
- **Dates:** calendar dates are **IST** `YYYY-MM-DD`; timestamps are ISO UTC.
- **Migrations:** `0001_init.sql` holds the core schema, `0002_google.sql` adds Google and Gmail, `0003_login_codes.sql` adds email codes and `email_verified`, `0004_msme.sql` adds the MSME columns, `0005_msme_declaration.sql` adds the one-time setup and declaration record, `0006_claude_send.sql` adds the opt-in switch for Claude sending, `0007_invoice_upi.sql` lets each invoice carry its own UPI id, and `0008_claim_review.sql` stores the client's UPI reference and "not received".

---

## Email delivery

Every email goes through one function, `sendEmail()`, which picks the first available channel:

```mermaid
flowchart LR
    S["sendEmail()"] --> D{"Demo workspace?"}
    D -- yes --> SIM["Simulated<br/>full email kept in history"]
    D -- no --> GC{"Workspace connected<br/>its own Gmail?"}
    GC -- yes --> GAPI["Gmail API<br/>from user's own address"]
    GC -- no --> SM{"SMTP_USER + SMTP_PASS?"}
    SM -- yes --> SMTP["Gmail SMTP<br/>'Name via Chaser', Reply-To owner"]
    SM -- no --> RS{"RESEND_API_KEY?"}
    RS -- yes --> RES["Resend"]
    RS -- no --> SIM
```

- **The live app uses Gmail SMTP with an App Password.** The Worker opens a TLS socket to `smtp.gmail.com:465` using `cloudflare:sockets` and speaks SMTP directly: EHLO, AUTH PLAIN, MAIL, RCPT, DATA, then QUIT.
- **Messages:** proper MIME, `multipart/alternative` with plain text and HTML. Subjects and names are RFC 2047 encoded, so ₹ and Hindi display correctly. Line breaks are stripped from every header, so headers can't be injected.
- **Reminder text:** written by Claude, with placeholders (`{{client_name}}`, `{{amount}}`, `{{due_date}}`, `{{invoice_number}}`, `{{pay_link}}`) filled in at send time. The HTML version is escaped, and the pay link is made clickable.
- **Failures** are recorded in the invoice history. A failed invoice send turns the invoice back into a draft, and a failed reminder can be retried.

---

## Sign-up and login

| Method | Who it's for | How it's verified |
|---|---|---|
| **Continue with Google** | Everyone | Google OpenID Connect. Identity scopes only, so there's no "unverified app" screen. The CSRF state cookie and the ID token's `iss`, `aud`, `exp` and `email_verified` are all checked |
| **Email login code** | Anyone with an inbox | A 6-digit code, valid 10 minutes, single use, 5 tries. At most 5 codes per email per hour, and only a salted hash is stored. It also signs up new emails |
| **Workspace key** | Reviewers and the demo | A 32-character random token. It's also the last part of the Claude connector URL |

- **New accounts:** with Google configured, new accounts can only be created through Google or an email code, so every new account has a verified email.
- **Code login safety:** an email code opens a workspace only if that workspace's email was verified. An old key-created workspace can't be taken over by someone who shares its email. Changing the email in Settings clears the verified flag until the new address is proven, so a typo can't hand the workspace to a stranger. Claude can't change the login email at all.
- **One workspace per person:** signing in again, by Google or by email code, opens the same workspace, so the Claude connector URL never changes. If someone signs up with an email code and later uses Google with the same address, Google opens that same workspace.
- **Session:** after login, a cookie `ck` (HttpOnly, Secure, SameSite=Lax, 1 year) holds the workspace token.

---

## Security and correctness

- **Nothing is sent twice.** Sends and reminders are claimed with a single `UPDATE … WHERE status = 'pending'` before any email goes out.
- **No reminder flood.** Reminders whose dates passed before the invoice was sent are skipped. The cron sends only the latest due reminder per invoice.
- **Escaping.** Everything Claude or a user writes is HTML-escaped. Data embedded in a page for its scripts has `<`, U+2028 and U+2029 escaped.
- **SQL.** Every query is parameterised.
- **CSRF.** State-changing `/api/*` calls must be JSON; the Google sign-in has its own state cookie.
- **Headers.** A Content Security Policy is set (fonts only from Google Fonts), plus `X-Frame-Options: DENY`, `nosniff`, and `Cache-Control: no-store` on private pages.
- **Secrets.** Gmail refresh tokens are AES-GCM encrypted at rest. The app password and OAuth secret are Cloudflare secrets, never in git.
- **Privacy.** Search engines can see only `/`, `/privacy` and `/terms`. Dashboards, the API, the connector and pay pages are `noindex` and blocked in `robots.txt`. Pay-page views from the owner and from link-preview bots aren't counted.
- **Demo safety.** The shared demo workspace can never deliver real email.

---

## Project structure

```
src/
  index.ts            Routes, auth middleware, security headers, cron entry
  env.ts              Bindings and config types, demo token, base URL
  db.ts               D1 helpers, row types, random ids
  mcp/
    handler.ts        JSON-RPC 2.0 over Streamable HTTP, server instructions
    tools.ts          The 9 tools: zod schemas to JSON Schema, text responses for Claude
  services/
    invoices.ts       Create, update, list, get, paid, cancel, status, view and claim tracking
    reminders.ts      Send invoice, send reminder now, hourly runner (atomic claims)
    email.ts          Picks the delivery channel (Gmail API, SMTP, Resend, simulated)
    smtp.ts           Minimal SMTP client over cloudflare:sockets
    google.ts         OAuth, ID token checks, AES-GCM token storage, Gmail API, MIME builder
    loginCode.ts      Email login codes
    msme.ts           MSME legal pay-by date and Section 16 interest (pure functions)
    templates.ts      Default reminders, placeholder rendering, email HTML
    schemas.ts        zod schemas, email clean-up, friendly error messages
    money.ts dates.ts Paise maths and INR formatting; IST dates
  web/
    layout.ts         Page shell, design tokens (light/dark), escaping, shared components
    landing.ts        Landing, login, code-entry pages
    dashboard.ts      Totals strip, connector, live invoice table (8 s polling)
    editor.ts         Invoice editor page
    editorScript.ts   Its browser script: live totals, reminder timeline, preview
    publicPage.ts     Client invoice and UPI pay page, SVG QR
    settings.ts       Business details, connector, email status
    legal.ts          Privacy policy and terms
migrations/           0001 core, 0002 Google, 0003 login codes, 0004 MSME, 0005 MSME declaration, 0006 Claude sending switch, 0007 per-invoice UPI id, 0008 claim review
seed/demo.sql         Reviewer demo workspace (relative dates, safe to re-run)
test/
  e2e.mjs             245 end-to-end checks
  fakeD1.mjs          D1 on node:sqlite, Worker bundler, Node socket stand-in
  local-server.mjs    Runs the real Worker at localhost:8787
  fake-claude.mjs     Sends Claude's exact MCP calls to the local server
```

---

## Run it locally

Wrangler's local runtime needs macOS 13.5 or later, so Chaser ships its own local server. It runs the **same Worker code** in Node 22 or later, against a SQLite file.

```bash
npm install
npm run local            # http://localhost:8787  (npm run local -- --reset wipes local data)
```

- **Log in:** open `/demo`, or use an email code. Locally, codes are also printed in the terminal.
- **Act as Claude:** Claude can't reach `localhost`, so `fake-claude` sends its exact MCP calls from your terminal:
  ```bash
  MCP_URL=http://localhost:8787/mcp/<your-key> npm run fake-claude          # create
  MCP_URL=... npm run fake-claude -- list | get INV-0001 | paid INV-0001
  ```
- **Run the hourly reminder job now:** `curl -X POST localhost:8787/__cron`

**Optional local secrets** go in `.dev.vars`, which git ignores:

```
GOOGLE_CLIENT_ID=...apps.googleusercontent.com   # Continue with Google
GOOGLE_CLIENT_SECRET=GOCSPX-...
TOKEN_SECRET=<64 random hex chars>              # encrypts stored Gmail tokens
SMTP_USER=you@gmail.com                         # real email via Gmail SMTP
SMTP_PASS=<16-letter app password>
```

Links in emails sent from your laptop point to `localhost`, so they only open on that laptop.

---

## Tests

```bash
npm test        # 245 checks, about 5 seconds, no network
```

The suite bundles the real Worker with esbuild and runs it in Node against an in-memory D1. It stands in fake Google (OAuth, Gmail API, revoke) and a fake SMTP server, so every flow runs end to end without real credentials. It covers:

- **MCP:** protocol handshake, all 9 tools (the 3 that email clients refuse unless the owner opts in), input errors Claude can act on
- **Invoices:** totals in paise, due-date rescheduling, change log only for real changes
- **Sending:** atomic send and reminder claims, the cron, skipping past reminders, view counting (owner and bots excluded), "I've paid" then mark paid
- **Google:** state CSRF, ID token checks, encrypted tokens, revoked access, accounts that can't be linked twice
- **Email codes:** hashing, expiry, single use, 5-try limit, hourly limit, verified-workspace rule
- **SMTP:** multi-line replies, AUTH, "via Chaser" From, Reply-To, wrong password, refused recipient
- **One-time setup:** dashboard, API and Claude locked until answered; declaration required for "yes" and "no"; exact words stored; never asked again; changed details need a fresh declaration
- **MSME:** legal date (due date vs the 45-day cap), compound interest matched against an independent calculation, pay page, emails, Claude's tools, Udyam validation, traders excluded, switching off, configurable bank rate
- **Safety:** XSS escaping on every page, inline scripts parse, `robots.txt` and `noindex`, CSRF on the JSON API

---

## Deploy your own

```bash
npm install
npx wrangler login
npx wrangler d1 create chaser-db            # put the database_id in wrangler.toml
npm run db:migrate                          # 0001 core schema
npm run db:migrate:google                   # 0002 Google + Gmail columns
npm run db:migrate:codes                    # 0003 email login codes
npm run db:migrate:msme                     # 0004 + 0005 MSME protection and declaration (run before the seed)
npm run db:migrate:send                     # 0006 opt-in "Let Claude send for me", 0007 per-invoice UPI id, 0008 claim review, 0008 claim review
npm run db:seed                             # reviewer demo workspace
# set APP_URL (and the other [vars]) in wrangler.toml
npx wrangler secret put SMTP_PASS           # Gmail app password (real email)
npx wrangler secret put GOOGLE_CLIENT_ID    # optional: Continue with Google
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put TOKEN_SECRET
npm run deploy
```

**Gmail App Password:**
1. On the sending Google account, turn on **2-Step Verification**.
2. Go to [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) and create a password named `Chaser`.
3. Set that account's address as `SMTP_USER`, and the password as the `SMTP_PASS` secret.

**Google sign-in** (free, about 10 minutes):
1. In [Google Cloud](https://console.cloud.google.com), create a project.
2. In **Google Auth Platform**, set up the consent screen (External).
3. Add the scopes `openid`, `userinfo.email` and `userinfo.profile`. Add `gmail.send` only if you want the optional "Connect Gmail".
4. Fill in **Branding**: home page, `/privacy`, `/terms`, and the authorized domain.
5. Create a **Web application** client with this redirect URI: `https://<your-app>/auth/google/callback`. Add `http://localhost:8787/auth/google/callback` too for local runs.
6. To prove you own the domain for brand verification, put the Search Console HTML-tag code in `GOOGLE_SITE_VERIFICATION`.

---

## Configuration reference

| Name | Kind | Purpose |
|---|---|---|
| `APP_URL` | var | Public base URL used in links and the OAuth redirect |
| `SMTP_USER` | var | Gmail address that sends all email |
| `SMTP_PASS` | **secret** | That account's App Password |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | **secret** | Continue with Google (and the optional Connect Gmail) |
| `TOKEN_SECRET` | **secret** | Key for encrypting stored Gmail refresh tokens |
| `CONTACT_EMAIL` | var | Shown on `/privacy` and `/terms` for data requests |
| `GOOGLE_SITE_VERIFICATION` | var | Search Console ownership tag on the home page |
| `SYSTEM_SENDER_EMAIL` | var | Fallback sender for login codes through a connected Gmail (not needed with SMTP) |
| `RESEND_API_KEY` | secret | Optional fallback email provider |
| `EMAIL_FROM` | var | From address for Resend |
| `SMTP_HOST` / `SMTP_PORT` | var | Override for `smtp.gmail.com:465` |
| `RBI_BANK_RATE` | var | RBI bank rate in % for MSME interest (default `5.75`). Update it when the RBI changes the rate |

---

## Limits and known caveats

- **Gmail sending limit:** about **500 emails a day** per Gmail account on a rolling 24 hours, shared with that account's normal mail. Google doesn't publish a live counter. For more volume, use a Google Workspace account (about 2,000 a day) or set `RESEND_API_KEY` with your own domain.
- **"Unverified app" screen:** it appears only for the optional **Connect Gmail** (`gmail.send`), and only until Google verifies the app. Sign-in and SMTP sending never show it. Connect Gmail is hidden when SMTP is configured.
- **MSME calculations are close approximations:** the law counts the 45 days from when the buyer *accepts* the goods or services, and Chaser uses the invoice date. Months are counted as 30 days, and the bank rate is a setting, not a live feed. The pages say "about" and "not legal advice".
- **Reminder timing:** reminders go out in the hourly run on their send date (IST), not at an exact minute.
- **Data deletion:** there's no self-serve workspace deletion yet. It's handled on request through the contact on `/privacy`.
