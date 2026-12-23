/* ================= Today as a glance (Oti, 22.12.2026) =================
   First sight: four rings, a few circles to tick, almost no text. The text comes after a tap on a ring.
   renderToday() still builds every card with its handlers; this layer only sorts the cards into five views
   (data-in on the card, data-tv on #v-today, CSS shows the matching ones) and adds the rings and the big numbers. */
let tv = "home";
const TV_SF = 'font-family="-apple-system,SF Pro Display,Inter,system-ui,sans-serif" font-weight="700" fill="currentColor"';
function tvRing(size, sw, parts, txt, fs){          // parts: [[percent, colour]], one full ring with gaps between several parts
  const r = (size-sw)/2, c = size/2, multi = parts.length>1; let o = 0, g = "";
  for(const [v,col] of parts){ const x = clamp(v,0,100); if(x>0.4) g += `<circle cx="${c}" cy="${c}" r="${r}" stroke="${col}" pathLength="100" stroke-dasharray="0 ${o.toFixed(2)} ${Math.max(.1, multi ? x-1.4 : Math.min(x,99.9)).toFixed(2)} 100"${multi?"":' stroke-linecap="round"'}/>`; o += v; }
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${sw}"${multi?' opacity="0"':""}/><g fill="none" stroke-width="${sw}" transform="rotate(-90 ${c} ${c})">${g}</g><text x="${c}" y="${(c+fs*.36).toFixed(1)}" text-anchor="middle" ${TV_SF} font-size="${fs}" letter-spacing="-.8">${esc(txt)}</text></svg>`;
}
const tvHm = m => `${Math.floor(m/60)}:${pad(Math.round(m)%60)}`;
const onsetRel = o => o==null ? null : o > 720 ? o-1440 : o;       // minutes after midnight, negative before it
function tvData(){
  const now = new Date(), k = dateKey(now), h = health.days[k]||{}, R = recovery(now), lg = logData.days[k]||{}, d = dayFromPlan(now), p = rehaOn();
  const sm = sleepMinFor(k), st = stagesOf(h), s = d.session, def = s ? formDef(s.def, formLevel(k)) : null, dn = def ? doneCount(k, def) : 0;
  return {now, k, h, R, lg, d, p, sm, st, s, def, dn, g:lg.protein||0, pt:profile.proteinTarget, crea: k >= (profile.creatineFrom||"9999") && !lg.crea};
}
function stParts(D){ const t = D.st ? D.st.deep+D.st.rem+D.st.light+D.st.awake : 0;
  return t ? [[D.st.deep/t*100,"var(--s-deep)"],[D.st.rem/t*100,"var(--s-rem)"],[D.st.light/t*100,"var(--s-light)"],[D.st.awake/t*100,"var(--s-awake)"]].filter(x=>x[0]>0) : [[D.sm ? D.sm/profile.asleepNeed*100 : 0,"var(--sleep)"]]; }
function tvAreas(D){
  const rc = {g:"var(--rec-g)",y:"var(--rec-y)",r:"var(--rec-r)"}[D.R.level] || "var(--muted)";
  const tr = D.p ? {n:"Reha", v:`${L("Day","Tag")} ${rehaDay(D.now)}`, parts:[1,2,3,4,5].map(i=>[20, i<=D.p ? "var(--reha)" : "var(--track)"])}
    : {n:"Training", v: D.def ? `${D.dn}/${D.def.total}` : L("Rest","Ruhe"), parts:[[D.def ? D.dn/D.def.total*100 : 0,"var(--strain)"]]};
  return [
    {id:"rec", n:L("Recovery","Erholung"), v:D.R.score==null?"–":String(D.R.score), c:rc, parts:[[D.R.score||0,rc]], fs:34},
    {id:"sleep", n:L("Sleep","Schlaf"), v:D.sm?tvHm(D.sm):"–", c:"var(--sleep)", parts:stParts(D), fs:28},
    {id:"train", n:tr.n, v:tr.v, c:"var(--reha)", parts:tr.parts, fs:tr.v.length>5?21:25},
    {id:"prot", n:"Protein", v:`${D.g} g`, c:"var(--protein)", parts:[[D.g/D.pt*100,"var(--protein)"]], fs:28}];
}
function tvRecHtml(D){
  const {R,h} = D, B = baselines(D.now), sc = R.score, A = 134, arc = `M37 160 A${A} ${A} 0 0 1 305 160`, col = {g:"var(--rec-g)",y:"var(--rec-y)",r:"var(--rec-r)"}[R.level]||"var(--muted)";
  const t = sc==null ? L("No data for last night yet","Noch keine Daten der letzten Nacht") : R.ill ? L("Your body is fighting something","Dein Körper kämpft gerade") : R.level==="g" ? (D.p ? L("Recovered, the ankle still heals","Gut erholt, das Gelenk heilt noch") : L("Well recovered","Gut erholt")) : R.level==="y" ? L("Only half recovered","Nur halb erholt") : L("Your body needs rest","Dein Körper braucht Ruhe");
  const sub = sc==null ? L("Enter how you slept below.","Trag unten ein, wie du geschlafen hast.") : R.ill ? L("Take it very easy today.","Heute ganz ruhig machen.") : D.p ? L("Brace on, leg up often. Only the rehab counts today.","Orthese an, Bein oft hochlegen. Heute zählt nur die Reha.") : R.level==="g" ? L("Your body can take load today.","Heute verträgst du Belastung.") : R.level==="y" ? L("Train, but keep something in reserve.","Trainiere, aber halte etwas zurück.") : L("Walk and sleep early instead of training.","Spazieren und früh schlafen statt Training.");
  const pc = h.hrv && B.hrv ? Math.round((h.hrv/B.hrv-1)*100) : null, dr = h.rhr && B.rhr ? Math.round(h.rhr-B.rhr) : null;
  const stat = (n,v,s) => `<div><span>${n}</span><b>${v}</b><span>${s}</span></div>`;
  const days = [...Array(14)].map((_,i)=>{ const dt = addDays(D.now, i-13), r = i===13 ? R : recovery(dt); return {v:r.score, dt}; });
  return `<svg class="tvarc" viewBox="0 0 342 178" role="img" aria-label="${L("Recovery","Erholung")} ${sc??"–"}"><path d="${arc}" fill="none" stroke="var(--track)" stroke-width="26" stroke-linecap="round"/>${sc?`<path d="${arc}" fill="none" stroke="${col}" stroke-width="26" stroke-linecap="round" pathLength="100" stroke-dasharray="${sc} 100"/>`:""}<text x="171" y="156" text-anchor="middle" ${TV_SF} font-size="84" letter-spacing="-3">${sc??"–"}</text></svg>
    <h2>${t}</h2><p class="tvp">${sub}</p>
    <div class="tvstats">${h.hrv?stat("HRV",`${Math.round(h.hrv)} ms`, pc==null?"":pc===0?L("as usual","wie immer"):`${Math.abs(pc)} % ${pc>0?L("higher","höher"):L("lower","tiefer")}`):""}${h.rhr?stat(L("Resting HR","Ruhepuls"),Math.round(h.rhr), dr==null?"":dr===0?L("as usual","wie immer"):`${Math.abs(dr)} ${dr>0?L("higher","höher"):L("lower","tiefer")}`):""}${D.st?stat(L("Deep and REM","Tief und REM"),tvHm(D.st.deep+D.st.rem),`${L("of","von")} ${tvHm(D.sm)}`):""}</div>
    <div class="tvbars" role="img" aria-label="${L("Recovery, last 14 days","Erholung der letzten 14 Tage")}">${days.map((x,i)=>`<i style="height:${x.v?Math.max(6,Math.round(x.v*.8)):4}px" class="${i===13?"on":""}"></i>`).join("")}</div>
    <div class="tvax"><span>${days[0].dt.toLocaleDateString(L("en-GB","de-DE"),{day:"numeric",month:"short"})}</span><span>${L("14 days","14 Tage")}</span><span>${L("Today","Heute")}</span></div>`;
}
function tvSleepHtml(D){
  const bed = onsetRel(D.d.bed.bed % 1440), on = onsetRel(D.h.onset), prev = [...Array(13)].map((_,i)=>health.days[dateKey(addDays(D.now,-(i+1)))]?.deep).filter(x=>x>0), ad = mean(prev);
  const late = on!=null && on > 45, a = !D.sm ? "" : D.sm < 390 ? L("Slept too short","Zu kurz geschlafen") : D.st && ad && D.st.deep >= ad*1.1 ? L("Deep sleep","Tief geschlafen") : D.st && ad && D.st.deep <= ad*.8 ? L("Little deep sleep","Wenig Tiefschlaf") : L("Slept enough","Genug geschlafen");
  const t = !D.sm ? L("No sleep data yet","Noch keine Schlafdaten") : a + (late ? L(", late start",", spät gestartet") : "");
  const nights = [...Array(7)].map((_,i)=>{ const dt = addDays(D.now,i-6), h = health.days[dateKey(dt)]||{}; return {dt, a:onsetRel(h.onset), b:h.wakeAt}; });
  const lo = Math.min(bed, ...nights.map(n=>n.a).filter(x=>x!=null)) , hi = Math.max(bed+480, ...nights.map(n=>n.b).filter(x=>x!=null)), f = 146/(hi-lo), y = v => Math.round((v-lo)*f);
  const lg = D.st ? [["deep",L("Deep","Tief")],["rem","REM"],["light",L("Light","Leicht")],["awake",L("Awake","Wach")]].map(([q,n])=>`<div><i style="background:var(--s-${q})"></i><span>${n}</span><b>${tvHm(D.st[q])}</b></div>`).join("") : "";
  return `<div class="tvsl">${tvRing(184,23,stParts(D),D.sm?tvHm(D.sm):"–",44)}<div class="tvleg">${lg}</div></div>
    <h2>${t}</h2><p class="tvp">${on!=null?L(`Asleep at ${fmt(on)}. `,`Eingeschlafen um ${fmt(on)}. `):""}${L(`Lights out tonight at ${fmt(D.d.bed.bed)}.`,`Heute Licht aus um ${fmt(D.d.bed.bed)}.`)}</p>
    ${D.h.sq!=null || D.h.eff!=null ? `<div class="tvstats">${[[L("Quality","Qualität"),D.h.sq,L("of 100","von 100")],[L("Efficiency","Effizienz"),D.h.eff!=null?Math.round(D.h.eff)+" %":null,L("of the time in bed","der Zeit im Bett")],[L("Woke up","Aufgewacht"),D.h.wakes!=null?D.h.wakes+"×":null,D.h.nap?L(`${D.h.nap} min nap`,`${D.h.nap} min Nap`):L("in the night","in der Nacht")]].filter(x=>x[1]!=null).map(([n,x,s])=>`<div><span>${n}</span><b>${x}</b><span>${s}</span></div>`).join("")}</div>` : ""}
    <div class="tvax"><span>${L("7 nights","7 Nächte")}</span><span style="color:var(--sleep)">${L("Goal","Ziel")} ${fmt(D.d.bed.bed)}</span></div>
    <div class="tvnights" role="img" aria-label="${L("Sleep times of the last seven nights","Schlafzeiten der letzten sieben Nächte")}"><u style="top:${y(bed)}px"></u>${nights.map((n,i)=>`<span>${n.a!=null&&n.b!=null?`<i class="${i===6?"on":""}" style="top:${y(n.a)}px;height:${Math.max(8,y(n.b)-y(n.a))}px"></i>`:""}</span>`).join("")}</div>
    <div class="tvdays">${nights.map(n=>`<span>${n.dt.toLocaleDateString(L("en-GB","de-DE"),{weekday:"short"}).replace(".","")}</span>`).join("")}</div>`;
}
function tvProtHtml(D){ const r = Math.max(0, D.pt-D.g);
  return `<div class="tvmid">${tvRing(230,26,[[D.g/D.pt*100,"var(--protein)"]],String(D.g),64)}</div><h2>${r?L(`${r} g to go today`,`Noch ${r} g bis heute Abend`):L("Done for today","Für heute geschafft")}</h2><p class="tvp">${L(`Goal ${D.pt} g, last meal by ${fmt(lastMealFor(D.d))}.`,`Ziel ${D.pt} g, letzte Mahlzeit bis ${fmt(lastMealFor(D.d))}.`)}</p>`; }
function tvLayout(){
  const v = $("#v-today"); if(!v || !v.querySelector(":scope > .calmhd")) return;
  const D = tvData(), A = tvAreas(D), hd = v.querySelector(":scope > .calmhd"), put = (sel, where) => v.querySelectorAll(":scope > "+sel).forEach(e=>{ e.dataset.in = where; });
  if(tv!=="home" && tv!=="more" && !A.some(a=>a.id===tv)) tv = "home";
  v.dataset.tv = tv; v.classList.add("tvon");
  put(".calmhd","home"); put(".bhero","more"); put(".tcal","more"); put("#tMore","more"); put(".calm","none"); put(".cprotc","prot"); put(".tcin","rec"); put(".rehac","train"); put(".thero","train"); put("[data-tk-slot]","home");
  v.querySelectorAll(":scope > .card:not([data-in])").forEach(e=>{ if(e.querySelector(".rhythm-row")){ e.dataset.in = "home"; e.classList.add("tvrh"); } });
  const more = v.querySelector("#tMore"); if(more) more.open = true;
  // header: weekday and one round button for the briefing
  const day = D.now.toLocaleDateString(L("en-GB","de-DE"),{weekday:"long"}), br = briefing && briefing.date===D.k, read = br && D.lg.bDone===briefing.date;
  hd.innerHTML = `<div class="tvhd"><h2 class="calmdate">${day}</h2>${br?`<button type="button" class="tvplay ${read?"read":""}" data-bdeck="${read?-1:0}" aria-label="${L("Open the morning briefing","Morgenbriefing öffnen")}"><svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M5 2.5v15l12-7.5z"/></svg></button>`:""}</div>`;
  const el = (cls, where, html, tag) => { const e = document.createElement(tag||"div"); e.className = cls; e.dataset.in = where; e.innerHTML = html; return e; };
  const tiles = el("tvtiles","home", A.map(a=>`<button type="button" data-tv-go="${a.id}" aria-label="${esc(a.n+" "+a.v)}">${tvRing(112,13,a.parts,a.v,a.fs)}<span>${a.n}</span></button>`).join(""));
  const pills = el("tvpills","sub", `<button type="button" data-tv-go="home" aria-label="${L("Overview","Übersicht")}"><svg width="22" height="22" viewBox="0 0 22 22" fill="currentColor" aria-hidden="true"><rect x="2" y="2" width="8" height="8" rx="2.5"/><rect x="12" y="2" width="8" height="8" rx="2.5"/><rect x="2" y="12" width="8" height="8" rx="2.5"/><rect x="12" y="12" width="8" height="8" rx="2.5"/></svg></button>`+A.map(a=>`<button type="button" data-tv-go="${a.id}" aria-pressed="${tv===a.id}"><span>${a.n}</span><b style="color:${a.c}">${esc(a.v)}</b></button>`).join(""));
  v.prepend(pills);
  if(tv==="rec") pills.after(el("tvhero","rec",tvRecHtml(D))); else if(tv==="sleep") pills.after(el("tvhero","sleep",tvSleepHtml(D))); else if(tv==="prot") pills.after(el("tvhero","prot",tvProtHtml(D)));
  hd.after(tiles);
  if(D.p){ const g = gaitHtml(); if(g) v.append(el("card gaitc","train",g)); }
  if(D.crea) tiles.after(el("tvline","home",`<button type="button" data-tv-crea><span class="tvo" aria-hidden="true"></span><span>${L("Creatine 5 g","Kreatin 5 g")}</span></button>`));
  v.append(el("tvline","home",`<button type="button" data-tv-go="more"><span>${L("Calendar and more","Kalender und mehr")}</span><em aria-hidden="true">›</em></button>`));
}
{ const r0 = renderToday; renderToday = function(){ for(const f of ["tasks","rhythm","train"]) if(foldGet(f)) foldSet(f, false);   // these cards have no fold button any more
  r0(); try{ tvLayout(); }catch(e){ console.error(e); const v = $("#v-today"); v.classList.remove("tvon"); v.querySelectorAll(".tvpills,.tvtiles,.tvhero,.tvline").forEach(x=>x.remove()); } }; }
function tvGo(id){ tv = id; render(); window.scrollTo(0,0); const b = $(id==="home" ? "#v-today .tvtiles button" : `#v-today .tvpills [data-tv-go="${id}"]`) || $("#v-today .tvpills button"); b?.focus({preventScroll:true}); }
document.addEventListener("click", e=>{ const g = e.target.closest?.("#v-today [data-tv-go]"); if(g){ tvGo(g.dataset.tvGo); return; }
  if(e.target.closest?.("#v-today [data-tv-crea]")){ $("#creaCheck")?.click(); return; }
  if(e.target.closest?.('nav.tabs button[data-tab="today"]') && tv!=="home"){ tv = "home"; if(tab==="today") render(); } }, true);

/* Swipe left or right between recovery, sleep, training and protein (Oti, 23.12.2026). It stops at both ends.
   Starts at the screen edge belong to the iPhone's own back gesture; fields, figures and side scrolling parts keep their touch. */
{ let sw = null;
  const own = t => { for(let e = t; e && e.id!=="v-today"; e = e.parentElement){ if(e.matches("input,textarea,select,canvas,[contenteditable],[data-noswipe]")) return true; if(e.scrollWidth > e.clientWidth+4 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true; } return false; };
  document.addEventListener("touchstart", e=>{ sw = null; const p = e.touches[0];
    if(e.touches.length!==1 || tab!=="today" || tv==="home" || tv==="more" || p.clientX < 24 || p.clientX > innerWidth-24 || !e.target.closest?.("#v-today") || own(e.target)) return;
    sw = {x:p.clientX, y:p.clientY, t:Date.now()}; }, {passive:true});
  document.addEventListener("touchcancel", ()=>{ sw = null; }, {passive:true});
  document.addEventListener("touchend", e=>{ const s = sw; sw = null; if(!s || e.touches.length || tab!=="today") return;
    const p = e.changedTouches[0], dx = p.clientX-s.x, dy = p.clientY-s.y;
    if(Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy)*1.7 || Date.now()-s.t > 700) return;
    const ids = tvAreas(tvData()).map(a=>a.id), dir = dx<0 ? 1 : -1, to = ids[ids.indexOf(tv)+dir]; if(!ids.includes(tv) || !to) return;
    tvGo(to); const v = $("#v-today"); v.dataset.slide = dir; setTimeout(()=>{ delete v.dataset.slide; }, 260); }, {passive:true}); }

/* Swipe between the main pages (Oti, 23.12.2026): only from the first view of a page; in a finance detail a swipe to the right goes back.
   Order as in the bar below, it stops at both ends. Same limits as above. */
{ const ORDER = ["today","week","fitness","life","tasks"]; let sw = null;
  const own = t => { for(let e = t; e && e!==document.body && !e.matches("section.view"); e = e.parentElement){ if(e.matches("input,textarea,select,canvas,[contenteditable],[data-noswipe]")) return true; if(e.scrollWidth > e.clientWidth+4 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true; } return false; };
  const finSub = () => tab==="life" && lifeSeg==="fin" && !!finv.data && finv.view!=="home";
  const free = () => !trainOpen && $("#sheet")?.hidden!==false && (tab==="today" ? tv==="home" : tab==="progress" ? gl.progress==="home" : tab==="week" || tab==="life" || tab==="tasks");
  document.addEventListener("touchstart", e=>{ sw = null; const p = e.touches[0];
    if(e.touches.length!==1 || p.clientX < 24 || p.clientX > innerWidth-24 || !e.target.closest || e.target.closest("nav.tabs,#sheet,#v-train") || !free() || own(e.target)) return;
    sw = {x:p.clientX, y:p.clientY, t:Date.now(), tab};
    e.target.addEventListener("touchend", end, {passive:true, once:true}); }, {passive:true});      // on the element itself: a page may redraw meanwhile, then nothing reaches the document
  document.addEventListener("touchcancel", ()=>{ sw = null; }, {passive:true});
  function end(e){ const s = sw; sw = null; if(!s || e.touches.length || s.tab!==tab || !free()) return;
    const p = e.changedTouches[0], dx = p.clientX-s.x, dy = p.clientY-s.y;
    if(Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy)*1.7 || Date.now()-s.t > 700) return;
    const dir = dx<0 ? 1 : -1;
    if(finSub()){ if(dir<0){ finv.view = "home"; renderLife(); window.scrollTo(0,0); } return; }
    const to = ORDER[ORDER.indexOf(tab==="progress" ? "fitness" : tab)+dir]; if(!to) return;
    if(to==="today") tv = "home"; if(to==="fitness"){ gl.progress = gl.sleep = "home"; fitSub = "progress"; }
    if(to==="life") finvPrep(); switchTab(to);
    const v = $("#v-"+tab); v.dataset.slide = dir; setTimeout(()=>{ delete v.dataset.slide; }, 260); } }
