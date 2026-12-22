/* ================= Fitness as a glance (Oti, 22.12.2026) =================
   Same idea as Today (app-17): first sight = four rings and a few short rows, everything else after a tap.
   renderProgress() and renderSleep() still build every card with its handlers; glView() only shows the cards of one area.
   gl.progress / gl.sleep = "home" or the id of an area; a trend opens one level deeper ("trends" -> "hrv"). */
const gl = {progress:"home", sleep:"home"};
const GL_AREAS = {
  progress: () => [
    {id:"habits", re:/^(Habits|Gewohnheiten)/, n:L("Habits","Gewohnheiten"), row:1},
    {id:"work", re:/^(Workouts|Trainings)/, n:L("Workouts","Trainings"), row:1},
    {id:"goals", re:/^(Goals|Ziele|Log a test|Test eintragen|Your paces|Deine Tempos|Deine Paces)/, n:L("Goals and tests","Ziele und Tests"), row:1},
    {id:"trends", n:L("Trends","Verlauf"), row:1},
    {id:"pai", re:/^PAI/, n:"PAI"}, {id:"vo2", re:/^VO2max/, n:"VO2max"}, {id:"age", re:/^Oti Age/, n:"Oti Age"},
    {id:"rhr", re:/^(Resting heart rate|Ruhepuls)/, n:L("Resting heart rate","Ruhepuls"), up:"trends", f:"rhr", u:""},
    {id:"hrv", re:/^HRV/, n:"HRV", up:"trends", f:"hrv", u:" ms"},
    {id:"hrn", re:/^(Night pulse|Nachtpuls)/, n:L("Night pulse","Nachtpuls"), up:"trends", f:"hrn", u:""},
    {id:"rr", re:/^(Breathing rate|Atemfrequenz)/, n:L("Breathing at night","Atmung nachts"), up:"trends", f:"rr", u:"", d:1},
    {id:"strain", re:/^(Strain|Belastung)/, n:L("Strain","Belastung"), up:"trends"},
    {id:"gait", re:/^(Gait|Gangbild)/, n:L("Gait","Gangbild"), up:"trends"},
    {id:"kcal", re:/^(Active calories|Aktive Kalorien)/, n:L("Active calories","Aktive Kalorien"), up:"trends", f:"kcal", u:" kcal"},
    {id:"weight", re:/^(Weight|Gewicht)/, n:L("Weight","Gewicht"), up:"trends", f:"weight", u:" kg", d:1}],
  sleep: () => [
    {id:"nights", re:/^(Nights|Nächte)/, n:L("Single nights","Einzelne Nächte"), row:1},
    {id:"rhythm", re:/^(Rhythm|Rhythmus)/, n:L("Rhythm, last 14 nights","Rhythmus, 14 Nächte"), row:1},
    {id:"moves", re:/^(What moves|Was deine)/, n:L("What moves your recovery","Was deine Erholung bewegt"), row:1},
    {id:"plan", re:/^(This week|Diese|Die Nächte)/, n:L("Plan and sleep rules","Plan und Schlafregeln"), row:1}]};
const glLast = f => { const e = Object.entries(health.days).filter(([,v])=>v[f]).sort().pop(); return e ? e[1][f] : null; };
function glTiles(){
  const D = tvData(), P = paiWeek(new Date()), V = vo2Estimate(), A = otiAge();
  const t = [{go:"sleep", n:L("Sleep","Schlaf"), v:D.sm?tvHm(D.sm):"–", parts:stParts(D), fs:28}, {go:"pai", n:"PAI", v:String(P.value), parts:[[P.value,"var(--reha)"]], fs:32}];
  if(V) t.push({go:"vo2", n:"VO2max", v:V.value.toFixed(0), parts:[[(V.value-30)/35*100,"var(--steps)"]], fs:32});
  if(A) t.push({go:"age", n:"Oti Age", v: A.age!=null ? A.age.toFixed(0) : `${A.delta>0?"+":"−"}${dec(Math.abs(A.delta))}`, parts:[[clamp(60-A.delta*8,8,100),"var(--protein)"]], fs:28});
  return t.map(a=>`<button type="button" data-gl-go="${a.go}" aria-label="${esc(a.n+" "+a.v)}">${tvRing(112,13,a.parts,a.v,a.fs)}<span>${a.n}</span></button>`).join("");
}
const dec = x => { const s = x.toFixed(1); return LANG==="de" ? s.replace(".",",") : s; };
const glRow = (id, n, v) => `<button type="button" data-gl-go="${id}"><span>${n}</span>${v?`<b>${v}</b>`:""}<em aria-hidden="true">›</em></button>`;
function glView(key){
  const v = $("#v-"+key); if(!v || !v.firstElementChild) return;
  const A = GL_AREAS[key](), cards = [...v.querySelectorAll(":scope > .card")], cur0 = gl[key];
  for(const c of cards){ const h = (c.querySelector("h3")?.textContent||"").trim(); c.dataset.gl = A.find(a=>a.re && a.re.test(h))?.id || (key==="sleep" ? "plan" : "goals"); }
  const has = id => cards.some(c=>c.dataset.gl===id), cur = cur0==="home" || cur0==="trends" || has(cur0) ? cur0 : "home"; gl[key] = cur;
  for(const c of cards) c.style.display = c.dataset.gl===cur ? "" : "none";
  v.classList.toggle("glone", cards.filter(c=>c.dataset.gl===cur).length===1);   // one card: the page title already names it
  const a = A.find(x=>x.id===cur), head = v.firstElementChild, title = a ? a.n : key==="sleep" ? L("Sleep","Schlaf") : "Fitness", back = cur!=="home" || key==="sleep";
  head.className = "glhd"; head.removeAttribute("style");
  head.innerHTML = `${back?`<button type="button" class="rbtn" data-gl-back aria-label="${L("Back","Zurück")}">‹</button>`:""}<h2>${title}</h2>`;
  const el = (cls, html) => { const e = document.createElement("div"); e.className = cls+" glx"; e.innerHTML = html; return e; };
  if(cur==="home"){
    const rows = el("tvline gllist", A.filter(x=>x.row && (x.id==="trends" || has(x.id))).map(x=>glRow(x.id, x.n)).join(""));
    if(key==="sleep"){ head.after(el("tvhero", tvSleepHtml(tvData()))); v.querySelector(":scope > .tvhero").after(rows); }
    else { const t = el("tvtiles", glTiles()); head.after(t); t.after(rows); }
  } else if(cur==="trends"){
    head.after(el("tvline gllist", A.filter(x=>x.up==="trends" && has(x.id)).map(x=>{ let q = x.f ? glLast(x.f) : null; if(Array.isArray(q)) q = mean(q); return glRow(x.id, x.n, q==null ? "" : (x.d ? dec(Number(q)) : Math.round(q)) + (x.u||"")); }).join("")));
  }
}
function glGo(key, id){ gl[key] = id; if(tab!==key) switchTab(key); else { render(); window.scrollTo(0,0); } $(`#v-${key} [data-gl-back], #v-${key} [data-gl-go]`)?.focus({preventScroll:true}); }
function glSafe(key){ try{ glView(key); }catch(e){ console.error(e); const v = $("#v-"+key); v.querySelectorAll(".glx").forEach(x=>x.remove()); v.querySelectorAll(":scope > .card").forEach(c=>{ c.style.display = ""; }); } }
{ const rp = renderProgress, rs = renderSleep;
  renderProgress = function(){ rp(); try{ const g = gaitHtml(); if(g) $("#v-progress").insertAdjacentHTML("beforeend", `<div class="card gaitc">${g}</div>`); }catch(e){ console.error(e); } glSafe("progress"); }; renderSleep = function(){ rs(); glSafe("sleep"); };
}
document.addEventListener("click", e=>{ const q = s => e.target.closest?.(s), key = tab;
  if(q('nav.tabs button[data-tab="fitness"]')){ gl.progress = gl.sleep = "home"; fitSub = "progress"; return; }
  if(key!=="progress" && key!=="sleep") return;
  const g = q("[data-gl-go]"); if(g){ const id = g.dataset.glGo; if(id==="sleep") glGo("sleep","home"); else glGo(key, id); return; }
  if(q("[data-gl-back]")){ const a = GL_AREAS[key]().find(x=>x.id===gl[key]); if(key==="sleep" && gl.sleep==="home"){ glGo("progress","home"); } else glGo(key, a?.up || "home"); }
}, true);
