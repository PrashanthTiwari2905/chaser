// /app/setup: the one-time MSME question every workspace answers before using Chaser. The answer and the exact
// declaration are stored, so it is never asked again (it can be changed later in Settings).
import type { Workspace } from "../env";
import { page, escape, wordmark, jsonForScript } from "./layout";
import { declarationText, notRegisteredText } from "../services/msme";

export const UDYAM_PORTAL = "https://udyamregistration.gov.in/";

const STYLE = `<style>
.setup{max-width:640px;margin:0 auto;padding:28px 20px 72px}
.setup-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:56px}
.setup h1{font-size:40px;font-weight:400;line-height:1.1;margin-top:12px}
.choice{display:grid;grid-template-columns:22px 1fr;gap:12px;align-items:start;padding:18px 20px;border:1px solid var(--border-strong);border-radius:var(--radius);background:var(--surface);cursor:pointer;margin-top:12px}
.choice:has(input:checked){border-color:var(--text);box-shadow:0 0 0 1px var(--text)}
.choice input{width:18px;height:18px;min-height:0;margin:3px 0 0;accent-color:var(--text)}
.choice b{font-weight:500;display:block}.choice span{font-size:14px;color:var(--muted)}
.decl{margin-top:20px;border:1px solid var(--border);border-left:3px solid var(--text);background:var(--bg);padding:16px 18px;border-radius:var(--radius)}
.decl label{display:grid;grid-template-columns:22px 1fr;gap:12px;align-items:start;cursor:pointer;font-size:14px;line-height:1.6;font-weight:400}
.decl input{width:18px;height:18px;min-height:0;margin:3px 0 0;accent-color:var(--text)}
.part{margin-top:24px}
@media (max-width:620px){.setup h1{font-size:32px}.setup-top{margin-bottom:36px}}
</style>`;

const opt = (v: string, label: string) => `<option value="${v}">${label}</option>`;

export function setupPage(ws: Workspace): string {
  const body = `<div class="setup">
<div class="setup-top">${wordmark("/app/setup")}<a class="small muted" href="/logout">Log out</a></div>
<p class="label">One-time setup · 1 question</p>
<h1>Is your business a registered MSME?</h1>
<p class="muted" style="margin-top:14px">Indian law protects registered micro and small businesses from late payment: clients who pay after 45 days lose their tax deduction on your invoice and owe you interest. If you're registered, Chaser uses this on every invoice. You answer once, and you can change it later in Settings.</p>

<form id="su" novalidate>
  <div class="field" style="margin-top:28px"><label for="u-biz">Your business name</label><input id="u-biz" name="business_name" required maxlength="120" value="${escape(ws.name)}" autocomplete="organization"><div class="hint small faint" style="margin-top:6px">Printed on your invoices and used in the declaration below. Use your own name if you work as a freelancer.</div></div>
  <label class="choice"><input type="radio" name="reg" value="yes"><div><b>Yes, it has a Udyam registration</b><span>You'll need the number from your Udyam certificate.</span></div></label>
  <label class="choice"><input type="radio" name="reg" value="no"><div><b>No, it isn't registered</b><span>Chaser works the same, without the legal pay-by dates. Registration is free at <a href="${UDYAM_PORTAL}" target="_blank" rel="noopener noreferrer">udyamregistration.gov.in</a> if you want it later.</span></div></label>

  <div id="p-yes" class="part" hidden>
    <div class="field"><label for="u-num">Udyam registration number</label><input id="u-num" name="msme_udyam" maxlength="40" placeholder="UDYAM-MH-12-0012345" autocapitalize="characters" spellcheck="false"></div>
    <div class="grid2 field"><div><label for="u-size">Enterprise size</label><select id="u-size" name="msme_size">${opt("", "Choose…")}${opt("micro", "Micro")}${opt("small", "Small")}</select><div class="hint small faint" style="margin-top:6px">As on your certificate. Medium isn't covered.</div></div>
    <div><label for="u-act">What you do</label><select id="u-act" name="msme_activity">${opt("", "Choose…")}${opt("services", "Services")}${opt("manufacturing", "Manufacturing")}${opt("trading", "Trading (buy and resell)")}</select></div></div>
    <div class="decl"><label><input type="checkbox" id="d-yes"><span id="t-yes"></span></label></div>
    <p class="small faint" style="margin-top:10px">Chaser checks the number's format only. Your clients can check it on <a href="${UDYAM_PORTAL}" target="_blank" rel="noopener noreferrer">udyamregistration.gov.in</a>.</p>
  </div>

  <div id="p-no" class="part" hidden>
    <div class="decl"><label><input type="checkbox" id="d-no"><span id="t-no"></span></label></div>
  </div>

  <div class="row" style="margin-top:26px"><button class="btn btn-primary" type="submit" id="go" disabled>Continue to Chaser</button><span class="small" id="msg" role="alert" style="color:var(--danger)"></span></div>
</form>
</div>`;
  // The checkbox text is rebuilt as the fields change, from the same template the server stores.
  const sample = declarationText("\u0001", "\u0002", "\u0003", "\u0004");
  const script = `var TPL=${jsonForScript(sample)},TNO=${jsonForScript(notRegisteredText("\u0001"))};
var f=document.getElementById('su'),go=document.getElementById('go'),msg=document.getElementById('msg');
function val(n){return f.elements[n].value}
function reg(){var r=f.querySelector('input[name=reg]:checked');return r?r.value:''}
function tidy(u){var s=u.toUpperCase().replace(/[^A-Z0-9]/g,''),m=s.match(/^UDYAM([A-Z]{2})(\\d{2})(\\d{7})$/);return m?'UDYAM-'+m[1]+'-'+m[2]+'-'+m[3]:u.trim().toUpperCase()}
function sync(){var r=reg();document.getElementById('p-yes').hidden=r!=='yes';document.getElementById('p-no').hidden=r!=='no';
var BIZ=val('business_name').trim()||'[your business name]',u=tidy(val('msme_udyam'))||'[your Udyam number]',sz=val('msme_size')||'[size]',ac=val('msme_activity')||'[activity]';
document.getElementById('t-no').textContent=TNO.replace('\\u0001',BIZ);
document.getElementById('t-yes').textContent=TPL.replace('\\u0001',BIZ).replace('\\u0002',u).replace('\\u0003',sz).replace('\\u0004',ac);
go.disabled=!(r==='yes'?document.getElementById('d-yes').checked:r==='no'?document.getElementById('d-no').checked:false);msg.textContent=''}
f.addEventListener('input',function(e){var n=e.target.name;if(n==='business_name'){document.getElementById('d-yes').checked=false;document.getElementById('d-no').checked=false}if(n==='msme_udyam'||n==='msme_size'||n==='msme_activity'){document.getElementById('d-yes').checked=false}sync()});
f.addEventListener('change',sync);
f.addEventListener('submit',function(e){e.preventDefault();var r=reg();if(!r)return;go.disabled=true;
var biz=val('business_name').trim();if(!biz){msg.textContent='Enter your business name.';go.disabled=false;return}
var body=r==='yes'?{business_name:biz,registered:true,msme_udyam:val('msme_udyam').trim(),msme_size:val('msme_size'),msme_activity:val('msme_activity'),declare:document.getElementById('d-yes').checked}:{business_name:biz,registered:false,declare:document.getElementById('d-no').checked};
fetch('/api/setup',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}).then(function(x){return x.json()}).then(function(d){
if(d.error){msg.textContent=d.error;go.disabled=false;return}location.href=d.next||'/app'}).catch(function(){msg.textContent='Could not save. Please try again.';go.disabled=false})});
sync();`;
  return page({ title: "One-time setup · Chaser", body, bare: true, head: STYLE, script });
}
