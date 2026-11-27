// /privacy and /terms: required by Google before an app using Gmail scopes can be published.
import { page, escape, wordmark } from "./layout";

const STYLE = `<style>
.legal{max-width:680px;padding:40px 0 80px}
.legal h1{margin-top:44px;font-size:40px}
.legal h2{font-size:22px;margin:36px 0 10px}
.legal p,.legal li{color:var(--muted);line-height:1.7}
.legal p+p{margin-top:12px}
.legal ul{padding-left:20px;margin:10px 0 0}.legal li+li{margin-top:6px}
.legal b{color:var(--text);font-weight:500}
</style>`;

const contactLine = (contact: string) =>
  contact
    ? `email <a href="mailto:${escape(contact)}">${escape(contact)}</a>`
    : "use the support email shown on Google's sign-in screen for Chaser";

function shell(title: string, updated: string, inner: string): string {
  return page({
    title: `${title} · Chaser`,
    bare: true,
    head: STYLE,
    index: true,
    body: `<main style="padding:0"><div class="wrap legal">${wordmark("/")}<h1>${title}</h1><p class="faint small" style="margin-top:10px">Last updated ${updated}</p>${inner}
<p style="margin-top:40px"><a href="/">Back to Chaser</a></p></div></main>`,
  });
}

export function privacyPage(contact: string): string {
  return shell(
    "Privacy policy",
    "28 November 2026",
    `
<p style="margin-top:24px">Chaser helps freelancers and small businesses send invoices and payment reminders. This page explains what we store, why, and what we do with access to your Google account.</p>

<h2>What we store</h2>
<ul>
<li><b>Your workspace:</b> your business name, the name clients see, your email address and, if you add it, your UPI id.</li>
<li><b>Your invoices:</b> client names and email addresses, line items, amounts, dates, notes and the reminder emails you approve.</li>
<li><b>Activity:</b> when an invoice was sent, when a reminder went out, and when a client opened the pay page (a count and a time, nothing that identifies the visitor).</li>
</ul>

<h2>Google sign-in and Gmail</h2>
<p>If you choose <b>Continue with Google</b>, we receive your Google account id, name and verified email address so we can log you in.</p>
<p>If you also allow <b>Send email on your behalf</b> (the <span class="kbd">gmail.send</span> permission), Chaser uses it for one thing only: sending the invoice and reminder emails for invoices you have sent yourself, to the client email on that invoice. Chaser cannot read, search, delete or change anything in your mailbox, and never sends anything you haven't approved.</p>
<p>The access token Google gives us is encrypted before it is stored. You can disconnect Gmail at any time in Chaser's Settings, which also revokes the access at Google, or remove Chaser from your Google account's security settings.</p>
<p><b>Chaser's use and transfer to any other app of information received from Google APIs will adhere to the <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener">Google API Services User Data Policy</a>, including the Limited Use requirements.</b> We do not use Google user data for advertising, we do not sell it, we do not let people read it, and we do not use it to train AI or machine-learning models.</p>

<h2>Claude</h2>
<p>Chaser has no AI inside it. If you connect Chaser to your own Claude account, Claude can create and read invoices in your workspace through the connector address you gave it. Claude cannot send emails through Chaser.</p>

<h2>Sharing</h2>
<p>We don't sell or share your data. It is processed only by the services Chaser runs on: Cloudflare (hosting and database) and, if you connect it, Google (sending through your Gmail). Your client sees the invoice and pay page you send them, and nothing else.</p>

<h2>Cookies</h2>
<p>One cookie keeps you logged in, and a short-lived one protects the Google sign-in step. No tracking or advertising cookies.</p>

<h2>Deleting your data</h2>
<p>To delete your workspace and everything in it, ${contactLine(contact)}. We delete it within 30 days. Disconnecting Gmail in Settings deletes the stored Google token immediately.</p>
`,
  );
}

export function termsPage(contact: string): string {
  return shell(
    "Terms of service",
    "28 November 2026",
    `
<p style="margin-top:24px">By using Chaser you agree to these terms. They are short on purpose.</p>
<h2>Your account</h2>
<p>Keep your workspace key and connector address private. Anyone who has them can create drafts in your workspace. You are responsible for what is sent from your workspace.</p>
<h2>Sending email</h2>
<p>Only send invoices and reminders to people you have actually done business with. Don't use Chaser for spam, harassment or anything illegal. We may suspend workspaces that do.</p>
<h2>Your invoices</h2>
<p>Chaser stores and delivers what you write. It doesn't check that amounts, tax details or payment terms are correct, and it isn't a party to any agreement between you and your client. Payments go straight from your client to your UPI id; Chaser never handles money.</p>
<h2>Availability</h2>
<p>Chaser is provided as is. We work to keep it running and to send every reminder on time, but we can't promise it will never be unavailable or that every email will be delivered.</p>
<h2>Changes and contact</h2>
<p>We may update these terms and will change the date above when we do. For questions, ${contactLine(contact)}.</p>
`,
  );
}
