// Client-side script for the editor (plain ES5-ish JS, no framework). Reads the global S (state) set by editor.ts.
// Written with String.raw so backslashes survive; contains no template interpolation.
export const EDITOR_SCRIPT = String.raw`
var API='/api/invoices/'+encodeURIComponent(S.number);
var TONES=['friendly','polite','firm','final'];
var LABEL={draft:'Draft',sent:'Sent',viewed:'Viewed',overdue:'Overdue',paid:'Paid',cancelled:'Cancelled'};
var MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
var F0=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0});
var F2=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2,maximumFractionDigits:2});
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function inr(p){return p%100===0?F0.format(p/100):F2.format(p/100)}
function paise(r){var n=Number(r);return isFinite(n)?Math.round(n*100):0}
function lineP(it){var q=Number(it.quantity);return Math.round((isFinite(q)?q:0)*paise(it.unit_price))}
function totalP(){return S.items.reduce(function(s,it){return s+lineP(it)},0)}
function addDays(ymd,n){var d=new Date(ymd+'T00:00:00Z');if(isNaN(d)||!isFinite(n))return '';d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function fmtD(ymd){if(!/^\d{4}-\d{2}-\d{2}$/.test(ymd||''))return '';var p=ymd.split('-');return Number(p[2])+' '+MON[Number(p[1])-1]+' '+p[0]}
function offLabel(n){if(n===0)return 'on the due date';var a=Math.abs(n);return a+' day'+(a===1?'':'s')+' '+(n<0?'before':'after')+' due'}
function dis(){return S.editable?'':' disabled'}
function snapshot(){return JSON.stringify({a:S.clientName,b:S.clientEmail,c:S.title,d:S.notes,u:S.upiId,e:S.issueDate,f:S.dueDate,g:S.items,h:S.reminders.filter(function(r){return !r.locked})})}
var ORIG=snapshot();var dirty=false;
function markDirty(){dirty=snapshot()!==ORIG;document.getElementById('savebar').classList.toggle('show',dirty&&S.editable)}
window.addEventListener('beforeunload',function(e){if(dirty){e.preventDefault();e.returnValue=''}});

function vars(){return{client_name:S.clientName,amount:inr(totalP()),due_date:fmtD(S.dueDate),invoice_number:S.number,pay_link:S.publicUrl}}
function renderTpl(t){var v=vars();return String(t||'').replace(/\{\{\s*([a-z_]+)\s*\}\}/g,function(m,k){return v.hasOwnProperty(k)?v[k]:m})}

function remDate(r){var d=parseInt(r.days_from_due,10);var on=addDays(S.dueDate,d);if(!on)return '<span class="faint">Set a valid day offset</span>';
var past=on<S.today;var txt='Sends '+fmtD(on)+' · '+offLabel(d);
if(past&&r.status==='pending')txt+=S.rawStatus==='sent'?' · <span style="color:var(--warn)">date passed, will be skipped</span>':' · <span style="color:var(--warn)">already past: skipped when sent</span>';
return txt}

function itemRow(it,i){return '<tr><td><input aria-label="Description" data-item="'+i+'" data-k="description" value="'+esc(it.description)+'"'+dis()+'></td>'+
'<td class="q"><input aria-label="Quantity" inputmode="decimal" data-item="'+i+'" data-k="quantity" value="'+esc(it.quantity)+'"'+dis()+'></td>'+
'<td class="p"><input aria-label="Unit price in rupees" inputmode="decimal" data-item="'+i+'" data-k="unit_price" value="'+esc(it.unit_price)+'"'+dis()+'></td>'+
'<td class="a" id="amt-'+i+'">'+inr(lineP(it))+'</td>'+
'<td class="x">'+(S.editable&&S.items.length>1?'<button class="btn btn-sm btn-ghost" title="Remove line" aria-label="Remove line" data-act="rm-item" data-i="'+i+'">✕</button>':'')+'</td></tr>'}

function shortD(ymd){var f=fmtD(ymd);return f?f.split(' ').slice(0,2).join(' '):''}
function offShort(n){if(!isFinite(n))return '';if(n===0)return 'on due date';var a=Math.abs(n);return a+'d '+(n<0?'before':'after')}
function whenHtml(r){var d=parseInt(r.days_from_due,10);var on=addDays(S.dueDate,d);return (on?shortD(on):'?')+'<small>'+esc(offShort(d))+'</small>'}
function remCard(r,i,n){
if(r.locked)return '<div class="rem locked"><div class="when">'+whenHtml(r)+'</div><div class="body"><div class="rem-h"><span class="chip chip-sent">Sent</span><b style="font-weight:500;color:var(--text)">Reminder '+n+'</b><span class="faint small">'+esc(r.sentAt)+' · '+esc(r.tone)+'</span></div>'+
'<div style="color:var(--text)">'+esc(renderTpl(r.subject))+'</div><details><summary class="small" style="cursor:pointer;margin-top:6px">Show the email that went out</summary><div class="preview">'+esc(renderTpl(r.body))+'</div></details></div></div>';
var st=r.status==='pending'?'':'<span class="chip chip-'+esc(r.status)+'">'+esc(r.status)+'</span>';
return '<div class="rem"><div class="when" id="rw-'+i+'">'+whenHtml(r)+'</div><div><div class="rem-h">'+st+'<b style="font-weight:500">Reminder '+n+'</b><span class="muted small" id="ron-'+i+'">'+remDate(r)+'</span>'+
(S.editable?'<span style="margin-left:auto" class="row"><button class="btn btn-sm btn-ghost" data-act="preview" data-i="'+i+'">Preview</button><button class="btn btn-sm btn-ghost" data-act="rm-rem" data-i="'+i+'" aria-label="Remove reminder" title="Remove reminder">✕</button></span>':'')+'</div>'+
'<div class="rem-grid"><div><label>Days from due</label><input type="number" min="-30" max="180" step="1" data-rem="'+i+'" data-k="days_from_due" value="'+esc(r.days_from_due)+'"'+dis()+'></div>'+
'<div><label>Tone</label><select data-rem="'+i+'" data-k="tone"'+dis()+'>'+TONES.map(function(t){return '<option'+(t===r.tone?' selected':'')+'>'+t+'</option>'}).join('')+'</select></div>'+
'<div class="subj"><label>Subject</label><input data-rem="'+i+'" data-k="subject" value="'+esc(r.subject)+'"'+dis()+'></div></div>'+
'<div style="margin-top:10px"><label>Email</label><textarea rows="6" id="rb-'+i+'" data-rem="'+i+'" data-k="body"'+dis()+'>'+esc(r.body)+'</textarea>'+
(S.editable?'<div class="hint">Insert: '+['client_name','amount','due_date','invoice_number','pay_link'].map(function(p){return '<span class="ph" data-act="ph" data-i="'+i+'" data-ph="'+p+'">{{'+p+'}}</span>'}).join('')+'</div>':'')+
'<div class="preview" id="pv-'+i+'" hidden></div></div></div></div>'}

function dayDiff(a,b){var x=Date.parse(a+'T00:00:00Z'),y=Date.parse(b+'T00:00:00Z');return isFinite(x)&&isFinite(y)?Math.round((y-x)/864e5):NaN}
function track(){var pts=S.reminders.map(function(r){return{d:parseInt(r.days_from_due,10),st:r.locked?'sent':r.status}}).filter(function(p){return isFinite(p.d)});
if(!pts.length||!/^\d{4}-\d{2}-\d{2}$/.test(S.dueDate||''))return '';
var t=dayDiff(S.dueDate,S.today);var live=S.rawStatus==='draft'||S.rawStatus==='sent';
var all=pts.map(function(p){return p.d}).concat([0]);if(live&&isFinite(t))all.push(t);
var lo=Math.min.apply(null,all),hi=Math.max.apply(null,all);if(hi===lo){lo-=1;hi+=1}var pad=(hi-lo)*0.04;lo-=pad;hi+=pad;
function x(d){return ((d-lo)/(hi-lo)*100).toFixed(2)+'%'}
var h='<div class="track" aria-hidden="true"><div class="ln"></div>';
h+='<div class="mk due" style="left:'+x(0)+'">Due<i></i>'+esc(shortD(S.dueDate))+'</div>';
pts.forEach(function(p){h+='<div class="mk '+esc(p.st)+'" style="left:'+x(p.d)+'">'+(p.d>0?'+':p.d<0?'−':'')+Math.abs(p.d)+'d<i></i>'+esc(shortD(addDays(S.dueDate,p.d)))+'</div>'});
if(live&&isFinite(t)&&t!==0)h+='<div class="mk today" style="left:'+x(t)+'">Today<i></i></div>';
return h+'</div>'}


function renderForm(){var h='';
h+='<section class="sec"><div class="sec-h"><h2>Bill to</h2></div><div class="grid2"><div><label for="f-cn">Client name</label><input id="f-cn" data-f="clientName" value="'+esc(S.clientName)+'"'+dis()+'></div>'+
'<div><label for="f-ce">Client email</label><input id="f-ce" type="email" data-f="clientEmail" placeholder="accounts@client.com" value="'+esc(S.clientEmail)+'"'+dis()+'><div class="hint">The invoice and every reminder go to this address.</div></div></div></section>';
h+='<section class="sec"><div class="sec-h"><h2>Details</h2></div><div class="field"><label for="f-t">What it\'s for</label><input id="f-t" data-f="title" value="'+esc(S.title)+'"'+dis()+'></div>'+
'<div class="grid2 field"><div><label for="f-i">Issued</label><input id="f-i" type="date" data-f="issueDate" value="'+esc(S.issueDate)+'"'+dis()+'></div><div><label for="f-d">Due</label><input id="f-d" type="date" data-f="dueDate" value="'+esc(S.dueDate)+'"'+dis()+'></div></div>'+
'<div class="field"><label for="f-n">Notes printed on the invoice</label><textarea id="f-n" rows="3" data-f="notes" placeholder="Payment terms, GSTIN, bank details"'+dis()+'>'+esc(S.notes)+'</textarea></div>'+
'<div class="field"><label for="f-u">UPI id for this invoice</label><input id="f-u" data-f="upiId" autocapitalize="off" spellcheck="false" placeholder="'+esc(S.defaultUpi?S.defaultUpi+' (default)':'name@okhdfc')+'" value="'+esc(S.upiId)+'"'+dis()+'><div class="hint">'+(S.defaultUpi?'Leave empty to use your default, '+esc(S.defaultUpi)+'.':'No default UPI id yet. Add one in Settings, or set one here.')+'</div></div></section>';
h+='<section class="sec"><div class="sec-h"><h2>Line items</h2></div><table class="items"><thead><tr><th>Description</th><th class="q">Qty</th><th class="p">Rate (₹)</th><th class="a">Amount</th><th class="x"></th></tr></thead><tbody>'+
S.items.map(itemRow).join('')+'</tbody></table>'+(S.editable&&S.items.length<50?'<button class="btn btn-sm btn-ghost" style="margin-top:6px;padding-left:0" data-act="add-item">+ Add a line</button>':'')+
'<div class="totalrow"><span class="muted">Total due</span><b class="num" id="total">'+inr(totalP())+'</b></div></section>';
var n=0;h+='<section class="sec"><div class="sec-h"><h2>Reminders</h2><span class="muted small">'+(S.rawStatus==='draft'?'Scheduled when you press Send':'Stop by themselves once paid')+'</span></div>'+
'<div id="track">'+track()+'</div>'+
(S.reminders.length?S.reminders.map(function(r,i){n++;return remCard(r,i,n)}).join(''):'<p class="muted small">No reminders. Chaser will send the invoice email and nothing else.</p>')+
(S.editable&&S.reminders.length<10?'<button class="btn btn-sm" style="margin-top:8px" data-act="add-rem">+ Add a reminder</button>':'')+'</section>';
document.getElementById('form').innerHTML=h}

function renderSide(){var st=S.status;var h='<div class="panel"><div class="row between"><span class="label">'+(S.rawStatus==='paid'?'Received':'Amount due')+'</span><span class="chip chip-'+st+'">'+LABEL[st]+'</span></div><div class="big" id="side-total">'+inr(totalP())+'</div><div style="margin-top:16px">'+
'<div class="kv"><span>Due</span><span>'+esc(fmtD(S.dueDate))+'</span></div>'+
(S.sentAt?'<div class="kv"><span>Sent</span><span>'+esc(S.sentAt)+'</span></div>':'')+
(S.rawStatus!=='draft'?'<div class="kv"><span>Opened by client</span><span>'+(S.views?S.views+'×'+(S.firstViewed?'<span class="faint small"> · first '+esc(S.firstViewed.split(',')[0])+'</span>':''):'<span class="faint">Not yet</span>')+'</span></div>':'')+
(S.paidAt?'<div class="kv"><span>Paid</span><span>'+esc(S.paidAt)+'</span></div>':'')+'</div><div class="actions" style="margin-top:16px">';

if(S.rawStatus==='draft'){h+='<button class="btn btn-primary" data-act="send" data-arm="Send to '+esc(S.clientEmail||'client')+'?">Send invoice</button>'+(S.clientEmail?'':'<div class="hint" style="margin:-2px 0 4px">Add the client email first.</div>')+'<button class="btn" data-act="save">Save draft</button>'}
if(S.rawStatus==='sent'){h+=(S.claimedAt?'<button class="btn btn-primary" data-act="paid">Confirm payment received</button><button class="btn btn-danger" data-act="notrec" data-arm="Click again: tell the client it hasn\'t arrived">Not received</button>':'')+'<button class="btn" data-act="remind">Send next reminder now</button>'+(S.claimedAt?'':'<button class="btn" data-act="paid" data-arm="Confirm: mark as paid?">Mark paid</button>')+'<button class="btn" data-act="save">Save changes</button>'}
if(S.editable)h+='<button class="btn btn-ghost btn-danger" data-act="cancel" data-arm="Click again to cancel invoice">Cancel invoice</button>';
h+='<button class="btn btn-ghost btn-danger" data-act="delete" data-arm="'+(S.rawStatus==='draft'?'Click again to delete for good':'Click again: deletes it and its pay link')+'">Delete invoice</button>';
h+='<div class="err-inline" id="act-err" role="alert"></div></div></div>';
if(S.msme){var m=S.msme;h+='<div class="panel"><span class="label">MSME protection</span><div style="margin-top:12px">'+
'<div class="kv"><span>Legal pay-by date</span><span>'+esc(m.deadline)+'</span></div>'+
(m.paid?'':'<div class="kv"><span>'+(m.late?'Late by':'Time left')+'</span><span'+(m.late?' style="color:var(--danger)"':'')+'>'+esc(m.when)+'</span></div>')+
(m.late?'<div class="kv"><span>Interest '+(m.paid?'for the delay':'so far')+'</span><span style="color:var(--danger)">≈ '+esc(m.interest)+'</span></div>':'')+'</div>'+
'<p class="muted small" style="margin-top:10px">'+esc(m.note)+'</p>'+(m.capped?'<p class="hint">Your due date is after the 45-day legal limit, so the legal date comes first. An earlier due date avoids confusing the client.</p>':'')+'</div>'}
else if(S.msmeNudge&&S.rawStatus!=='cancelled')h+='<div class="panel"><span class="label">Registered MSME?</span><p class="muted small" style="margin-top:8px">Add your Udyam number in <a href="/app/settings#mf">Settings</a>. Clients who pay you late then lose their tax deduction on your invoice, and Chaser tells them so.</p></div>';
h+='<div class="panel"><span class="label">Client pay page</span><p class="muted small" style="margin:8px 0 12px">'+(S.rawStatus==='draft'?'Goes live when you press Send. You can preview it now.':'Share this link anywhere: WhatsApp, Slack, email.')+'</p>'+
'<div class="copy"><input id="pub" readonly value="'+esc(S.publicUrl)+'" onclick="this.select()"><button class="btn" data-copy="pub">Copy</button></div><a class="btn btn-block" style="margin-top:8px" target="_blank" rel="noopener" href="'+esc(S.publicUrl)+'">'+(S.rawStatus==='draft'?'Preview pay page':'Open pay page')+' ↗</a></div>';
if(S.simulatedEmail)h+='<div class="banner"><div class="small"><b style="font-weight:500">Test mode.</b> <span class="muted">Emails are written out in full and kept in the history below, but not delivered. <a href="/app/settings#email">Connect Gmail</a> to send for real.</span></div></div>';
h+='<div class="panel"><span class="label">History</span><div style="margin-top:16px">'+renderTimeline()+'</div></div>';
document.getElementById('side').innerHTML=h}

var EV={created:'Created',edited:'Edited',sent:'Invoice sent',reminder_sent:'Reminder sent',viewed:'Viewed by client',claimed_paid:'Client says paid',claim_rejected:'Payment not received',paid:'Marked paid',cancelled:'Cancelled',email_failed:'Email failed'};
var BY={claude:'by Claude',you:'by you',client:'',system:'automatic'};
function renderTimeline(){if(!S.events.length)return '<p class="muted small">Nothing yet.</p>';
return '<ul class="tl">'+S.events.map(function(e){var m=e.email;
return '<li class="t-'+esc(e.type)+'"><div><b style="font-weight:500">'+esc(EV[e.type]||e.type)+'</b> <span class="faint small">'+esc(BY[e.by]||'')+'</span></div>'+
'<div class="when">'+esc(e.when)+'</div>'+(e.msg&&!m?'<div class="muted small">'+esc(e.msg)+'</div>':'')+
(m?'<details><summary>'+(m.simulated?'Email (simulated)':'Email delivered')+' · view</summary><div class="mail"><b>To:</b> '+esc(m.to)+'\n<b>Subject:</b> '+esc(m.subject)+'\n\n'+esc(m.text)+'</div></details>':'')+'</li>'}).join('')+'</ul>'}

function renderBanners(){var h='';
if(S.rawStatus==='draft')h+='<div class="banner banner-info"><div><b>'+(S.createdBy==='claude'?'Drafted by Claude.':'Draft.')+' Read it over, then press Send.</b> <span class="muted">Nothing has been emailed. Anything you change here, Claude will see.</span></div></div>';
if(S.claimedAt)h+='<div class="banner banner-warn"><div style="flex:1"><b>Client says they have paid</b> <span class="muted">('+esc(S.claimedAt)+').'+(S.claimRef?' UPI reference: <b class="mono" style="color:var(--text)">'+esc(S.claimRef)+'</b>.':' No UPI reference given.')+' Check your bank or UPI app. If the money is there, confirm to stop reminders. If not, press Not received and Chaser will let them know.</span></div>'+
'<span class="row" style="gap:8px"><button class="btn btn-sm btn-primary" data-act="paid">Confirm</button><button class="btn btn-sm btn-danger" data-act="notrec" data-arm="Click again to confirm">Not received</button></span></div>';
if(S.claimRejectedAt)h+='<div class="banner"><div><b>You marked the client\'s payment as not received</b> <span class="muted">('+esc(S.claimRejectedAt)+'). They were asked to check and send the UPI reference. Reminders continue until it\'s paid.</span></div></div>';
if(S.rawStatus==='paid')h+='<div class="banner banner-ok"><div><b>Paid</b> on '+esc(S.paidAt)+'. All remaining reminders were stopped.</div></div>';
if(S.rawStatus==='cancelled')h+='<div class="banner"><div><b>Cancelled.</b> No more reminders will be sent and the pay page shows it as cancelled.</div></div>';
document.getElementById('banners').innerHTML=h;
document.getElementById('head-chips').innerHTML=S.rawStatus==='paid'?'<span class="stamp" style="color:var(--ok);font-size:15px">Paid</span>':S.status==='overdue'?'<span class="stamp" style="color:var(--danger);font-size:15px">Overdue</span>':'<span class="chip chip-'+S.status+'" style="font-size:13px;padding:3px 10px">'+LABEL[S.status]+'</span>'}

function refreshDerived(){document.getElementById('total').textContent=inr(totalP());var st=document.getElementById('side-total');if(st)st.textContent=inr(totalP());
S.items.forEach(function(it,i){var a=document.getElementById('amt-'+i);if(a)a.textContent=inr(lineP(it))});
var tk=document.getElementById('track');if(tk)tk.innerHTML=track();S.reminders.forEach(function(r,i){var e=document.getElementById('ron-'+i);if(e)e.innerHTML=remDate(r);var w=document.getElementById('rw-'+i);if(w)w.innerHTML=whenHtml(r);var pv=document.getElementById('pv-'+i);if(pv&&!pv.hidden)pv.textContent=renderTpl(r.subject)+'\n\n'+renderTpl(r.body)});markDirty()}

document.addEventListener('input',function(e){var t=e.target;
if(t.dataset.f){S[t.dataset.f]=t.value;refreshDerived();return}
if(t.dataset.item!==undefined){S.items[+t.dataset.item][t.dataset.k]=t.value;refreshDerived();return}
if(t.dataset.rem!==undefined){S.reminders[+t.dataset.rem][t.dataset.k]=t.value;refreshDerived()}});
document.addEventListener('change',function(e){if(e.target.dataset.rem!==undefined){S.reminders[+e.target.dataset.rem][e.target.dataset.k]=e.target.value;refreshDerived()}});

function post(path,body){return fetch(API+path,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify(body||{})})
.then(function(r){return r.json().catch(function(){return{error:'Unexpected response ('+r.status+')'}}).then(function(d){if(!r.ok||d.error)throw new Error(d.error||'Request failed');return d})})}
function payload(){return{client_name:S.clientName,client_email:S.clientEmail.replace(/[\s\u00a0\u200b-\u200d\u2060\ufeff]/g,''),title:S.title,notes:S.notes,upi_id:String(S.upiId||'').trim(),issue_date:S.issueDate,due_date:S.dueDate,
items:S.items.map(function(it){return{description:String(it.description).trim(),quantity:Number(it.quantity),unit_price:Number(it.unit_price)}}),
reminders:S.reminders.filter(function(r){return !r.locked}).map(function(r){return{days_from_due:parseInt(r.days_from_due,10),tone:r.tone,subject:r.subject,body:r.body}})}}
function check(){for(var i=0;i<S.items.length;i++){var it=S.items[i];if(!String(it.description).trim())return 'Line '+(i+1)+' needs a description.';
if(!isFinite(Number(it.quantity))||Number(it.quantity)<=0)return 'Line '+(i+1)+': quantity must be a positive number.';if(!isFinite(Number(it.unit_price))||Number(it.unit_price)<0||String(it.unit_price).trim()==='')return 'Line '+(i+1)+': unit price must be a number in rupees.'}
var rs=S.reminders.filter(function(r){return !r.locked});for(var j=0;j<rs.length;j++){var d=parseInt(rs[j].days_from_due,10);if(!isFinite(d)||d<-30||d>180)return 'Reminder days must be between -30 and 180.';if(!rs[j].subject.trim()||!rs[j].body.trim())return 'Each reminder needs a subject and a body.'}
if(S.dueDate<S.issueDate)return 'The due date is before the issue date.';return ''}
function showErr(m){var e=document.getElementById('act-err');if(e)e.textContent=m;flash(m,true)}
function save(){var c=check();if(c)return Promise.reject(new Error(c));return post('',payload()).then(function(d){ORIG=snapshot();dirty=false;return d})}
function done(msg){try{sessionStorage.setItem('flash',msg)}catch(e){}dirty=false;location.reload()}
function busy(b,on){if(!b)return;b.disabled=on;if(on){b.dataset.label=b.textContent;b.textContent='Working…'}else if(b.dataset.label){b.textContent=b.dataset.label}}

document.addEventListener('click',function(e){var b=e.target.closest('[data-act]');if(!b)return;var a=b.dataset.act,i=+b.dataset.i;
if(b.dataset.arm&&!b.classList.contains('armed')){b.classList.add('armed');b.dataset.orig=b.textContent;b.textContent=b.dataset.arm;setTimeout(function(){if(b.isConnected&&b.classList.contains('armed')){b.classList.remove('armed');b.textContent=b.dataset.orig}},4000);return}
if(a==='add-item'){S.items.push({description:'',quantity:1,unit_price:0});renderForm();markDirty();var ins=document.querySelectorAll('[data-k=description]');ins[ins.length-1].focus();return}
if(a==='rm-item'){S.items.splice(i,1);renderForm();renderSide();markDirty();return}
if(a==='add-rem'){var last=S.reminders.filter(function(r){return !r.locked}).slice(-1)[0];S.reminders.push({days_from_due:last?(parseInt(last.days_from_due,10)||0)+7:3,tone:'firm',subject:'Reminder: invoice {{invoice_number}}',body:'Hi {{client_name}},\n\nJust following up on invoice {{invoice_number}} for {{amount}}, due {{due_date}}.\n\nYou can pay here: {{pay_link}}\n\nThanks!',status:'pending',locked:false});renderForm();markDirty();return}
if(a==='rm-rem'){S.reminders.splice(i,1);renderForm();markDirty();return}
if(a==='preview'){var pv=document.getElementById('pv-'+i);pv.hidden=!pv.hidden;b.textContent=pv.hidden?'Preview':'Edit view';if(!pv.hidden)pv.textContent=renderTpl(S.reminders[i].subject)+'\n\n'+renderTpl(S.reminders[i].body);return}
if(a==='ph'){var ta=document.getElementById('rb-'+i);var tok='{{'+b.dataset.ph+'}}';var s=ta.selectionStart||ta.value.length;ta.value=ta.value.slice(0,s)+tok+ta.value.slice(ta.selectionEnd||s);S.reminders[i].body=ta.value;ta.focus();ta.selectionStart=ta.selectionEnd=s+tok.length;refreshDerived();return}
if(a==='discard'){dirty=false;location.reload();return}
var errEl=document.getElementById('act-err');if(errEl)errEl.textContent='';
var p;busy(b,true);
if(a==='save')p=save().then(function(d){done(d.changed&&d.changed.length?'Saved: '+d.changed.join(', '):'Saved')});
if(a==='send')p=(dirty?save():Promise.resolve()).then(function(){return post('/send')}).then(function(d){done('Invoice sent to '+S.clientEmail+(d.simulated?' (simulated)':''))});
if(a==='remind')p=(dirty?save():Promise.resolve()).then(function(){return post('/remind')}).then(function(d){done('Reminder sent'+(d.simulated?' (simulated)':'')+': '+d.subject)});
if(a==='paid')p=post('/paid').then(function(){done('Marked paid. Reminders stopped.')});
if(a==='notrec')p=post('/not-received').then(function(d){done(d.emailed?'Marked not received. The client was emailed'+(d.simulated?' (simulated)':'')+'.':'Marked not received. Reminders continue.')});
if(a==='delete')p=post('/delete').then(function(d){try{sessionStorage.setItem('flash',d.number+' deleted')}catch(e){}dirty=false;location.href='/app'});
if(a==='cancel')p=post('/cancel').then(function(){done('Invoice cancelled')});
if(p)p.catch(function(err){busy(b,false);b.classList.remove('armed');if(b.dataset.orig)b.textContent=b.dataset.orig;showErr(err.message)})});

renderBanners();renderForm();renderSide();
`;
