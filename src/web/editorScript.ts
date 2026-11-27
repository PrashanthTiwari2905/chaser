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
function snapshot(){return JSON.stringify({a:S.clientName,b:S.clientEmail,c:S.title,d:S.notes,e:S.issueDate,f:S.dueDate,g:S.items,h:S.reminders.filter(function(r){return !r.locked})})}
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

function remCard(r,i,n){
if(r.locked)return '<div class="rem locked"><div class="rem-h"><span class="chip chip-sent">Sent</span><b>Reminder '+n+'</b><span class="muted small">'+esc(r.sentAt)+' · '+esc(r.tone)+'</span></div>'+
'<div style="font-weight:600">'+esc(r.subject)+'</div><details><summary class="small" style="cursor:pointer;color:var(--accent);margin-top:6px">Show email</summary><div class="preview">'+esc(renderTpl(r.body))+'</div></details></div>';
var st=r.status==='pending'?'':'<span class="chip chip-'+esc(r.status)+'">'+esc(r.status)+'</span>';
return '<div class="rem"><div class="rem-h">'+st+'<b>Reminder '+n+'</b><span class="muted small" id="ron-'+i+'">'+remDate(r)+'</span>'+
(S.editable?'<span style="margin-left:auto" class="row"><button class="btn btn-sm btn-ghost" data-act="preview" data-i="'+i+'">Preview</button><button class="btn btn-sm btn-ghost" data-act="rm-rem" data-i="'+i+'" aria-label="Remove reminder">✕</button></span>':'')+'</div>'+
'<div class="rem-grid"><div><label>Days from due</label><input type="number" min="-30" max="180" step="1" data-rem="'+i+'" data-k="days_from_due" value="'+esc(r.days_from_due)+'"'+dis()+'></div>'+
'<div><label>Tone</label><select data-rem="'+i+'" data-k="tone"'+dis()+'>'+TONES.map(function(t){return '<option'+(t===r.tone?' selected':'')+'>'+t+'</option>'}).join('')+'</select></div>'+
'<div class="subj"><label>Subject</label><input data-rem="'+i+'" data-k="subject" value="'+esc(r.subject)+'"'+dis()+'></div></div>'+
'<div style="margin-top:10px"><label>Email body</label><textarea rows="6" id="rb-'+i+'" data-rem="'+i+'" data-k="body"'+dis()+'>'+esc(r.body)+'</textarea>'+
(S.editable?'<div class="hint">Insert: '+['client_name','amount','due_date','invoice_number','pay_link'].map(function(p){return '<span class="ph" data-act="ph" data-i="'+i+'" data-ph="'+p+'">{{'+p+'}}</span>'}).join('')+'</div>':'')+
'<div class="preview" id="pv-'+i+'" hidden></div></div></div>'}

function renderForm(){var h='';
h+='<section class="card pad sec"><h2>Client</h2><div class="grid2"><div><label for="f-cn">Name</label><input id="f-cn" data-f="clientName" value="'+esc(S.clientName)+'"'+dis()+'></div>'+
'<div><label for="f-ce">Email</label><input id="f-ce" type="email" data-f="clientEmail" placeholder="billing@client.com" value="'+esc(S.clientEmail)+'"'+dis()+'><div class="hint">The invoice and reminders are emailed here.</div></div></div></section>';
h+='<section class="card pad sec"><h2>Details</h2><div class="field"><label for="f-t">Title</label><input id="f-t" data-f="title" value="'+esc(S.title)+'"'+dis()+'></div>'+
'<div class="grid2 field"><div><label for="f-i">Issue date</label><input id="f-i" type="date" data-f="issueDate" value="'+esc(S.issueDate)+'"'+dis()+'></div><div><label for="f-d">Due date</label><input id="f-d" type="date" data-f="dueDate" value="'+esc(S.dueDate)+'"'+dis()+'></div></div>'+
'<div class="field"><label for="f-n">Notes on the invoice</label><textarea id="f-n" rows="3" data-f="notes" placeholder="Payment terms, GSTIN, bank details…"'+dis()+'>'+esc(S.notes)+'</textarea></div></section>';
h+='<section class="card pad sec"><h2>Line items</h2><table class="items"><thead><tr><th>Description</th><th class="q">Qty</th><th class="p">Unit price (₹)</th><th class="a">Amount</th><th class="x"></th></tr></thead><tbody>'+
S.items.map(itemRow).join('')+'</tbody></table>'+(S.editable&&S.items.length<50?'<button class="btn btn-sm" style="margin-top:8px" data-act="add-item">+ Add line</button>':'')+
'<div class="totalrow"><span class="muted">Total</span><b class="num" id="total">'+inr(totalP())+'</b></div></section>';
var n=0;h+='<section class="card pad sec"><div class="row between" style="margin-bottom:14px"><h2 style="margin:0">Reminders</h2><span class="muted small">'+(S.rawStatus==='draft'?'Start after you press Send':'Stop automatically when paid')+'</span></div>'+
(S.reminders.length?S.reminders.map(function(r,i){n++;return remCard(r,i,n)}).join(''):'<p class="muted small">No reminders. Chaser will only send the invoice email.</p>')+
(S.editable&&S.reminders.length<10?'<button class="btn btn-sm" style="margin-top:12px" data-act="add-rem">+ Add reminder</button>':'')+'</section>';
document.getElementById('form').innerHTML=h}

function renderSide(){var st=S.status;var h='<div class="card pad"><div class="row between"><span class="chip chip-'+st+'" style="font-size:13px">'+LABEL[st]+'</span><b class="num" id="side-total" style="font-size:20px">'+inr(totalP())+'</b></div><div style="margin-top:10px">'+
'<div class="kv"><span>Due</span><span>'+esc(fmtD(S.dueDate))+'</span></div>'+
(S.sentAt?'<div class="kv"><span>Sent</span><span>'+esc(S.sentAt)+'</span></div>':'')+
(S.rawStatus!=='draft'?'<div class="kv"><span>Client views</span><span>'+S.views+(S.firstViewed?'<span class="faint small"> · first '+esc(S.firstViewed.split(',')[0])+'</span>':'')+'</span></div>':'')+
(S.paidAt?'<div class="kv"><span>Paid</span><span>'+esc(S.paidAt)+'</span></div>':'')+'</div><div class="actions" style="margin-top:14px">';
if(S.rawStatus==='draft'){h+='<button class="btn btn-primary" data-act="send" data-arm="Send to '+esc(S.clientEmail||'client')+'?">Send invoice</button>'+(S.clientEmail?'':'<div class="hint" style="margin:-2px 0 4px">Add the client email first.</div>')+'<button class="btn" data-act="save">Save draft</button>'}
if(S.rawStatus==='sent'){h+=(S.claimedAt?'<button class="btn btn-primary" data-act="paid">Confirm payment received</button>':'')+'<button class="btn" data-act="remind">Send next reminder now</button>'+(S.claimedAt?'':'<button class="btn" data-act="paid" data-arm="Confirm: mark as paid?">Mark paid</button>')+'<button class="btn" data-act="save">Save changes</button>'}
if(S.editable)h+='<button class="btn btn-ghost btn-danger" data-act="cancel" data-arm="Click again to cancel invoice">Cancel invoice</button>';
h+='<div class="err-inline" id="act-err" role="alert"></div></div></div>';
h+='<div class="card pad"><h3>Client pay page</h3><p class="muted small" style="margin:4px 0 10px">'+(S.rawStatus==='draft'?'Goes live when you press Send. You can preview it now.':'Share this link anywhere: WhatsApp, Slack, email.')+'</p>'+
'<div class="copy"><input id="pub" readonly value="'+esc(S.publicUrl)+'" onclick="this.select()"><button class="btn" data-copy="pub">Copy</button></div><a class="btn btn-block" style="margin-top:8px" target="_blank" rel="noopener" href="'+esc(S.publicUrl)+'">'+(S.rawStatus==='draft'?'Preview pay page':'Open pay page')+' ↗</a></div>';
if(S.simulatedEmail)h+='<div class="banner" style="margin-top:16px"><div class="small"><b>Email is in simulated mode.</b> Every email is rendered and saved to the timeline exactly as the client would get it, but not delivered.</div></div>';
h+='<div class="card pad"><h3 style="margin-bottom:14px">Timeline</h3>'+renderTimeline()+'</div>';
document.getElementById('side').innerHTML=h}

var EV={created:'Created',edited:'Edited',sent:'Invoice sent',reminder_sent:'Reminder sent',viewed:'Viewed by client',claimed_paid:'Client says paid',paid:'Marked paid',cancelled:'Cancelled',email_failed:'Email failed'};
var BY={claude:'by Claude',you:'by you',client:'',system:'automatic'};
function renderTimeline(){if(!S.events.length)return '<p class="muted small">Nothing yet.</p>';
return '<ul class="tl">'+S.events.map(function(e){var m=e.email;
return '<li class="t-'+esc(e.type)+'"><div><b>'+esc(EV[e.type]||e.type)+'</b> <span class="faint small">'+esc(BY[e.by]||'')+'</span></div>'+
'<div class="faint small">'+esc(e.when)+'</div>'+(e.msg&&!m?'<div class="muted small">'+esc(e.msg)+'</div>':'')+
(m?'<details><summary>'+(m.simulated?'Email (simulated)':'Email delivered')+' · view</summary><div class="mail"><b>To:</b> '+esc(m.to)+'\n<b>Subject:</b> '+esc(m.subject)+'\n\n'+esc(m.text)+'</div></details>':'')+'</li>'}).join('')+'</ul>'}

function renderBanners(){var h='';
if(S.rawStatus==='draft')h+='<div class="banner banner-info"><div><b>'+(S.createdBy==='claude'?'Drafted by Claude.':'Draft.')+' Review and press Send.</b> <span class="muted">Nothing has been emailed yet. Edit anything below; Claude can see your changes.</span></div></div>';
if(S.claimedAt)h+='<div class="banner banner-warn"><div style="flex:1"><b>Client says they have paid</b> <span class="muted">('+esc(S.claimedAt)+'). Check your bank or UPI app, then confirm to stop reminders.</span></div><button class="btn btn-sm btn-primary" data-act="paid">Confirm</button></div>';
if(S.rawStatus==='paid')h+='<div class="banner banner-ok"><div><b>Paid</b> on '+esc(S.paidAt)+'. All remaining reminders were stopped.</div></div>';
if(S.rawStatus==='cancelled')h+='<div class="banner"><div><b>Cancelled.</b> No more reminders will be sent and the pay page shows it as cancelled.</div></div>';
document.getElementById('banners').innerHTML=h;
document.getElementById('head-chips').innerHTML='<span class="chip chip-'+S.status+'" style="font-size:13px;padding:4px 12px">'+LABEL[S.status]+'</span>'}

function refreshDerived(){document.getElementById('total').textContent=inr(totalP());var st=document.getElementById('side-total');if(st)st.textContent=inr(totalP());
S.items.forEach(function(it,i){var a=document.getElementById('amt-'+i);if(a)a.textContent=inr(lineP(it))});
S.reminders.forEach(function(r,i){var e=document.getElementById('ron-'+i);if(e)e.innerHTML=remDate(r);var pv=document.getElementById('pv-'+i);if(pv&&!pv.hidden)pv.textContent=renderTpl(r.subject)+'\n\n'+renderTpl(r.body)});markDirty()}

document.addEventListener('input',function(e){var t=e.target;
if(t.dataset.f){S[t.dataset.f]=t.value;refreshDerived();return}
if(t.dataset.item!==undefined){S.items[+t.dataset.item][t.dataset.k]=t.value;refreshDerived();return}
if(t.dataset.rem!==undefined){S.reminders[+t.dataset.rem][t.dataset.k]=t.value;refreshDerived()}});
document.addEventListener('change',function(e){if(e.target.dataset.rem!==undefined){S.reminders[+e.target.dataset.rem][e.target.dataset.k]=e.target.value;refreshDerived()}});

function post(path,body){return fetch(API+path,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify(body||{})})
.then(function(r){return r.json().catch(function(){return{error:'Unexpected response ('+r.status+')'}}).then(function(d){if(!r.ok||d.error)throw new Error(d.error||'Request failed');return d})})}
function payload(){return{client_name:S.clientName,client_email:S.clientEmail.trim(),title:S.title,notes:S.notes,issue_date:S.issueDate,due_date:S.dueDate,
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
if(a==='cancel')p=post('/cancel').then(function(){done('Invoice cancelled')});
if(p)p.catch(function(err){busy(b,false);b.classList.remove('armed');if(b.dataset.orig)b.textContent=b.dataset.orig;showErr(err.message)})});

renderBanners();renderForm();renderSide();
`;
