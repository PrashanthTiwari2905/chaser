// Public marketing page, workspace creation, and key login.
import { page, escape, LOGO } from "./layout";

const EXAMPLE = "Invoice Acme Corp ₹85,000 for April design work, due in 15 days. Remind them politely, firmer after a week.";

const STYLE = `<style>
.hero{padding:56px 0 24px;display:grid;grid-template-columns:1.1fr .9fr;gap:40px;align-items:center}
.hero h1{font-size:44px;letter-spacing:-.025em;line-height:1.08}
.hero .lede{font-size:18px;color:var(--muted);margin-top:16px;max-width:520px}
.eyebrow{display:inline-flex;gap:8px;align-items:center;font-size:13px;font-weight:600;color:var(--accent);background:var(--accent-soft);padding:4px 11px;border-radius:999px;margin-bottom:18px}
.demo{position:relative}
.bubble{background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:14px 16px;box-shadow:var(--shadow);font-size:14px}
.bubble .who{font-size:12px;font-weight:700;color:var(--faint);text-transform:uppercase;letter-spacing:.05em;margin-bottom:6px}
.arrow{text-align:center;color:var(--faint);font-size:13px;padding:8px 0}
.mini{display:flex;justify-content:space-between;align-items:center;gap:8px}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:40px}
.step .n{width:28px;height:28px;border-radius:8px;background:var(--accent-soft);color:var(--accent);font-weight:700;display:grid;place-items:center;margin-bottom:10px}
.split{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:16px}
.split ul{margin:10px 0 0;padding-left:18px;color:var(--muted)}.split li+li{margin-top:5px}
.forms{display:grid;grid-template-columns:1.3fr 1fr;gap:16px;margin-top:40px}
.price{font-size:30px;font-weight:700;letter-spacing:-.02em}
@media (max-width:820px){.hero,.steps,.split,.forms{grid-template-columns:1fr}.hero{padding-top:32px}.hero h1{font-size:34px}}
</style>`;

export function landingPage(opts: { error?: string; values?: Record<string, string> } = {}): string {
  const v = opts.values ?? {};
  const body = `
<header class="topbar"><div class="wrap"><a class="brand" href="/">${LOGO}Chaser</a><nav class="nav"><a href="/login">Log in</a><a href="/demo" class="btn btn-sm btn-primary" style="color:var(--accent-ink)">Try the demo</a></nav></div></header>
<main><div class="wrap">
<section class="hero">
  <div>
    <span class="eyebrow">Works with your Claude</span>
    <h1>Get paid without the awkward follow-ups.</h1>
    <p class="lede">Tell your Claude who owes you. Chaser turns it into a proper invoice, hosts a UPI pay page, and sends polite-then-firm reminders on schedule until the money lands.</p>
    <div class="row" style="margin-top:26px"><a class="btn btn-primary" href="#start">Create your workspace</a><a class="btn" href="/demo">Open the live demo</a></div>
    <p class="faint small" style="margin-top:14px">Free for 3 active invoices · No card · No AI keys, ever</p>
  </div>
  <div class="demo" aria-label="How it works">
    <div class="bubble"><div class="who">You, in Claude</div>${escape(EXAMPLE)}</div>
    <div class="arrow">↓ Claude writes the invoice and three reminder emails</div>
    <div class="bubble"><div class="who">Chaser · draft</div><div class="mini"><span><b>INV-0007</b> · Acme Corp</span><b class="num">₹85,000</b></div>
      <div class="mini small muted" style="margin-top:6px"><span>3 reminders: friendly → polite → firm</span><span class="chip chip-draft">Draft</span></div></div>
    <div class="arrow">↓ You review, tweak a word, press Send</div>
    <div class="bubble"><div class="mini"><span><b>Acme opened it</b> · 2 views</span><span class="chip chip-paid">Paid</span></div>
      <div class="small muted" style="margin-top:6px">Reminders stop the moment you're paid.</div></div>
  </div>
</section>

<section class="steps">
  <div class="card pad step"><div class="n">1</div><h3>Ask Claude</h3><p class="muted small" style="margin-top:6px">"Invoice Acme ₹85,000, due in 15 days." Claude writes the line items and the reminder emails in your voice.</p></div>
  <div class="card pad step"><div class="n">2</div><h3>Review and send</h3><p class="muted small" style="margin-top:6px">It lands in Chaser as a draft. Edit anything. Only you can press Send. Claude can never email your clients.</p></div>
  <div class="card pad step"><div class="n">3</div><h3>Chaser chases</h3><p class="muted small" style="margin-top:6px">A live pay page with UPI QR, view tracking, and reminders on day −2, +3 and +10, long after the chat has ended.</p></div>
</section>

<section class="split">
  <div class="card pad"><h3>Claude does</h3><ul><li>Understands "firmer after a week"</li><li>Writes the invoice lines</li><li>Writes each reminder in your voice</li><li>Answers "has Acme paid yet?"</li></ul></div>
  <div class="card pad"><h3>Chaser does</h3><ul><li>Hosts the invoice and UPI pay page 24/7</li><li>Emails reminders on schedule, never twice</li><li>Knows when your client opened it</li><li>Stops chasing the moment you're paid</li></ul></div>
</section>

<section class="forms" id="start">
  <form class="card pad" method="post" action="/workspaces">
    <h2>Create your workspace</h2><p class="muted small" style="margin:6px 0 18px">You'll get a private key that logs you in and connects your Claude.</p>
    ${opts.error ? `<div class="banner banner-warn" role="alert" style="margin-bottom:14px">${escape(opts.error)}</div>` : ""}
    <div class="field"><label for="name">Business or your name</label><input id="name" name="name" required maxlength="120" placeholder="Riya Sharma Design" value="${escape(v.name)}"></div>
    <div class="field"><label for="email">Your email</label><input id="email" name="email" type="email" required maxlength="254" placeholder="you@studio.in" value="${escape(v.email)}"></div>
    <div class="field"><label for="upi">UPI id <span class="faint">(optional, for the pay QR)</span></label><input id="upi" name="upi_id" maxlength="120" placeholder="name@okhdfc" value="${escape(v.upi_id)}" autocapitalize="off"></div>
    <button class="btn btn-primary btn-block" style="margin-top:18px" type="submit">Create workspace</button>
  </form>
  <div class="stack">
    <div class="card pad"><h2>Already have a key?</h2><p class="muted small" style="margin:6px 0 14px">Paste your workspace key to log in.</p><a class="btn btn-block" href="/login">Log in with key</a></div>
    <div class="card pad"><div class="muted small">Pricing</div><div class="price" style="margin-top:4px">₹499<span class="muted" style="font-size:15px;font-weight:500">/month</span></div>
      <p class="muted small" style="margin-top:6px">or ₹4,999/year. Unlimited invoices and reminders. Your Claude plan covers the writing, so we don't charge you for AI.</p></div>
  </div>
</section>
</div></main>
<footer class="site"><div class="wrap row between"><span>Chaser · Claude writes, Chaser chases.</span><span>No AI inside this app. It works with the Claude you already pay for.</span></div></footer>`;
  return page({ title: "Chaser · Get paid without the awkward follow-ups", body, bare: true, head: STYLE });
}

export function loginPage(error?: string): string {
  return page({
    title: "Log in · Chaser",
    bare: true,
    body: `<main><div class="wrap" style="max-width:440px;padding-top:56px">
<a class="brand" href="/" style="margin-bottom:24px">${LOGO}Chaser</a>
<form class="card pad" method="post" action="/login">
  <h1 style="font-size:22px">Log in</h1><p class="muted small" style="margin:6px 0 18px">Paste your workspace key, or your full Claude connector URL.</p>
  ${error ? `<div class="banner banner-warn" role="alert" style="margin-bottom:14px">${escape(error)}</div>` : ""}
  <div class="field"><label for="key">Workspace key</label><input id="key" name="key" required autocomplete="off" autocapitalize="off" spellcheck="false" class="mono" placeholder="demo-chaser-reviewer-2026-key-0001"></div>
  <button class="btn btn-primary btn-block" style="margin-top:16px" type="submit">Log in</button>
</form>
<div class="banner banner-info" style="margin-top:16px"><div><b>Reviewing Chaser?</b> Use the demo key <span class="kbd">demo-chaser-reviewer-2026-key-0001</span> or just <a href="/demo">open the demo</a>.</div></div>
<p class="center small" style="margin-top:18px"><a href="/#start">Create a new workspace</a></p>
</div></main>`,
  });
}
