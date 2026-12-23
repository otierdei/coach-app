/* ================= Finance page behind Face ID (Oti, 23.12.2026) =================
   The amounts come from the worker (/fin) only after a signed Face ID answer. They are kept in this variable only:
   never in localStorage, logData or the service worker cache. Locked again when the app goes to the background,
   after 5 minutes, or with the button. The traffic light below stays readable without Face ID. */
const FINV_MS = 5*60000;
const finv = {data:null, st:null, opt:null, optAt:0, failAt:0, busy:false, loading:false, err:"", timer:0};
const finvShown = () => tab==="life" && lifeSeg==="fin";
const finvDraw = () => { if(finvShown()) renderLife(); };
const finvB64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const finvBytes = s => Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")), c=>c.charCodeAt(0));
function finvLock(){ clearTimeout(finv.timer); if(!finv.data) return; finv.data = null; finv.optAt = 0; const v = $("#v-life .finv"); if(v) v.replaceChildren(); finvDraw(); }
// the challenge is fetched before the tap: Safari wants the Face ID call directly in the tap
async function finvPrep(force){
  if(!window.API?.fin || !API.configured() || finv.loading || finv.data) return;
  if(!force && finv.opt && Date.now()-finv.optAt < 4*60000) return;
  if(!force && Date.now()-finv.failAt < 20000) return;                 // offline: no endless retry
  finv.loading = true;
  try{ finv.st = await API.fin({action:"status"}); finv.opt = await API.fin({action:"options"}); finv.optAt = Date.now(); if(finv.err==="net") finv.err = ""; }
  catch(e){ finv.opt = null; finv.err = "net"; finv.failAt = Date.now(); }
  finv.loading = false; finvDraw();
}
async function finvTap(){
  if(finv.busy) return;
  finv.busy = true; finv.err = "";
  try{
    if(!finv.opt || Date.now()-finv.optAt > 4.5*60000){ finv.st = await API.fin({action:"status"}); finv.opt = await API.fin({action:"options"}); }
    const o = finv.opt; finv.opt = null; finv.optAt = 0;
    if(o.kind==="reg"){
      const c = await navigator.credentials.create({publicKey:{challenge:finvBytes(o.challenge), rp:{id:o.rpId, name:"Coach Finanzen"},
        user:{id:new TextEncoder().encode("coach-finanzen"), name:"Coach Finanzen", displayName:"Coach Finanzen"}, pubKeyCredParams:[{type:"public-key", alg:-7}],
        authenticatorSelection:{authenticatorAttachment:"platform", residentKey:"preferred", userVerification:"required"}, attestation:"none", timeout:120000}});
      const r = c.response;
      await API.fin({action:"register", id:c.id, client:finvB64(r.clientDataJSON), auth:finvB64(r.getAuthenticatorData()), spki:finvB64(r.getPublicKey())});
    } else {
      const c = await navigator.credentials.get({publicKey:{challenge:finvBytes(o.challenge), rpId:o.rpId, allowCredentials:[{type:"public-key", id:finvBytes(o.id), transports:["internal"]}], userVerification:"required", timeout:120000}});
      const r = c.response, a = await API.fin({action:"open", id:c.id, client:finvB64(r.clientDataJSON), auth:finvB64(r.authenticatorData), sig:finvB64(r.signature)});
      if(document.hidden) await new Promise(f=>setTimeout(f, 400));      // the Face ID sheet itself may hide the page for a moment
      if(!document.hidden){ if(a.data){ finv.data = a.data; clearTimeout(finv.timer); finv.timer = setTimeout(finvLock, FINV_MS); } else finv.err = "empty"; }
    }
  }catch(e){ finv.err = e?.name==="NotAllowedError" || e?.name==="AbortError" ? "cancel" : e instanceof TypeError ? "net" : e?.name ? "fail:"+(e.code && typeof e.code==="string" ? e.code : e.name) : "fail"; }
  finv.busy = false; finvDraw(); if(!finv.data) finvPrep(true);
}
const finvEur = n => Math.round(n).toLocaleString("de-DE")+"\u00a0€";
const finvDay = s => /^\d{4}-\d{2}(-\d{2})?$/.test(s||"") ? s.split("-").reverse().join(".") : "?";
function finvErr(){
  const e = finv.err; if(!e) return "";
  const t = e==="net" ? L("No connection to the server. Try again.","Keine Verbindung zum Server. Versuch es noch einmal.") : e==="cancel" ? L("Face ID was cancelled or no passkey was found on this device.","Face ID wurde abgebrochen oder auf diesem Gerät liegt kein Passkey dafür.")
    : e==="empty" ? L("Unlocked, but HQ has not sent any numbers yet.","Entsperrt, aber HQ hat noch keine Zahlen geschickt.") : L("That did not work. Tell HQ: ","Das hat nicht geklappt. Sag HQ: ")+e.replace("fail:","");
  return `<p class="finv-e" role="alert">${esc(t)}</p>`;
}
function finvLine(H){
  if(!Array.isArray(H) || H.length<2) return "";
  const v = H.map(h=>h.netto), lo = Math.min(...v), hi = Math.max(...v), t0 = Date.parse(H[0].d), dt = Date.parse(H.at(-1).d)-t0 || 1;
  const p = H.map(h=>[6+(Date.parse(h.d)-t0)/dt*308, 70-(h.netto-lo)/((hi-lo)||1)*56]), e = p.at(-1);
  return `<div class="finv-c"><h3>${L("Trend","Verlauf")}</h3><svg viewBox="0 0 320 80" role="img" aria-label="${L("Net worth from","Nettovermögen von")} ${finvEur(v[0])} ${L("to","bis")} ${finvEur(v.at(-1))}"><polyline points="${p.map(x=>x.map(n=>n.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="5" fill="var(--accent)"/></svg><div class="finv-r"><span>${finvDay(H[0].d)}</span><span>${finvDay(H.at(-1).d)}</span></div></div>`;
}
function finvHtml(){
  if(!window.API?.fin || !API.configured()) return "";
  const D = finv.data;
  if(!D){
    const can = !!window.PublicKeyCredential, reg = finv.st && !finv.st.enrolled;
    return `<section class="card finv finv-l"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9v1.5M15 9v1.5M12 9v3.5h-1M9 15.5c1.8 1.3 4.2 1.3 6 0"/></svg>
      <h2>${L("Your amounts","Deine Beträge")}</h2><p>${!can ? L("This browser has no Face ID or Touch ID.","Dieser Browser kann kein Face ID oder Touch ID.") : reg ? L("Set up Face ID once, then unlock.","Einmal Face ID einrichten, danach entsperren.") : L("Locked","Gesperrt")}</p>
      ${finvErr()}${can?`<button type="button" class="primary" data-finv="tap" ${finv.busy?"disabled":""}>${reg ? L("Set up Face ID","Face ID einrichten") : L("Unlock with Face ID","Mit Face ID öffnen")}</button>`:""}</section>`;
  }
  const pc = n => Math.max(0, n/D.netto*100), lim = Number(D.grenze)||20, sp = pc(D.spek), over = sp>lim, H = D.hist||[], prev = H.length>1 ? H.at(-2) : null, df = prev ? Math.round(D.netto-prev.netto) : 0;
  const part = (n, v, c) => `<div class="finv-r"><span><i style="background:${c}"></i>${n}</span><b>${finvEur(v)}</b></div>`;
  const N = D.notgroschen, W = D.wohnung;
  return `<section class="card finv"><div class="finv-h"><h2>${L("Net worth","Nettovermögen")}</h2><button type="button" class="ghost" data-finv="lock">${L("Lock","Sperren")}</button></div>
    ${D.test?`<p class="finv-t">${L("Test numbers, not your real money","Testzahlen, nicht dein echtes Geld")}</p>`:""}
    <div class="finv-n">${finvEur(D.netto)}</div>${prev?`<p class="finv-s">${df>=0?"+":"−"}${finvEur(Math.abs(df))} ${L("since","seit")} ${finvDay(prev.d)}</p>`:""}
    <div class="finv-b" aria-hidden="true"><i style="width:${pc(D.sicher)}%;background:var(--accent)"></i><i style="width:${pc(D.kern)}%;background:var(--muted)"></i><i style="width:${sp}%;background:var(--reha)"></i></div>
    ${part(L("Safe","Sicher"), D.sicher, "var(--accent)")}${part(L("Core funds and metals","Breite ETFs und Metalle"), D.kern, "var(--muted)")}${part(L("Speculative","Spekulativ"), D.spek, "var(--reha)")}
    <p class="finv-s">${L("Speculative","Spekulativ")} ${dec(sp)} %, ${L("your limit","deine Grenze")} ${lim} %${over?`: ${finvEur(D.spek-D.netto*lim/100)} ${L("too much","zu viel")}`:""}</p>
    ${N?`<div class="finv-c"><h3>${L("Emergency fund","Notgroschen")}</h3><div class="finv-r"><span>${finvEur(N.ist)} ${L("of","von")} ${finvEur(N.soll)}</span><b>${Math.round(N.ist/N.soll*100)} %</b></div><div class="finv-b" aria-hidden="true"><i style="width:${Math.min(100,N.ist/N.soll*100)}%;background:var(--accent)"></i></div></div>`:""}
    ${W?`<div class="finv-c"><h3>${L("First flat","Erste Wohnung")}</h3><div class="finv-r"><span>${esc(W.text||"")}</span><b>${finvDay(W.termin)}</b></div></div>`:""}
    ${finvLine(H)}
    ${Array.isArray(D.toepfe)&&D.toepfe.length?`<details class="finv-c"><summary>${L("All accounts","Alle Töpfe")}</summary>${D.toepfe.map(t=>`<div class="finv-r"><span>${esc(t.name)}</span><b>${finvEur(t.betrag)}</b></div>`).join("")}</details>`:""}
    <p class="finv-s">${L("Accounts as of","Konten vom")} ${finvDay(D.konten||D.stand)}, ${L("prices as of","Kurse vom")} ${finvDay(D.kurse||D.stand)}.${D.hinweis?" "+esc(D.hinweis):""}</p></section>`;
}
{ const old = finHtml; finHtml = function(){ let h = ""; try{ h = finvHtml(); setTimeout(finvPrep, 0); }catch(e){ console.error(e); } return h + old(); }; }
document.addEventListener("click", e=>{ const b = e.target.closest?.("[data-finv]"); if(!b) return; if(b.dataset.finv==="lock") finvLock(); else finvTap(); });
document.addEventListener("visibilitychange", ()=>{ if(document.hidden) finvLock(); });
window.addEventListener("pagehide", finvLock);
