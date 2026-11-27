// /app dashboard: stats, Connect-to-Claude card, live invoice table (auto-refresh every 8s).
import type { Workspace } from "../env";
import type { InvoiceSummary } from "../services/invoices";
import { formatINR } from "../services/money";
import { fmtDate, todayIST, daysBetween } from "../services/dates";
import { page, escape, jsonForScript } from "./layout";

export const EXAMPLE_PROMPT =
  "Create an invoice for Acme Corp, ₹85,000 for April design work, due in 15 days, with three reminders that get firmer.";

const LABEL: Record<string, string> = { draft: "Draft", sent: "Sent", viewed: "Viewed", overdue: "Overdue", paid: "Paid", cancelled: "Cancelled" };

function dueHint(r: InvoiceSummary, today: string): string {
  if (r.status !== "sent") return "";
  const n = daysBetween(today, r.due_date);
  return n === 0 ? "due today" : n > 0 ? `in ${n}d` : `${-n}d late`;
}

/** Shape sent to the browser (formatted server-side so the client script stays tiny). */
export function rowsForClient(rows: InvoiceSummary[]) {
  const today = todayIST();
  return rows.map((r) => ({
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
  };
}

export function dashboardPage(ws: Workspace, mcpUrl: string, rows: InvoiceSummary[], stats: Record<string, number>): string {
  const empty = rows.length === 0;
  const body = `
<div class="row between" style="margin-bottom:20px"><div><h1>Invoices</h1><p class="muted" style="margin-top:4px">Ask Claude to create one. It appears here as a draft for you to review.</p></div>
<span class="small faint row" style="gap:6px" title="This page checks for new invoices every 8 seconds"><span class="live-dot"></span>Live</span></div>

<section class="grid3" id="stats" aria-label="Summary"></section>

<details class="card pad" id="connect" style="margin-top:16px" ${empty ? "open" : ""}>
  <summary class="row between" style="cursor:pointer;list-style:none"><span class="row" style="gap:10px"><b>Connect to Claude</b><span class="muted small hide-sm">Your Claude writes the invoices. Chaser does the chasing.</span></span><span class="small muted">Show</span></summary>
  <div style="margin-top:16px" class="stack">
    <div><label for="mcp-url">Your connector URL <span class="faint">(keep it private: it works like a password)</span></label>
    <div class="copy"><input id="mcp-url" readonly value="${escape(mcpUrl)}" onclick="this.select()"><button class="btn" type="button" data-copy="mcp-url">Copy</button></div></div>
    <ol class="muted small" style="margin:0;padding-left:20px;line-height:1.8">
      <li>In Claude, open <b>Settings → Connectors</b> and choose <b>Add custom connector</b>.</li>
      <li>Name it <b>Chaser</b>, paste the URL above, and click <b>Add</b>.</li>
      <li>In a new chat, turn on Chaser in the tools menu and ask: <i>"${escape(EXAMPLE_PROMPT)}"</i></li>
    </ol>
  </div>
</details>

<section class="card" style="margin-top:16px;overflow:hidden">
  <div class="row between pad" style="padding:12px 14px;border-bottom:1px solid var(--border)">
    <div class="tabs" role="tablist" id="tabs"></div>
  </div>
  <div id="table"></div>
</section>
<style>
.live-dot{width:8px;height:8px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 0 var(--accent);animation:pulse 2s infinite}
@keyframes pulse{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--accent) 60%,transparent)}70%{box-shadow:0 0 0 8px transparent}100%{box-shadow:0 0 0 0 transparent}}
details summary::-webkit-details-marker{display:none}details[open] summary .small:last-child{visibility:hidden}
.stat .v{font-size:26px;font-weight:700;letter-spacing:-.02em;margin-top:4px}
.tabs{display:flex;gap:4px;flex-wrap:wrap}.tab{border:0;background:transparent;font:inherit;font-size:14px;font-weight:600;color:var(--muted);padding:6px 11px;border-radius:8px;cursor:pointer}
.tab.on{background:var(--surface-2);color:var(--text)}.tab .c{color:var(--faint);font-weight:500;margin-left:4px}
tr.inv{cursor:pointer}tr.inv:hover td{background:var(--surface-2)}
tr.fresh td{animation:fresh 3s ease-out}@keyframes fresh{0%{background:var(--accent-soft)}100%{background:transparent}}
.newtag{font-size:11px;font-weight:700;color:var(--accent);margin-left:6px}
.emptybox{padding:44px 20px;text-align:center}
@media (max-width:720px){.col-due,.col-rem{display:none}td,th{padding:12px 10px}}
</style>`;

  const script = `
var state={rows:${jsonForScript(rowsForClient(rows))},stats:${jsonForScript(statsForClient(stats))},tab:'all',seen:null,fresh:{}};
var EXAMPLE=${jsonForScript(EXAMPLE_PROMPT)};
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
var TABS=[['all','All'],['draft','Drafts'],['sent','Outstanding'],['overdue','Overdue'],['paid','Paid']];
function inTab(r,t){if(t==='all')return true;if(t==='sent')return r.bucket==='sent'||r.bucket==='overdue';return r.bucket===t}
function renderStats(){var s=state.stats;document.getElementById('stats').innerHTML=
'<div class="card pad stat"><div class="muted small">Outstanding</div><div class="v num">'+esc(s.outstanding)+'</div><div class="faint small">'+s.outstandingCount+' sent, unpaid</div></div>'+
'<div class="card pad stat"><div class="muted small">Overdue</div><div class="v num" style="color:'+(s.overdueCount?'var(--danger)':'inherit')+'">'+esc(s.overdue)+'</div><div class="faint small">'+s.overdueCount+' invoice'+(s.overdueCount===1?'':'s')+' past due</div></div>'+
'<div class="card pad stat"><div class="muted small">Paid this month</div><div class="v num" style="color:var(--accent)">'+esc(s.paidMonth)+'</div><div class="faint small">'+s.paidMonthCount+' paid'+(s.drafts?' · '+s.drafts+' draft'+(s.drafts===1?'':'s')+' to review':'')+'</div></div>'}
function renderTabs(){document.getElementById('tabs').innerHTML=TABS.map(function(t){var c=state.rows.filter(function(r){return inTab(r,t[0])}).length;
return '<button class="tab'+(state.tab===t[0]?' on':'')+'" role="tab" aria-selected="'+(state.tab===t[0])+'" data-tab="'+t[0]+'">'+t[1]+'<span class="c">'+c+'</span></button>'}).join('')}
function renderTable(){var rows=state.rows.filter(function(r){return inTab(r,state.tab)});var el=document.getElementById('table');
if(!state.rows.length){el.innerHTML='<div class="emptybox"><h2>No invoices yet</h2><p class="muted" style="margin:8px auto 18px;max-width:460px">Connect Chaser to Claude (above), then say something like:</p>'+
'<div class="copy" style="max-width:640px;margin:0 auto"><input id="ex" readonly value="'+esc(EXAMPLE)+'"><button class="btn" data-copy="ex">Copy</button></div><p class="faint small" style="margin-top:14px">The draft shows up here within a few seconds.</p></div>';return}
if(!rows.length){el.innerHTML='<div class="emptybox muted">Nothing here.</div>';return}
el.innerHTML='<table><thead><tr><th>Invoice</th><th>Client</th><th class="right">Total</th><th class="col-due">Due</th><th>Status</th><th class="col-rem right">Reminders</th></tr></thead><tbody>'+
rows.map(function(r){return '<tr class="inv'+(state.fresh[r.number]?' fresh':'')+'" data-href="/app/invoices/'+encodeURIComponent(r.number)+'" tabindex="0">'+
'<td><a href="/app/invoices/'+encodeURIComponent(r.number)+'" class="mono" style="color:inherit;font-weight:600">'+esc(r.number)+'</a>'+(state.fresh[r.number]?'<span class="newtag">NEW</span>':'')+'</td>'+
'<td><div style="font-weight:500">'+esc(r.client)+'</div><div class="faint small" style="max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(r.title)+'</div></td>'+
'<td class="right num" style="font-weight:600">'+esc(r.total)+'</td>'+
'<td class="col-due small"><div>'+esc(r.due)+'</div><div class="faint">'+esc(r.dueHint)+'</div></td>'+
'<td><span class="chip chip-'+esc(r.status)+'">'+esc(r.label)+'</span>'+(r.claimed?' <span class="chip chip-claim" title="The client pressed I\\'ve paid on the pay page">Client says paid</span>':'')+(r.views&&r.status!=='paid'?'<div class="faint small" style="margin-top:3px">'+r.views+' view'+(r.views===1?'':'s')+'</div>':'')+'</td>'+
'<td class="col-rem right small num">'+esc(r.reminders)+' sent</td></tr>'}).join('')+'</tbody></table>'}
function render(){renderStats();renderTabs();renderTable()}
document.addEventListener('click',function(e){var t=e.target.closest('[data-tab]');if(t){state.tab=t.getAttribute('data-tab');render();return}
var tr=e.target.closest('tr[data-href]');if(tr&&!e.target.closest('a'))location.href=tr.getAttribute('data-href')});
document.addEventListener('keydown',function(e){var tr=e.target.closest&&e.target.closest('tr[data-href]');if(tr&&e.key==='Enter')location.href=tr.getAttribute('data-href')});
state.seen={};state.rows.forEach(function(r){state.seen[r.number]=1});
function poll(){if(document.hidden)return;fetch('/api/invoices',{headers:{accept:'application/json'}}).then(function(r){if(r.status===401){location.href='/login';throw 0}return r.json()}).then(function(d){
var arrived=[];d.invoices.forEach(function(r){if(!state.seen[r.number]){state.seen[r.number]=1;state.fresh[r.number]=1;arrived.push(r)}});
state.rows=d.invoices;state.stats=d.stats;render();
if(arrived.length){flash(arrived.length===1?arrived[0].number+' for '+arrived[0].client+' just arrived from Claude':arrived.length+' new invoices arrived');var c=document.getElementById('connect');if(c)c.open=false;
setTimeout(function(){arrived.forEach(function(r){delete state.fresh[r.number]});renderTable()},12000)}}).catch(function(){})}
render();setInterval(poll,8000);document.addEventListener('visibilitychange',poll);`;

  return page({ title: "Invoices · Chaser", nav: "dashboard", wsName: ws.name, body, script });
}
