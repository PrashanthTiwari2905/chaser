# Chaser: Build Spec (summary)

Source: "Chaser Build Spec" PDF for the Volopay Product & Tech assignment. This file keeps the binding points; if code and spec disagree, the spec wins.

## Product
Freelancer tells their own Claude: "Invoice Acme Corp ₹85,000 for April design work, due in 15 days, remind them politely, firmer after a week."
Claude writes the invoice lines + reminder emails and calls Chaser's MCP tools. Chaser stores a **draft**; the owner reviews/edits in the
dashboard and presses **Send**. Chaser then hosts a public pay page (UPI QR), emails reminders on schedule, tracks views, shows Paid/Overdue.

## Hard constraints
- No AI inside: no OpenAI/Anthropic/Gemini/LLM SDK or key. Copy comes from Claude via MCP or static fallback templates.
- Remote MCP server (Streamable HTTP over HTTPS). Editable in a web dashboard. Live on the internet with a test login.
- Human in the loop: Claude can create/edit drafts but **cannot send emails**. Only a person pressing Send can.

## Stack
Cloudflare Workers (TypeScript), Hono, zod, D1, hourly Cron Trigger, qrcode-generator (server SVG), Resend REST via fetch
(simulated mode when RESEND_API_KEY is absent), hand-rolled JSON-RPC MCP handler. Dev deps: wrangler, typescript, @cloudflare/workers-types.
No React/bundler/Tailwind; server-rendered HTML + vanilla JS. D1 commands use `--remote`. Don't rely on `wrangler dev` (macOS 12).

## Data model
See `migrations/0001_init.sql`. Money in integer paise; dates YYYY-MM-DD in Asia/Kolkata; timestamps ISO UTC.
Derived display status (never stored): Paid > Cancelled > Overdue (sent and today > due) > Viewed (sent and views > 0) > Sent > Draft.

## MCP (`POST /mcp/:token`)
Stateless, JSON responses. GET → 405 `Allow: POST`. OPTIONS → CORS. Unknown token → 401 JSON-RPC error. Body ≤ 100 KB; ≤ 50 items,
≤ 10 reminders. `/.well-known/oauth-*` → 404. Methods: initialize (echo protocolVersion, default 2025-06-18; tools capability;
serverInfo chaser 1.0.0; instructions), notifications → 202, ping → {}, tools/list, tools/call (zod-validated; tool errors are
`isError: true` results with actionable text), else -32601.
Tools: create_invoice, update_invoice (items/reminders replace lists; paid/cancelled not editable; due change reschedules pending),
list_invoices (status/client filter, limit ≤ 50), get_invoice (items, status, views, reminders, last 10 events, URLs), mark_paid (idempotent).

## Web
Landing (create workspace, "I already have a key"), `/login`, `/logout`, cookie `ck` (HttpOnly; Secure; SameSite=Lax; 1 year).
Demo key `demo-chaser-reviewer-2026-key-0001` seeded by `seed/demo.sql` with 3 invoices in different states.
`/app`: stat cards (Outstanding, Overdue, Paid this month), Connect-to-Claude card, invoice table, auto-refresh every 8 s, empty state.
`/app/invoices/:number`: edit everything, Save, Send invoice, Send next reminder now, Mark paid, Cancel, timeline (simulated emails expandable),
draft banner "Drafted by Claude. Review and press Send." Inline success/error, never alert().
`/i/:publicId`: clean invoice, status ribbon, UPI QR + "Pay with UPI app", "I've paid" claim, Download PDF (print CSS), view tracking
excluding owner and bots, drafts 404, noindex everywhere.

## Reminders and email
Hourly cron: pending reminders with send_on ≤ today (IST) on sent invoices with a client email; ≤ 50 per run; never send twice
(claim with `WHERE status='pending'`). Template placeholders {{client_name}} {{amount}} {{due_date}} {{invoice_number}} {{pay_link}},
HTML-escaped, newlines → <br>, footer with pay button and "Sent via Chaser on behalf of <sender>". Defaults when Claude gives none:
-2 friendly, +3 polite, +10 firm. Reminders already in the past when the invoice is sent are skipped, not burst-sent.

## Quality rules
Integer paise math; dates via `services/dates.ts`; parameterised SQL only; friendly 404/500; never log tokens; HttpOnly cookie;
`Cache-Control: no-store` on /app, /api, /mcp; no "AI-powered" copy ("works with your Claude").

## Pitch numbers
Cost ≈ ₹2–10 per customer/month (Workers + D1 free tiers, email is the main cost; AI cost ₹0). Price ₹499/month or ₹4,999/year;
free tier 3 active invoices. Year 1: 1,000 paying users, UPI collection, WhatsApp reminders. Year 3: Tally/Zoho integrations,
team plans, financing on overdue invoices.
