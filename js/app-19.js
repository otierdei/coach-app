/* ================= Finance page behind Face ID (Oti, 23.12.2026) =================
   The amounts come from the worker (/fin) only after a signed Face ID answer. They are kept in this variable only:
   never in localStorage, logData or the service worker cache. Locked again when the app goes to the background,
   after 5 minutes, or with the button. The traffic light below stays readable without Face ID. */
const FINV_MS = 5*60000;
const finv = {data:null, st:null, opt:null, optAt:0, failAt:0, busy:false, loading:false, err:"", timer:0, view:"home", asking:false, note:"", poll:0};
const finvShown = () => tab==="life" && lifeSeg==="fin";
const finvDraw = () => { if(finvShown()) renderLife(); };
const finvB64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const finvBytes = s => Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")), c=>c.charCodeAt(0));
function finvLock(){ clearTimeout(finv.timer); clearTimeout(finv.poll); finv.note = ""; if(!finv.data) return; finv.data = null; finv.view = "home"; finv.optAt = 0; const v = $("#v-life .finv"); if(v) v.replaceChildren(); finvDraw(); }
// the challenge is fetched before the tap: Safari wants the Face ID call directly in the tap
async function finvPrep(force){
  if(!window.API?.fin || !API.configured() || finv.loading || finv.busy || finv.data) return;
  if(!force && finv.opt && Date.now()-finv.optAt < 4*60000) return;
  if(!force && Date.now()-finv.failAt < 20000) return;                 // offline: no endless retry
  finv.loading = true;
  try{ finv.st = await API.fin({action:"status"}); finv.opt = await API.fin({action:"options"}); finv.optAt = Date.now(); if(finv.err==="net") finv.err = ""; }
  catch(e){ finv.opt = null; finv.err = "net"; finv.failAt = Date.now(); }
  finv.loading = false; finvDraw();
}
// auto = tap on "Money" itself: opens Face ID at once, but never starts the first setup
async function finvTap(auto){
  if(finv.busy || (auto && (finv.data || !API.configured() || !window.PublicKeyCredential))) return;
  finv.busy = true; finv.err = "";
  try{
    if(!finv.opt || Date.now()-finv.optAt > 4.5*60000){ finv.st = await API.fin({action:"status"}); finv.opt = await API.fin({action:"options"}); }
    const o = finv.opt; if(auto && o.kind==="reg"){ finv.busy = false; finvDraw(); return; }
    finv.opt = null; finv.optAt = 0;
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
      if(!document.hidden){ if(a.data){ finv.data = a.data; finv.note = ""; clearTimeout(finv.timer); finv.timer = setTimeout(finvLock, FINV_MS); finvWatch(); } else finv.err = "empty"; }
    }
  }catch(e){ finv.err = e?.name==="NotAllowedError" || e?.name==="AbortError" ? (auto ? "" : "cancel") : e instanceof TypeError ? "net" : e?.name ? "fail:"+(e.code && typeof e.code==="string" ? e.code : e.name) : "fail"; }
  finv.busy = false; finvDraw(); if(!finv.data) finvPrep(true); else if(finv.note==="new") finvArm();
}
/* "Update prices": the worker starts Claude's price run. New amounts still need Face ID, so the page only says when they are there. */
const finvArm = async () => { try{ finv.opt = await API.fin({action:"options"}); finv.optAt = Date.now(); }catch(e){} };      // ready before the tap, see finvPrep
function finvWatch(){
  clearTimeout(finv.poll); if(!finv.data || !finv.st?.run?.running) return;
  finv.poll = setTimeout(async ()=>{ try{ const s = await API.fin({action:"status"}); if(!finv.data) return; if(!s.run.running && s.run.doneAt){ finv.note = "new"; await finvArm(); } finv.st = s; finvDraw(); }catch(e){} finvWatch(); }, 20000);
}
async function finvRefresh(){
  if(finv.asking || !finv.data) return;
  finv.asking = true; finv.note = ""; finvDraw();
  try{ const a = await API.fin({action:"refresh"}); finv.st = {...finv.st, run:a.run}; if(!a.started && !a.run.running) finv.note = a.run.full ? "full" : "wait"; }
  catch(e){ finv.note = e?.code==="unclear" ? "unclear" : e instanceof TypeError ? "net" : "start"; }
  finv.asking = false; finvDraw(); finvWatch();
}
function finvRun(){
  const r = finv.st?.run; if(!r?.on) return "";
  const t = finv.asking ? L("Starting Claude …","Claude wird gestartet …") : finv.note==="new" ? L("New prices are here.","Neue Kurse sind da.")
    : r.running ? L("Claude is looking up the prices. This takes a few minutes, you get a message.","Claude holt gerade die Kurse. Das dauert einige Minuten, du bekommst eine Nachricht.")
    : finv.note==="wait" ? L(`Already updated. Possible again in ${r.wait} min.`,`Schon aktualisiert. Wieder möglich in ${r.wait} Min.`) : finv.note==="full" ? L("Four updates in 24 hours are the limit.","Mehr als vier Aktualisierungen in 24 Stunden gehen nicht.")
    : finv.note==="net" ? L("No connection. Try again.","Keine Verbindung. Versuch es noch einmal.") : finv.note==="unclear" ? L("No clear answer from Claude. Wait for the message, or try again in an hour.","Keine klare Antwort von Claude. Warte auf die Nachricht oder versuch es in einer Stunde wieder.")
    : finv.note==="start" ? L("Claude could not be started. Tell HQ.","Claude ließ sich nicht starten. Sag es HQ.") : r.failed ? L("The last update did not arrive. Tap the arrow to try again.","Die letzte Aktualisierung kam nicht an. Tippe auf den Pfeil, um es noch einmal zu versuchen.") : "";
  return `<div class="finv-run" role="status">${t?`<p>${t}</p>`:""}${finv.note==="new"?`<button type="button" class="primary" data-finv="again">${L("Show with Face ID","Mit Face ID anzeigen")}</button>`:""}</div>`;
}
const finvEur = n => Math.round(n).toLocaleString("de-DE")+"\u00a0€";
const finvDay = s => /^\d{4}-\d{2}(-\d{2})?$/.test(s||"") ? s.split("-").reverse().join(".") : "?";
function finvErr(){
  const e = finv.err; if(!e) return "";
  const t = e==="net" ? L("No connection to the server. Try again.","Keine Verbindung zum Server. Versuch es noch einmal.") : e==="cancel" ? L("Face ID was cancelled or no passkey was found on this device.","Face ID wurde abgebrochen oder auf diesem Gerät liegt kein Passkey dafür.")
    : e==="empty" ? L("Unlocked, but HQ has not sent any numbers yet.","Entsperrt, aber HQ hat noch keine Zahlen geschickt.") : L("That did not work. Tell HQ: ","Das hat nicht geklappt. Sag HQ: ")+e.replace("fail:","");
  return `<p class="finv-e" role="alert">${esc(t)}</p>`;
}
/* Unlocked: same idea as Today and Fitness. First sight = one ring and a few rows, everything else after a tap (finv.view). */
const finvPct = (a, b) => b ? Math.round(a/b*100) : 0;
const finvDays = s => Math.round((new Date(s+"T12:00") - new Date(dateKey(new Date())+"T12:00"))/864e5);
const finvIn = s => { const d = finvDays(s); return d<0 ? L(`${-d} days late`,`${-d} Tage überfällig`) : d===0 ? L("today","heute") : d===1 ? L("tomorrow","morgen") : d<=21 ? L(`in ${d} days`,`in ${d} Tagen`) : finvDay(s); };
// month in which the safe money covers an amount, at the measured growth per month
function finvWhen(D, need){
  const m = Math.ceil((need-D.sicher)/(D.zufluss||0)); if(need<=D.sicher) return {now:true, t:L("possible now","jetzt möglich")};
  if(!isFinite(m) || m<0) return {t:"?"}; const d = new Date((D.konten||D.stand)+"T12:00"); d.setDate(1); d.setMonth(d.getMonth()+m);
  return {t:String(d.getMonth()+1).padStart(2,"0")+"."+d.getFullYear(), m};
}
function finvWeg(D, w){     // reserve + costs of buying + own share + buffer
  const nk = w.preis*(0.065+(w.makler?0.0357:0)), ek = w.preis*(w.ek||0), need = w.monate*D.notgroschen.soll/6 + (w.nkKredit?0:nk) + ek + w.puffer, loan = w.preis-ek+(w.nkKredit?nk:0);
  return {need, loan, rate: loan*(w.zins+0.02)/12, when: finvWhen(D, need)};
}
/* Ticked steps (Oti, 23.12.2026): only id and date in log.finDone, so HQ can read them and no amount leaves the page.
   A step with "task" shares its tick with that task. A monthly step is open again in the next month. */
const finvId = p => p.id || p.t.toLowerCase().replace(/[^a-z0-9]+/g,"-").slice(0,40);
const finvTask = p => p.task && tasksDoc.tasks.find(t=>t.id===p.task);
function finvDone(p){ const t = finvTask(p); if(t) return !!t.done; const d = logData.finDone?.[finvId(p)]; return !!d && (p.wann!=="monatlich" || d.slice(0,7)===dateKey(new Date()).slice(0,7)); }
async function finvTick(id){
  const p = (finv.data?.plan||[]).find(x=>finvId(x)===id); if(!p) return;
  const on = !finvDone(p), t = finvTask(p);
  logData.finDone = {...logData.finDone, [id]: on ? dateKey(new Date()) : ""}; bumpLog();
  if(t){ await Promise.all([setDone(t, on), saveDoc("log", logData)]); finvDraw(); } else { finvDraw(); await saveDoc("log", logData); }
}
const finvSorted = D => (D.plan||[]).filter(p=>!finvDone(p)).sort((a,b)=>(a.due||"9999") < (b.due||"9999") ? -1 : 1);
const finvArt = n => /Breite ETFs|Gold/.test(n) ? "k" : /Spekulativ|N26 Depot/.test(n) ? "x" : "s";
const FINV_C = {s:"var(--accent)", k:"var(--muted)", x:"var(--reha)"};
const finvRow = (n, v, c) => `<div class="finv-r"><span>${c?`<i style="background:${c}"></i>`:""}${n}</span><b>${v}</b></div>`;
const finvGo = (id, n, v, dot) => `<button type="button" data-finv-go="${id}"><span>${n}</span><b>${dot?`<i style="background:${dot}"></i>`:""}${v}</b><em aria-hidden="true">›</em></button>`;
const finvAmp = a => /^gr/i.test(a) ? "var(--rec-g)" : /^ge/i.test(a) ? "var(--rec-y)" : "var(--reha)";
function finvLine(H){
  if(!Array.isArray(H) || H.length<2) return "";
  const v = H.map(h=>h.netto), lo = Math.min(...v), hi = Math.max(...v), t0 = Date.parse(H[0].d), dt = Date.parse(H.at(-1).d)-t0 || 1;
  const p = H.map(h=>[6+(Date.parse(h.d)-t0)/dt*308, 70-(h.netto-lo)/((hi-lo)||1)*56]), e = p.at(-1);
  return `<section class="card finv-c"><h3>${L("Trend","Verlauf")}</h3><svg viewBox="0 0 320 80" role="img" aria-label="${L("Net worth from","Nettovermögen von")} ${finvEur(v[0])} ${L("to","bis")} ${finvEur(v.at(-1))}"><polyline points="${p.map(x=>x.map(n=>n.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="5" fill="var(--accent)"/></svg><div class="finv-r finv-s"><span>${finvDay(H[0].d)}, ${finvEur(v[0])}</span><span>${finvDay(H.at(-1).d)}</span></div></section>`;
}
const FINV_VIEWS = {
  home(D){
    const sp = D.spek/D.netto*100, lim = Number(D.grenze)||20, H = D.hist||[], prev = H.length>1 ? H.at(-2) : null, df = prev ? Math.round(D.netto-prev.netto) : 0, nx = finvSorted(D)[0], Z = (D.ziele||[])[0], N = D.notgroschen, A = D.angebote||[], g = A.filter(a=>/^gr/i.test(a.ampel)).length;
    return `<section class="card finv-top"><div class="finv-ring">${tvRing(230,22,[[D.sicher/D.netto*100,FINV_C.s],[D.kern/D.netto*100,FINV_C.k],[sp,FINV_C.x]],finvEur(D.netto),33)}</div>
      ${prev?`<p class="finv-s finv-mid">${df>=0?"+":"−"}${finvEur(Math.abs(df))} ${L("since","seit")} ${finvDay(prev.d)}</p>`:""}
      <div>${finvRow(L("Safe","Sicher"), finvEur(D.sicher), FINV_C.s)}${finvRow(L("Broad funds and metals","Breite ETFs und Metalle"), finvEur(D.kern), FINV_C.k)}${finvRow(L("Speculative","Spekulativ"), finvEur(D.spek), FINV_C.x)}</div></section>
      ${nx?`<button type="button" class="card finv-next" data-finv-go="plan"><span class="finv-s">${L("Your next step","Dein nächster Schritt")}${nx.due?`, ${finvIn(nx.due)}`:""}</span><strong>${esc(nx.t)}</strong><em aria-hidden="true">›</em></button>`:""}
      <div class="tvline gllist finv-rows">${D.plan?finvGo("plan", L("Plan","Fahrplan"), L(`${finvSorted(D).length} open`,`${finvSorted(D).length} offen`)):""}
      ${Z?finvGo("flat", L("First flat","Erste Wohnung"), `${Math.min(100,finvPct(D.sicher,Z.bedarf))} %`):""}
      ${A.length?finvGo("offers", L("Flats for sale","Angebote"), g?L(`${g} fits`,`${g} passt`):L("none fits","keins passt"), g?"var(--rec-g)":"var(--rec-y)"):""}
      ${N?finvGo("reserve", L("Emergency fund","Notgroschen"), `${dec(N.ist/(N.soll/6))} ${L("months","Monate")}`, N.ist>=N.soll?"var(--rec-g)":"var(--rec-y)"):""}
      ${finvGo("spec", L("Speculative share","Spekulativer Anteil"), `${Math.round(sp)} %`, sp>lim?"var(--reha)":"var(--rec-g)")}
      ${finvGo("accounts", L("Accounts and depots","Konten und Depots"), String((D.toepfe||[]).length))}</div>
      ${finvLine(H)}<p class="finv-s finv-foot">${L("Accounts as of","Konten vom")} ${finvDay(D.konten||D.stand)}, ${L("prices as of","Kurse vom")} ${finvDay(D.kurse||D.stand)}.${D.hinweis?" "+esc(D.hinweis):""}</p>`;
  },
  plan(D){
    const P = finvSorted(D), G = [[L("Now","Jetzt"), P.filter(p=>p.due && finvDays(p.due)<=14)], [L("After that","Danach"), P.filter(p=>p.due && finvDays(p.due)>14)], [L("Ongoing","Laufend"), P.filter(p=>!p.due)]];
    const done = (D.plan||[]).filter(finvDone);
    const step = p => `<li class="finv-st"><button type="button" role="checkbox" aria-checked="${finvDone(p)}" data-finv-tick="${esc(finvId(p))}" aria-label="${esc(p.t)}"><i aria-hidden="true"></i></button><details><summary><span>${esc(p.t)}<small${p.due&&finvDays(p.due)<0?' class="late"':""}>${p.due?finvIn(p.due):esc(p.wann||"")}</small></span></summary><p>${esc(p.d||"")}</p></details></li>`;
    return `${G.filter(g=>g[1].length).map(g=>`<section class="card"><h3>${g[0]}</h3><ul class="finv-l1">${g[1].map(step).join("")}</ul></section>`).join("")}${G.some(g=>g[1].length)?"":`<section class="card"><h3>${L("All steps done","Alle Schritte erledigt")}</h3></section>`}
      ${done.length?`<section class="card"><details class="finv-k"><summary><h3>${L("Done","Erledigt")}</h3><b>${done.length}</b></summary><ul class="finv-l1">${done.map(step).join("")}</ul></details></section>`:""}
      ${D.ziele?`<section class="card"><h3>${L("The road to your flat","Der Weg zur Wohnung")}</h3><ol class="finv-road"><li class="on"><b>${L("Today","Heute")}</b><span>${finvEur(D.sicher)} ${L("safe","sicher")}</span></li>${D.ziele.map(z=>{ const w = finvWhen(D, z.bedarf); return `<li${w.now?' class="on"':""}><b>${w.t}</b><span>${esc(z.n)}<small>${finvEur(z.bedarf)} ${L("needed","nötig")}</small></span></li>`; }).join("")}</ol><p class="finv-s">${L(`At ${finvEur(D.zufluss)} more safe money per month, as measured over 12 months.`,`Gerechnet mit ${finvEur(D.zufluss)} mehr sicherem Geld im Monat, so war es in den letzten 12 Monaten.`)}</p></section>`:""}
      <p class="finv-s finv-foot">${L("HQ sees your ticks at the next monthly check.","HQ sieht deine Häkchen beim nächsten Monatscheck.")}</p>`;
  },
  flat(D){
    const Z = D.ziele[0], p = Math.min(100, finvPct(D.sicher, Z.bedarf)), miss = Z.bedarf-D.sicher, w = finvWhen(D, Z.bedarf);
    return `<section class="card finv-top"><div class="finv-ring">${tvRing(200,22,[[p,"var(--accent)"]],p+" %",46)}</div><h2 class="finv-h2">${miss>0 ? L(`${finvEur(miss)} to go`,`Noch ${finvEur(miss)}`) : L("Goal reached","Ziel erreicht")}</h2><p class="finv-mid">${esc(Z.n)}, ${w.now?w.t:L("expected ","voraussichtlich ")+w.t}</p></section>
      <section class="card"><h3>${L("Four ways to buy","Vier Wege zum Kauf")}</h3><p class="finv-s">${L("Example: flat for","Beispiel: Wohnung für")} ${finvEur((D.wege||[{}])[0]?.preis||0)} ${L("with agent","mit Makler")}</p><ul class="finv-l1">${(D.wege||[]).map(x=>{ const c = finvWeg(D, x); return `<li><details><summary><span>${esc(x.n)}</span><b>${c.when.now?`<i style="background:var(--rec-g)"></i>`:""}${c.when.t}</b></summary><p>${esc(x.d)}</p>${finvRow(L("You need","Du brauchst"), finvEur(c.need))}${finvRow(L("of which reserve","davon Reserve"), `${x.monate} ${L("months","Monate")}`)}${finvRow(L("Loan","Kredit"), finvEur(c.loan))}${finvRow(L("Payment per month","Rate im Monat"), finvEur(c.rate))}</details></li>`; }).join("")}</ul><p class="finv-s">${L("Interest rates are estimates. Whether a bank agrees is still open.","Zinsen sind geschätzt. Ob eine Bank zusagt, ist noch offen.")}</p></section>
      ${D.angebote?.length?`<div class="tvline gllist finv-rows">${finvGo("offers", L("See the flats for sale","Angebote ansehen"), String(D.angebote.length))}</div>`:""}`;
  },
  offers(D){
    const url = u => /^https:\/\//.test(u||"") ? esc(u) : "";
    return `<section class="card"><p class="finv-s">${L("Best finds within 25 km, scan of","Beste Funde im Umkreis von 25 km, Suche vom")} ${finvDay(D.angebote_stand)}</p><ul class="finv-l1">${D.angebote.map(a=>`<li><details><summary><span><i style="background:${finvAmp(a.ampel)}"></i>${esc(a.ort.replace(/ \d{5}$/,"").replace(/^VS$/,"Villingen-Schwenningen"))}${a.neu?` <mark>${L("new","neu")}</mark>`:""}<small>${esc(a.objekt.replace("m2","m²"))}</small></span><b>${finvEur(a.preis)}</b></summary>
      <p>${L("Good","Gut")}: ${esc(a.plus)}<br>${L("Watch out","Achtung")}: ${esc(a.minus)}</p>${finvRow(L("Rent","Miete")+(a.miete_status==="belegt"?"":L(" (estimate)"," (geschätzt)")), finvEur(a.miete))}${finvRow(L("Price in yearly rents","Preis in Jahresmieten"), dec(a.kpf))}${finvRow(L("Per month after interest","Im Monat nach Zinsen"), (a.cf_zins<0?"−":"+")+finvEur(Math.abs(a.cf_zins)))}${url(a.link)?`<a class="ghost" href="${url(a.link)}" target="_blank" rel="noopener noreferrer">${L("Open listing","Anzeige öffnen")}</a>`:""}</details></li>`).join("")}</ul></section>
      ${D.kriterien?`<section class="card"><details class="finv-k"><summary><h3>${L("What a good flat needs","Woran du eine gute Wohnung erkennst")}</h3></summary>${D.kriterien.map(k=>`<div class="finv-kr"><b>${esc(k.kriterium)}</b><span>${esc(k.grenze)}</span></div>`).join("")}</details></section>`:""}
      <p class="finv-s finv-foot">${L("Blue dot: meets all your rules. Yellow: misses one. Red: misses several. Monthly value without repaying the loan, before tax.","Blauer Punkt: erfüllt alle deine Regeln. Gelb: eine fehlt. Rot: mehrere fehlen. Monatswert ohne Tilgung und vor Steuer.")}</p>`;
  },
  reserve(D){
    const N = D.notgroschen, m = N.ist/(N.soll/6);
    return `<section class="card finv-top"><div class="finv-ring">${tvRing(200,22,[[Math.min(100,N.ist/N.soll*100),"var(--accent)"]],dec(m),56)}</div><h2 class="finv-h2">${L(`Covers ${dec(m)} months`,`Reicht für ${dec(m)} Monate`)}</h2><p class="finv-mid">${L("Your goal is 6 months. Do not use it for the flat.","Dein Ziel sind 6 Monate. Nicht für die Wohnung verwenden.")}</p><div>${finvRow(L("You have","Du hast"), finvEur(N.ist))}${finvRow(L("Goal","Ziel"), finvEur(N.soll))}</div></section>`;
  },
  spec(D){
    const sp = D.spek/D.netto*100, lim = Number(D.grenze)||20, over = D.spek-D.netto*lim/100;
    return `<section class="card finv-top"><div class="finv-ring">${tvRing(200,22,[[sp,FINV_C.x]],Math.round(sp)+" %",50)}</div><h2 class="finv-h2">${over>0 ? L(`${finvEur(over)} above your limit`,`${finvEur(over)} über deiner Grenze`) : L("Within your limit","Innerhalb deiner Grenze")}</h2><p class="finv-mid">${L(`Your own limit is ${lim} %. It counts single shares, crypto and sector funds.`,`Deine eigene Grenze ist ${lim}\u00a0%. Dazu zählen Einzelaktien, Krypto und Branchen ETFs.`)}</p><div>${(D.toepfe||[]).filter(t=>finvArt(t.name)==="x").map(t=>finvRow(esc(t.name), finvEur(t.betrag))).join("")}</div></section>`;
  },
  accounts(D){
    return [["s",L("Safe","Sicher"),D.sicher],["k",L("Broad funds and metals","Breite ETFs und Metalle"),D.kern],["x",L("Speculative","Spekulativ"),D.spek]].map(([a,n,v])=>`<section class="card"><div class="finv-r finv-gh"><h3><i style="background:${FINV_C[a]}"></i>${n}</h3><b>${finvEur(v)}</b></div>${(D.toepfe||[]).filter(t=>finvArt(t.name)===a).map(t=>finvRow(esc(t.name), finvEur(t.betrag))).join("")}</section>`).join("");
  }
};
const finvTitle = v => ({plan:L("Plan","Fahrplan"), flat:L("First flat","Erste Wohnung"), offers:L("Flats for sale","Angebote"), reserve:L("Emergency fund","Notgroschen"), spec:L("Speculative","Spekulativ"), accounts:L("Accounts and depots","Konten und Depots")})[v] || L("Your money","Dein Geld");
function finvHtml(){
  if(!window.API?.fin || !API.configured()) return "";
  const D = finv.data;
  if(!D){
    const can = !!window.PublicKeyCredential, reg = finv.st && !finv.st.enrolled;
    return `<section class="card finv finv-l"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9v1.5M15 9v1.5M12 9v3.5h-1M9 15.5c1.8 1.3 4.2 1.3 6 0"/></svg>
      <h2>${L("Your amounts","Deine Beträge")}</h2><p>${!can ? L("This browser has no Face ID or Touch ID.","Dieser Browser kann kein Face ID oder Touch ID.") : reg ? L("Set up Face ID once, then unlock.","Einmal Face ID einrichten, danach entsperren.") : L("Locked","Gesperrt")}</p>
      ${finvErr()}${can?`<button type="button" class="primary" data-finv="tap" ${finv.busy?"disabled":""}>${reg ? L("Set up Face ID","Face ID einrichten") : L("Unlock with Face ID","Mit Face ID öffnen")}</button>`:""}</section>`;
  }
  const v = FINV_VIEWS[finv.view] ? finv.view : "home";
  return `<div class="finv finv-o" lang="${LANG==="de"?"de":"en"}"><div class="glhd">${v!=="home"?`<button type="button" class="rbtn" data-finv-go="home" aria-label="${L("Back","Zurück")}">‹</button>`:""}<h2>${finvTitle(v)}</h2>${v==="home"&&finv.st?.run?.on?`<button type="button" class="rbtn" data-finv="refresh" aria-label="${L("Update prices","Kurse aktualisieren")}" ${finv.asking||finv.st.run.running?"disabled":""}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.5-3.5L3 10M3 5v5h5M4 13a8 8 0 0 0 14.5 3.5L21 14M21 19v-5h-5"/></svg></button>`:""}<button type="button" class="rbtn" data-finv="lock" aria-label="${L("Lock","Sperren")}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3"/></svg></button></div>
    ${v==="home"?finvRun():""}${D.test?`<p class="finv-t">${L("Test numbers, not your real money","Testzahlen, nicht dein echtes Geld")}</p>`:""}${FINV_VIEWS[v](D)}</div>`;
}
{ const old = finHtml; finHtml = function(){ let h = ""; try{ h = finvHtml(); setTimeout(finvPrep, 0); }catch(e){ console.error(e); } return h + old(!!finv.data); }; }
document.addEventListener("click", e=>{ const k0 = e.target.closest?.("[data-finv-tick]"); if(k0 && finv.data){ finvTick(k0.dataset.finvTick); return; }
  const g = e.target.closest?.("[data-finv-go]"); if(g && finv.data){ finv.view = g.dataset.finvGo; renderLife(); window.scrollTo(0,0); $("#v-life .finv [data-finv-go]")?.focus({preventScroll:true}); return; }
  const b = e.target.closest?.("[data-finv]"); if(!b) return; const k = b.dataset.finv; if(k==="lock") finvLock(); else if(k==="refresh") finvRefresh(); else finvTap(); });
document.addEventListener("visibilitychange", ()=>{ if(document.hidden) finvLock(); });
window.addEventListener("pagehide", finvLock);
// challenge ready before "Money" is tapped: when Life opens, when the app comes back, and at the first touch
document.querySelector('nav.tabs [data-tab="life"]')?.addEventListener("click", ()=>finvPrep());
document.addEventListener("visibilitychange", ()=>{ if(!document.hidden && tab==="life") finvPrep(); });
document.addEventListener("pointerdown", e=>{ if(e.target.closest?.('#v-life [data-seg="fin"]')) finvPrep(); });
setTimeout(()=>{ if(tab==="life") finvPrep(); }, 0);
