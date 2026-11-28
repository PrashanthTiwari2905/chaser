// /app dashboard: stats, Connect-to-Claude card, live invoice table (auto-refresh every 8s).
import type { Workspace } from "../env";
import type { InvoiceSummary } from "../services/invoices";
import { formatINR } from "../services/money";
import { fmtDate, todayIST, daysBetween } from "../services/dates";
import { page, escape, jsonForScript } from "./layout";
import type { MsmeInfo } from "../services/msme";

/** Small line under the due date for MSME sellers: the legal date, or the interest once it has passed. */
function legalHint(r: InvoiceSummary, m: MsmeInfo | null): { text: string; late: boolean } | null {
  if (!m || r.status !== "sent") return null;
  if (m.late) return { text: `≈ ${formatINR(m.interestPaise)} interest`, late: true };
  return { text: m.daysLeft === 0 ? "legal date today" : `legal date ${m.daysLeft <= 14 ? `in ${m.daysLeft}d` : fmtDate(m.deadline).split(" ").slice(0, 2).join(" ")}`, late: false };
}

export const EXAMPLE_PROMPT =
  "Create an invoice for Acme Corp, ₹85,000 for April design work, due in 15 days, with three reminders that get firmer.";

const LABEL: Record<string, string> = { draft: "Draft", sent: "Sent", viewed: "Viewed", overdue: "Overdue", paid: "Paid", cancelled: "Cancelled" };

function dueHint(r: InvoiceSummary, today: string): string {
  if (r.status !== "sent") return "";
  const n = daysBetween(today, r.due_date);
  return n === 0 ? "due today" : n > 0 ? `in ${n}d` : `${-n}d late`;
}

/** Shape sent to the browser (formatted server-side so the client script stays tiny). */
export function rowsForClient(rows: InvoiceSummary[], msme: (r: InvoiceSummary) => MsmeInfo | null = () => null) {
  const today = todayIST();
  return rows.map((r) => ({
    legal: legalHint(r, msme(r)),
    number: r.number,
    client: r.client_name,
    title: r.title,
    total: formatINR(r.total_paise),
    due: fmtDate(r.due_date),
    dueHint: dueHint(r, today),
    status: r.display_status,
    label: LABEL[r.display_status],
    claimed: r.status === "sent" && !!r.client_claimed_paid_at,
    reminders: `${r.reminders_sent}/${r.reminders_total}`,
    remSent: r.reminders_sent,
    remTotal: r.reminders_total,
    views: r.view_count,
    bucket: r.display_status === "overdue" ? "overdue" : r.status,
  }));
}

export function statsForClient(s: Record<string, number>) {
  return {
    outstanding: formatINR(s.outstanding ?? 0),
    outstandingCount: s.outstanding_count ?? 0,
    overdue: formatINR(s.overdue ?? 0),
    overdueCount: s.overdue_count ?? 0,
    paidMonth: formatINR(s.paid_month ?? 0),
    paidMonthCount: s.paid_month_count ?? 0,
    drafts: s.drafts ?? 0,
    month: new Date(todayIST() + "T00:00:00Z").toLocaleString("en-IN", { month: "long", timeZone: "UTC" }),
  };
}

export function dashboardPage(ws: Workspace, mcpUrl: string, rows: InvoiceSummary[], stats: Record<string, number>, emailHint = false, msme: (r: InvoiceSummary) => MsmeInfo | null = () => null): string {
  const empty = rows.length === 0;
  const body = `
<div class="dash-head"><div><h1>Invoices</h1><p class="muted" style="margin-top:6px">Ask Claude for one. It lands here as a draft, and nothing is sent until you say so.</p></div>
<span class="live small faint" title="This page checks for new invoices every 8 seconds"><span class="live-dot"></span><span id="checked">Live</span></span></div>

${emailHint ? `<div class="banner banner-warn" style="margin-bottom:24px"><div style="flex:1"><b style="font-weight:500">Emails are in test mode.</b> <span class="muted">Connect your Gmail so invoices and reminders actually reach your clients.</span></div><a class="btn btn-sm" href="/app/settings#email">Connect Gmail</a></div>` : ""}
<section class="ledger-strip" id="stats" aria-label="Summary"></section>

<details class="connect" id="connect" ${empty ? "open" : ""}>
  <summary><span class="label">Claude connector</span><span class="muted small hide-sm">Paste this address into Claude once. After that, just ask.</span><span class="toggle small">How to connect</span></summary>
  <div class="connect-body">
    <div class="copy"><input id="mcp-url" readonly value="${escape(mcpUrl)}" onclick="this.select()" aria-label="Your connector URL"><button class="btn" type="button" data-copy="mcp-url">Copy</button></div>
    <p class="small faint" style="margin-top:6px">This address belongs to <b style="font-weight:500">${escape(ws.email)}</b> and never changes, so you add it to Claude only once. Signing in with a different email opens a different workspace with its own address. Treat it like a password: anyone with it can create drafts here.</p>
    <ol class="steps">
      <li>In Claude, open <b>Settings</b>, then <b>Connectors</b>, then <b>Add custom connector</b>.</li>
      <li>Name it <b>Chaser</b>, paste the address above, and save. No sign-in is needed.</li>
      <li>In a new chat, switch Chaser on from the tools menu and try: <i>“${escape(EXAMPLE_PROMPT)}”</i></li>
    </ol>
  </div>
</details>

<section class="list">
  <div class="tabs" role="tablist" id="tabs"></div>
  <div id="table"></div>
</section>
<style>
.dash-head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin-bottom:28px}
.live{display:inline-flex;align-items:center;gap:8px;font-family:var(--mono);font-size:12px;white-space:nowrap}
.live-dot{width:7px;height:7px;border-radius:50%;background:var(--ok);animation:blink 2.4s ease-in-out infinite}
@keyframes blink{50%{opacity:.25}}
.ledger-strip{display:grid;grid-template-columns:repeat(4,1fr);border-top:1px solid var(--text);border-bottom:1px solid var(--border)}
.fig{padding:18px 20px 20px;border-left:1px solid var(--border)}.fig:first-child{border-left:0;padding-left:0}
.fig .v{font-family:var(--serif);font-size:34px;line-height:1.05;letter-spacing:-.02em;margin-top:10px;font-variant-numeric:lining-nums tabular-nums}
.fig .s{font-size:13px;color:var(--muted);margin-top:6px}
.fig.bad .v{color:var(--danger)}.fig.good .v{color:var(--ok)}
.fig a{color:inherit}
.connect{margin-top:20px;border-bottom:1px solid var(--border)}
.connect summary{display:flex;gap:16px;align-items:center;padding:14px 0;cursor:pointer;list-style:none}
.connect summary::-webkit-details-marker{display:none}
.connect .toggle{margin-left:auto;text-decoration:underline;text-decoration-color:var(--border-strong);text-underline-offset:3px}
.connect[open] .toggle{visibility:hidden}
.connect-body{padding:0 0 20px;max-width:760px}
.steps{margin:16px 0 0;padding-left:20px;color:var(--muted);font-size:14px;line-height:1.8}.steps b{color:var(--text);font-weight:500}
.list{margin-top:32px}
.tabs{display:flex;gap:24px;border-bottom:1px solid var(--border-strong);overflow-x:auto}
.tab{border:0;background:transparent;font:inherit;font-size:14px;color:var(--muted);padding:10px 0;margin-bottom:-1px;border-bottom:2px solid transparent;cursor:pointer;white-space:nowrap}
.tab:hover{color:var(--text)}.tab.on{color:var(--text);border-bottom-color:var(--text);font-weight:500}
.tab .c{font-family:var(--mono);font-size:12px;color:var(--faint);margin-left:6px}
.list table th{border-bottom-color:var(--border)}
.list td:first-child,.list th:first-child{padding-left:0}.list td:last-child,.list th:last-child{padding-right:0}
tr.inv{cursor:pointer}tr.inv:hover td{background:color-mix(in srgb,var(--surface-2) 55%,transparent)}
tr.fresh td{animation:fresh 4s ease-out}@keyframes fresh{0%{background:var(--warn-soft)}100%{background:transparent}}
.inv-no{font-family:var(--mono);font-size:13px;text-decoration:none}
.newtag{font-family:var(--mono);font-size:10px;letter-spacing:.08em;color:var(--accent);margin-left:8px;border:1px solid currentColor;border-radius:3px;padding:0 4px}
.amt{font-variant-numeric:tabular-nums;font-weight:500;font-size:15px}
.late{color:var(--danger)}
.pips{display:inline-flex;gap:3px;vertical-align:middle;margin-right:8px}
.pips i{width:7px;height:7px;border-radius:50%;border:1.5px solid var(--border-strong)}.pips i.on{background:var(--text);border-color:var(--text)}
.emptybox{padding:56px 0 40px;max-width:640px}
.emptybox h2{font-size:30px;font-weight:400}
@media (max-width:860px){.ledger-strip{grid-template-columns:1fr 1fr}.fig:nth-child(3){border-left:0;padding-left:0}.fig:nth-child(n+3){border-top:1px solid var(--border)}}
@media (max-width:720px){.col-due,.col-rem{display:none}td,th{padding:12px 8px}.fig .v{font-size:26px}.dash-head{align-items:flex-start;flex-direction:column}}
</style>`;

  const script = `
var state={rows:${jsonForScript(rowsForClient(rows, msme))},stats:${jsonForScript(statsForClient(stats))},tab:'all',seen:null,fresh:{}};
var EXAMPLE=${jsonForScript(EXAMPLE_PROMPT)};
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function pl(n,w){return n+' '+w+(n===1?'':'s')}
var TABS=[['all','All'],['draft','Drafts'],['sent','Outstanding'],['overdue','Overdue'],['paid','Paid']];
function inTab(r,t){if(t==='all')return true;if(t==='sent')return r.bucket==='sent'||r.bucket==='overdue';return r.bucket===t}
function fig(cls,label,v,sub){return '<div class="fig'+(cls?' '+cls:'')+'"><div class="label">'+label+'</div><div class="v">'+v+'</div><div class="s">'+sub+'</div></div>'}
function renderStats(){var s=state.stats;document.getElementById('stats').innerHTML=
fig('','Outstanding',esc(s.outstanding),s.outstandingCount?pl(s.outstandingCount,'invoice')+' sent, not paid':'Nothing waiting')+
fig(s.overdueCount?'bad':'','Overdue',esc(s.overdue),s.overdueCount?pl(s.overdueCount,'invoice')+' past the due date':'Nobody is late')+
fig(s.paidMonthCount?'good':'','Paid in '+esc(s.month),esc(s.paidMonth),s.paidMonthCount?pl(s.paidMonthCount,'invoice')+' settled':'Nothing yet this month')+
fig('','Drafts',String(s.drafts),s.drafts?'<a href="#" data-tab="draft">Waiting for your review</a>':'All caught up')}
function renderTabs(){document.getElementById('tabs').innerHTML=TABS.map(function(t){var c=state.rows.filter(function(r){return inTab(r,t[0])}).length;
return '<button class="tab'+(state.tab===t[0]?' on':'')+'" role="tab" aria-selected="'+(state.tab===t[0])+'" data-tab="'+t[0]+'">'+t[1]+'<span class="c">'+c+'</span></button>'}).join('')}
function pips(r){if(!r.remTotal)return '<span class="faint">None</span>';var h='<span class="pips" aria-hidden="true">';for(var i=0;i<r.remTotal;i++)h+='<i class="'+(i<r.remSent?'on':'')+'"></i>';return h+'</span><span class="muted">'+r.remSent+' of '+r.remTotal+'</span>'}
function renderTable(){var rows=state.rows.filter(function(r){return inTab(r,state.tab)});var el=document.getElementById('table');
if(!state.rows.length){el.innerHTML='<div class="emptybox"><h2>No invoices yet.</h2><p class="muted" style="margin:10px 0 20px">Connect Chaser to Claude using the address above, then ask for one in plain words, like this:</p>'+
'<div class="copy"><input id="ex" readonly value="'+esc(EXAMPLE)+'"><button class="btn" data-copy="ex">Copy</button></div><p class="faint small" style="margin-top:14px">The draft shows up on this page a few seconds later. You don\\'t need to refresh.</p></div>';return}
if(!rows.length){el.innerHTML='<div class="emptybox muted">Nothing in this list.</div>';return}
el.innerHTML='<table><thead><tr><th>No.</th><th>Client</th><th class="col-due">Due</th><th>Status</th><th class="col-rem">Reminders</th><th class="right">Amount</th></tr></thead><tbody>'+
rows.map(function(r){var href='/app/invoices/'+encodeURIComponent(r.number);return '<tr class="inv'+(state.fresh[r.number]?' fresh':'')+'" data-href="'+href+'" tabindex="0">'+
'<td style="white-space:nowrap"><a href="'+href+'" class="inv-no">'+esc(r.number)+'</a>'+(state.fresh[r.number]?'<span class="newtag">NEW</span>':'')+'</td>'+
'<td><div style="font-weight:500">'+esc(r.client)+'</div><div class="faint small" style="max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(r.title)+'</div></td>'+
'<td class="col-due small"><div>'+esc(r.due)+'</div><div class="'+(r.status==='overdue'?'late':'faint')+'">'+esc(r.dueHint)+'</div>'+(r.legal?'<div class="'+(r.legal.late?'late':'faint')+'" title="MSME: legal pay-by date under the MSMED Act and Section 43B(h)">'+esc(r.legal.text)+'</div>':'')+'</td>'+
'<td><span class="chip chip-'+esc(r.status)+'">'+esc(r.label)+'</span>'+(r.claimed?' <span class="chip chip-claim" title="The client pressed I\\'ve paid on the pay page">Client says paid</span>':'')+(r.views&&r.status!=='paid'?'<div class="faint small" style="margin-top:4px">Opened '+pl(r.views,'time')+'</div>':'')+'</td>'+
'<td class="col-rem small">'+pips(r)+'</td>'+
'<td class="right amt">'+esc(r.total)+'</td></tr>'}).join('')+'</tbody></table>'}
function render(){renderStats();renderTabs();renderTable()}
function stamp(){var d=new Date();document.getElementById('checked').textContent='Live · '+d.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})}
document.addEventListener('click',function(e){var t=e.target.closest('[data-tab]');if(t){e.preventDefault();state.tab=t.getAttribute('data-tab');render();return}
var tr=e.target.closest('tr[data-href]');if(tr&&!e.target.closest('a'))location.href=tr.getAttribute('data-href')});
document.addEventListener('keydown',function(e){var tr=e.target.closest&&e.target.closest('tr[data-href]');if(tr&&e.key==='Enter')location.href=tr.getAttribute('data-href')});
state.seen={};state.rows.forEach(function(r){state.seen[r.number]=1});
function poll(){if(document.hidden)return;fetch('/api/invoices',{headers:{accept:'application/json'}}).then(function(r){if(r.status===401){location.href='/login';throw 0}return r.json()}).then(function(d){
var arrived=[];d.invoices.forEach(function(r){if(!state.seen[r.number]){state.seen[r.number]=1;state.fresh[r.number]=1;arrived.push(r)}});
state.rows=d.invoices;state.stats=d.stats;render();stamp();
if(arrived.length){flash(arrived.length===1?arrived[0].number+' for '+arrived[0].client+' just came in from Claude':arrived.length+' new invoices came in from Claude');var c=document.getElementById('connect');if(c)c.open=false;
setTimeout(function(){arrived.forEach(function(r){delete state.fresh[r.number]});renderTable()},12000)}}).catch(function(){})}
render();stamp();setInterval(poll,8000);document.addEventListener('visibilitychange',poll);`;

  return page({ title: "Invoices · Chaser", nav: "dashboard", wsName: ws.name, body, script });
}
