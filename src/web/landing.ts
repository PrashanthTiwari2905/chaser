// Public marketing page, workspace creation, and key login.
import { page, escape, wordmark, googleButton } from "./layout";
import { qrSvg } from "./publicPage";

const EXAMPLE = "Invoice Bluefin Labs ₹1,25,000 for the website redesign, due in 15 days. Remind them politely, firmer after a week.";

const STYLE = `<style>
.lp-top .wrap{height:68px}
.lp-top .nav a:not(.btn){padding:0;border:0}
.hero{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);gap:56px;align-items:center;padding:64px 0 72px}
.hero h1{font-size:68px;line-height:1.0;letter-spacing:-.03em;font-weight:400}
.hero h1 em{font-style:italic;color:var(--accent)}
.lede{font-size:19px;line-height:1.55;color:var(--muted);margin-top:22px;max-width:30em}
.hero .row{margin-top:30px}
.fine{margin-top:16px;font-size:13px;color:var(--faint)}
/* the invoice mock */
.desk{position:relative;padding:8px 8px 96px 0}
.sheet{background:var(--surface);border:1px solid var(--border);box-shadow:0 1px 0 var(--border),0 18px 40px -18px rgba(40,30,10,.25);padding:30px 32px 26px;transform:rotate(-1.2deg);position:relative;font-size:13px}
.sheet .top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
.sheet .inv{font-family:var(--serif);font-size:30px;letter-spacing:-.01em;line-height:1}
.sheet .meta{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin:22px 0 18px;padding:12px 0;border-top:1px solid var(--border);border-bottom:1px solid var(--border)}
.sheet .meta b{display:block;font-weight:500;margin-top:2px;font-size:13px}
.sheet table td{padding:7px 0;border-color:var(--border);font-size:13px}.sheet table td:last-child{text-align:right}
.sheet .tot{display:flex;justify-content:space-between;align-items:baseline;margin-top:6px;padding-top:10px;border-top:1px solid var(--text)}
.sheet .tot b{font-family:var(--serif);font-weight:500;font-size:26px;border-bottom:3px double var(--text);line-height:1.15}
.sheet .payrow{display:flex;gap:14px;align-items:center;margin-top:18px}
.sheet .payrow svg{width:64px;height:64px;border:1px solid var(--border)}
.sheet .stamp{color:var(--danger);font-size:14px;margin:0 auto 0 18px;align-self:center}
.note{position:absolute;right:-22px;bottom:-22px;width:300px;background:var(--surface);border:1px solid var(--border-strong);box-shadow:0 14px 30px -14px rgba(40,30,10,.3);padding:14px 16px;transform:rotate(1.6deg);font-size:13px}
.note .label{display:flex;justify-content:space-between}
.note .subj{font-family:var(--serif);font-size:17px;line-height:1.25;margin-top:8px}
.note p{color:var(--muted);margin-top:6px}
/* sections */
.sec{padding:72px 0;border-top:1px solid var(--border)}
.sec-head{display:grid;grid-template-columns:260px 1fr;gap:40px;align-items:start}
.sec-head h2{font-size:32px;font-weight:400;letter-spacing:-.02em}
.sec-head p{font-size:17px;color:var(--muted);max-width:34em}
/* schedule ruler */
.ruler{position:relative;margin-top:48px;height:150px}
.ruler .line{position:absolute;left:0;right:0;top:44px;border-top:1px solid var(--text)}
.ruler .tick{position:absolute;top:0;width:18%;padding-right:12px}
.ruler .tick .d{font-family:var(--mono);font-size:12px;color:var(--faint);height:30px}
.ruler .tick .pin{width:12px;height:12px;border-radius:50%;background:var(--bg);border:2px solid var(--text);margin-top:2px;position:relative;z-index:1}
.ruler .tick.due .pin{background:var(--text)}
.ruler .tick.paid .pin{background:var(--ok);border-color:var(--ok)}
.ruler .tick .what{margin-top:16px;padding-left:1px}
.ruler .tick .tone{font-family:var(--mono);font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.ruler .tick .s{font-family:var(--serif);font-size:18px;line-height:1.25;margin-top:5px;font-style:italic}
.ruler .tick.firm .tone{color:var(--danger)}
/* who does what */
.ledger{margin-top:40px;border-top:1px solid var(--text)}
.ledger .r{display:grid;grid-template-columns:260px 1fr 1fr;gap:40px;padding:16px 0;border-bottom:1px solid var(--border)}
.ledger .r.h{font-family:var(--mono);font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--faint);padding:10px 0}
.ledger .r div:first-child{color:var(--muted)}
.rule-callout{margin-top:36px;font-family:var(--serif);font-size:26px;line-height:1.3;max-width:26em;letter-spacing:-.01em}
.rule-callout em{color:var(--accent)}
/* start */
.start{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:56px;margin-top:40px;align-items:start}
.price{font-family:var(--serif);font-size:48px;letter-spacing:-.02em;line-height:1}
.price small{font-family:var(--sans);font-size:15px;color:var(--muted);letter-spacing:0}
.nokey{margin-top:22px;padding-top:18px;border-top:1px solid var(--border)}.nokey summary{cursor:pointer;font-size:14px;color:var(--muted);text-decoration:underline;text-decoration-color:var(--border-strong);text-underline-offset:3px}.nokey[open] summary{color:var(--text)}
.aside-list{margin:18px 0 0;padding:0;list-style:none;border-top:1px solid var(--border)}
.aside-list li{padding:10px 0;border-bottom:1px solid var(--border);color:var(--muted);font-size:14px;display:flex;gap:10px}
.aside-list li::before{content:"✓";color:var(--ok);font-weight:600}
@media (max-width:980px){.hero{grid-template-columns:1fr;gap:40px;padding-top:40px}.hero h1{font-size:52px}.note{right:-6px}.sec-head,.start{grid-template-columns:1fr;gap:16px}
.ledger .r{grid-template-columns:1fr 1fr;gap:20px}.ledger .r div:first-child{grid-column:1/-1}.ledger .r.h div:first-child{display:none}
.ruler{height:auto;margin-top:32px}.ruler .line{left:5px;right:auto;top:0;bottom:0;border-top:0;border-left:1px solid var(--text)}
.ruler .tick{position:relative;left:0!important;transform:none;width:auto;display:grid;grid-template-columns:12px 1fr;column-gap:18px;padding-bottom:26px}
.ruler .tick .pin{grid-row:1/3;grid-column:1;margin-top:4px}.ruler .tick .d{height:auto;grid-column:2}.ruler .tick .what{grid-column:2;margin-top:2px}}
@media (max-width:560px){.hero h1{font-size:42px}.sheet{padding:22px 20px}.sheet .meta{grid-template-columns:1fr 1fr}.note{position:relative;left:0;right:0;bottom:0;width:auto;margin:-18px 10px 0}.desk{padding-bottom:0}}
</style>`;

const TICKS = [
  { at: 0, d: "10 Dec", cls: "", tone: "Friendly", s: "Quick heads-up: INV-0002 is due on Friday" },
  { at: 20, d: "12 Dec", cls: "due", tone: "Due date", s: "Invoice sent on 27 Nov. Pay page live." },
  { at: 42, d: "15 Dec", cls: "", tone: "Polite", s: "Following up on INV-0002" },
  { at: 66, d: "22 Dec", cls: "firm", tone: "Firm", s: "INV-0002 is now ten days overdue" },
  { at: 84, d: "Whenever", cls: "paid", tone: "Paid", s: "Every reminder still pending is cancelled." },
];

function keyForm(v: Record<string, string>): string {
  return `<form method="post" action="/workspaces">
      <div class="field"><label for="name">Business or your name</label><input id="name" name="name" required maxlength="120" placeholder="Riya Sharma Design" value="${escape(v.name)}"></div>
      <div class="field"><label for="email">Email <span class="faint">(client replies come here)</span></label><input id="email" name="email" type="email" required maxlength="254" placeholder="you@studio.in" value="${escape(v.email)}"></div>
      <div class="field"><label for="upi">UPI id <span class="faint">(optional, adds a QR to every invoice)</span></label><input id="upi" name="upi_id" maxlength="120" placeholder="name@okhdfc" value="${escape(v.upi_id)}" autocapitalize="off"></div>
      <button class="btn btn-primary btn-block" style="margin-top:24px;height:44px" type="submit">Create workspace</button>
    </form>`;
}

export function landingPage(opts: { error?: string; values?: Record<string, string>; google?: boolean; siteVerification?: string } = {}): string {
  const v = opts.values ?? {};
  const qr = qrSvg("upi://pay?pa=chaser-demo@upi&pn=Riya%20Sharma%20Design&am=125000.00&cu=INR&tn=INV-0002", 64);
  const body = `
<header class="topbar lp-top"><div class="wrap">${wordmark("/")}
<nav class="nav"><a href="#how" class="hide-sm">How it works</a><a href="#start" class="hide-sm">Pricing</a><a href="/login">Log in</a><a href="/demo" class="btn btn-sm btn-primary" style="color:var(--ink-btn-text)">Open the demo</a></nav></div></header>
<main style="padding:0"><div class="wrap">

<section class="hero">
  <div>
    <p class="label">Works with your Claude · Built for India</p>
    <h1 style="margin-top:20px">Invoices that chase <em>themselves.</em></h1>
    <p class="lede">Tell Claude who owes you and what for. Chaser turns it into a proper invoice with a UPI pay page, then sends the follow-ups on schedule until the money lands. Nothing goes out until you press Send.</p>
    <div class="row">${opts.google ? `<div style="width:260px">${googleButton("/auth/google")}</div>` : `<a class="btn btn-primary" href="#start">Start free</a>`}<a class="btn" href="/demo" style="height:44px">Look around the demo</a></div>
    <p class="fine">Free for 3 open invoices. No card needed. No AI bill on top.</p>
  </div>

  <div class="desk" aria-hidden="true">
    <div class="sheet">
      <div class="top"><div><div class="label">Invoice</div><div class="inv" style="margin-top:6px">INV-0002</div></div>
      <div style="text-align:right"><b style="font-weight:500">Riya Sharma Design</b><div class="faint">riya@studio.in</div></div></div>
      <div class="meta"><div><span class="label">Billed to</span><b>Bluefin Labs</b></div><div><span class="label">Issued</span><b>27 Nov 2026</b></div><div><span class="label">Due</span><b>12 Dec 2026</b></div></div>
      <table><tbody><tr><td>Website redesign, phase 1</td><td class="num">₹1,00,000</td></tr><tr><td>Design system handover</td><td class="num">₹25,000</td></tr></tbody></table>
      <div class="tot"><span class="muted">Total due</span><span class="stamp">Overdue</span><b class="num">₹1,25,000</b></div>
      <div class="payrow">${qr}<div class="small muted">Scan with GPay, PhonePe or any UPI app.<br><span class="mono">chaser-demo@upi</span></div></div>
    </div>
    <div class="note"><div class="label"><span>Reminder 3 of 3 · Firm</span><span>22 Dec</span></div>
      <div class="subj">INV-0002 is now ten days overdue</div>
      <p>Hi Bluefin team, this is still open. Could you arrange payment this week, or tell me when to expect it?</p></div>
  </div>
</section>

<section class="sec" id="how">
  <div class="sec-head"><h2>One invoice, start to finish</h2>
  <p>You write one sentence to Claude: <i>“${escape(EXAMPLE)}”</i> Here is everything that happens after you press Send.</p></div>
  <div class="ruler"><div class="line"></div>
  ${TICKS.map((t) => `<div class="tick ${t.cls}" style="left:${t.at}%"><div class="d">${t.d}</div><div class="pin"></div><div class="what"><div class="tone">${t.tone}</div><div class="s">${t.s}</div></div></div>`).join("")}
  </div>
</section>

<section class="sec">
  <div class="sec-head"><h2>Who does what</h2><p>Claude is good with words. Chaser is good at remembering. Neither of them gets to email your clients without you.</p></div>
  <div class="ledger">
    <div class="r h"><div></div><div>Claude, in your chat</div><div>Chaser, this app</div></div>
    <div class="r"><div>Writing</div><div>Turns “firmer after a week” into three reminder emails in your voice</div><div>Fills in the amount, due date and pay link on the day each one goes out</div></div>
    <div class="r"><div>Keeping track</div><div>Answers “has Bluefin paid yet?” from live data</div><div>Knows when the client opened the invoice, and how many times</div></div>
    <div class="r"><div>Getting paid</div><div>Marks an invoice paid when you tell it to</div><div>Hosts the UPI pay page and stops every reminder the moment it is paid</div></div>
    <div class="r"><div>Sending</div><div>Never. It can only draft.</div><div>Only when you press Send, then only on schedule, and never twice</div></div>
  </div>
  <p class="rule-callout">Claude drafts. <em>You</em> decide what reaches your client.</p>
</section>

<section class="sec" id="start">
  <div class="sec-head"><h2>Start chasing</h2><p>You get a private workspace key. It logs you in here, and it is also the address you give Claude.</p></div>
  <div class="start">
    <div class="card pad" style="padding:28px">
      ${opts.error ? `<div class="banner banner-warn" role="alert" style="margin-bottom:18px">${escape(opts.error)}</div>` : ""}
      ${opts.google
        ? `${googleButton("/auth/google", "Sign up with Google")}<p class="small faint" style="margin-top:12px">Google confirms your email, and there's no password to remember. Once you're in, you can connect Gmail so invoices go out from your own address.</p><p class="small" style="margin-top:14px"><a href="/login">Use your email instead</a></p>`
        : keyForm(v)}
      <p class="small faint" style="margin-top:16px">Already have an account? <a href="/login">Log in</a>.</p>
    </div>
    <div>
      <p class="label">Pricing</p>
      <p class="price" style="margin-top:12px">₹499 <small>a month</small></p>
      <p class="muted" style="margin-top:8px">or ₹4,999 a year. The first 3 open invoices are free.</p>
      <ul class="aside-list"><li>Unlimited invoices and reminders</li><li>UPI QR and pay page on every invoice</li><li>Emails sent from you, replies go to you</li><li>Your Claude plan does the writing, so there's no AI charge here</li></ul>
    </div>
  </div>
</section>
</div></main>
<footer class="site"><div class="wrap row between"><span>Chaser. For people who would rather not send the third reminder themselves.</span><span>No AI runs inside Chaser. It works with the Claude you already have. · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></span></div></footer>`;
  const verify = opts.siteVerification ? `<meta name="google-site-verification" content="${escape(opts.siteVerification)}">` : "";
  return page({ title: "Chaser · Invoices that chase themselves", body, bare: true, head: verify + STYLE, index: true });
}

export interface LoginOpts {
  google: boolean;
  codes: boolean; // email login codes can be delivered
  email?: string;
  keyOpen?: boolean; // show the workspace-key form expanded (after a key error)
}

const LOGIN_STYLE = `<style>.keyl{margin-top:26px}.keyl summary{cursor:pointer;font-size:13px;color:var(--muted);text-decoration:underline;text-decoration-color:var(--border-strong);text-underline-offset:3px}
.code-in{font-family:var(--mono);font-size:28px;letter-spacing:.5em;text-align:center;height:60px;padding-left:.5em}</style>`;

function authShell(title: string, inner: string): string {
  return page({
    title: `${title} · Chaser`,
    bare: true,
    head: LOGIN_STYLE,
    body: `<main><div class="wrap" style="max-width:460px;padding-top:40px">
${wordmark("/")}
${inner}
<hr class="rule" style="margin:32px 0 20px">
<p class="small muted"><b style="color:var(--text);font-weight:500">Reviewing Chaser?</b> <a href="/demo">Open the demo workspace</a>. No sign-up needed, and it never sends real email.</p>
<p class="small faint" style="margin-top:28px"><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>
</div></main>`,
  });
}

export function loginPage(error: string | undefined, o: LoginOpts): string {
  const keyForm = `<form method="post" action="/login" style="margin-top:12px">
  <label for="key">Workspace key</label><input id="key" name="key" required autocomplete="off" autocapitalize="off" spellcheck="false" class="mono" style="font-size:14px" placeholder="Paste your key or connector URL">
  <button class="btn btn-block" style="margin-top:12px" type="submit">Log in with key</button></form>`;
  const codeForm = `<form method="post" action="/login/code">
  <label for="em">Email</label><input id="em" name="email" type="email" required autocomplete="email" placeholder="you@gmail.com" value="${escape(o.email)}">
  <button class="btn btn-primary btn-block" style="margin-top:12px;height:44px" type="submit">Email me a login code</button></form>`;
  const primary = o.google || o.codes;
  return authShell(
    "Log in",
    `<h1 style="margin-top:44px">Log in or sign up.</h1>
<p class="muted" style="margin:8px 0 26px">${o.google && o.codes ? "Use Google, or get a one-time code by email. No passwords." : o.google ? "Use your Google account. No passwords." : o.codes ? "We'll email you a one-time code. No passwords." : "Paste your workspace key."}</p>
${error ? `<div class="banner banner-warn" role="alert" style="margin-bottom:16px">${escape(error)}</div>` : ""}
${o.google ? googleButton("/auth/google") : ""}
${o.google && o.codes ? `<div class="or">or</div>` : ""}
${o.codes ? codeForm : ""}
${primary ? `<details class="keyl"${o.keyOpen ? " open" : ""}><summary>Log in with a workspace key</summary>${keyForm}</details>` : keyForm}`,
  );
}

export function codePage(email: string, error?: string): string {
  return authShell(
    "Enter your code",
    `<h1 style="margin-top:44px">Check your email.</h1>
<p class="muted" style="margin:8px 0 26px">We sent a 6-digit code to <b style="color:var(--text);font-weight:500">${escape(email)}</b>. It expires in 10 minutes. Check Spam if you don't see it.</p>
${error ? `<div class="banner banner-warn" role="alert" style="margin-bottom:16px">${escape(error)}</div>` : ""}
<form method="post" action="/login/verify">
  <input type="hidden" name="email" value="${escape(email)}">
  <label for="code">Login code</label><input id="code" class="code-in" name="code" required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" autofocus placeholder="······">
  <button class="btn btn-primary btn-block" style="margin-top:14px;height:44px" type="submit">Log in</button>
</form>
<form method="post" action="/login/code" style="margin-top:14px"><input type="hidden" name="email" value="${escape(email)}">
<p class="small muted">Didn't get it? <button class="link-btn" type="submit">Send a new code</button> or <a href="/login">use a different email</a>.</p></form>`,
  );
}
