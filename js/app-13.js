/* ================= morning briefing as swipe cards (Oti 01.12.2026) =================
   Oti is visual: the briefing opens as cards to swipe through, the last card is an overview
   that stays reachable all day from the Today tab. Data: briefing doc (lines, headsUp, tips,
   optional headline and tasks) plus last night's sleep stages from the health doc. */
const BD_TAG = /\s*\[(Certain|Likely|Guessing)\]\s*/gi;
function bdClean(s){ return String(s||"").replace(BD_TAG," ").replace(/\s+/g," ").trim(); }
function bdTagOf(s){ const m = String(s||"").match(/\[(Certain|Likely|Guessing)\]/i); return m ? m[1] : ""; }
function bdTime(s){ const m = String(s||"").match(/\b(\d{1,2}:\d{2})\b/); return m ? m[1] : ""; }
// split on commas that are not inside brackets: "Draft (reread, 15 min), Pray" -> 2 items
function bdSplit(s){ const out = []; let depth = 0, cur = ""; for(const ch of s){ if(ch==="(") depth++; if(ch===")") depth = Math.max(0, depth-1); if(ch==="," && !depth){ out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out.map(x=>x.trim()).filter(Boolean); }

function bdParse(b){
  const lines = (b.lines && b.lines.length ? b.lines : String(b.text||"").split(/\n+/)).filter(Boolean);
  const pre = re => lines.find(x=>re.test(x)) || "";
  const KEY = /^(RECOVERY|SESSION|MUSIC|TASKS|WEEK|MAIL|HEADS UP|TIPS|TONIGHT|YESTERDAY|FAST DAY|ILLNESS RISK)\b/i;
  const first = lines.find(x=>!KEY.test(x)) || "";
  const P = {headline: bdClean(b.headline || first), headTag: bdTagOf(first)};
  const rec = pre(/^RECOVERY\b/i).match(/^RECOVERY\s+(\d+)\s*%\s*(Green|Yellow|Red)?\s*:?\s*(.*)$/i);
  if(rec) P.rec = {score:Number(rec[1]), level:({green:"g",yellow:"y",red:"r"})[String(rec[2]||"").toLowerCase()]||"", text: bdClean(rec[3])};
  const ses = pre(/^SESSION\b/i).replace(/^SESSION\s*/i,"");
  if(ses){ const i = ses.indexOf(":"), dot = ses.indexOf(". "); const cut = i>0 && (dot<0 || i<dot) ? i : dot;
    P.ses = cut>0 ? {name: bdClean(ses.slice(0,cut)), text: bdClean(ses.slice(cut+1))} : {name: bdClean(ses), text:""}; }
  const tk = pre(/^TASKS\b/i).replace(/^TASKS\s*/i,"");
  if(Array.isArray(b.tasks) && b.tasks.length) P.tasks = b.tasks.slice(0,3).map(t=>typeof t==="string" ? {t:bdClean(t), n:""} : {t:bdClean(t.t||t.title), n:bdClean(t.next||"")});
  else if(tk){ const main = tk.split(/\s*·\s*/)[0];
    P.tasks = bdSplit(bdClean(main)).slice(0,3).map(x=>{ const m = x.match(/^(.*?)\s*\((.*)\)\s*$/); return m ? {t:m[1], n:m[2]} : {t:x, n:""}; }); }
  const od = tk.match(/(\d+)\s+overdue/i); P.overdue = od ? Number(od[1]) : 0;
  const hu = pre(/^HEADS UP\b/i).replace(/^HEADS UP\s*/i,"");
  P.heads = (b.headsUp && b.headsUp.length ? b.headsUp : hu ? hu.split(/(?<=\])\s+|\.\s+(?=[A-Z])/) : [])
    .map(x=>({time: bdTime(x), tag: bdTagOf(x), t: bdClean(x).replace(/\.$/,"")})).filter(x=>x.t);
  P.tips = (b.tips && b.tips.length ? b.tips : pre(/^TIPS\b/i).replace(/^TIPS\s*/i,"").split(/\s*\d\)\s*/))
    .map(x=>bdClean(String(x).replace(/^\d\)\s*/,""))).filter(Boolean).map(x=>({time: bdTime(x), t: x.replace(/\.$/,"")}));
  const tn = pre(/^TONIGHT\b/i);
  const g = re => (tn.match(re)||[])[1] || "";
  P.night = {coffee: g(/coffee until\s+(\d{1,2}:\d{2})/i), meal: g(/last meal\s+(\d{1,2}:\d{2})/i), lights: g(/lights out\s+(\d{1,2}:\d{2})/i)};
  P.more = lines.filter(x=>/^(FAST DAY|ILLNESS RISK|MUSIC|MAIL|WEEK|YESTERDAY)\b/i.test(x)).map(x=>{ const m = x.match(/^(FAST DAY|ILLNESS RISK|MUSIC|MAIL|WEEK|YESTERDAY)\s*:?\s*(.*)$/i); return {k: m[1], t: bdClean(m[2])}; });
  return P;
}

function bdRing(pct, col, size, sw, inner){
  const r = 50 - sw/2, c = 2*Math.PI*r, p = Math.max(0, Math.min(1, pct||0));
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true"><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--track)" stroke-width="${sw}"/><circle cx="50" cy="50" r="${r}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${(c*p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 50 50)"/>${inner||""}</svg>`;
}
const BD_SC = {deep:"var(--s-deep)", rem:"var(--s-rem)", light:"var(--s-light)", awake:"var(--s-awake)"};
function bdHM(m){ m = Math.round(m||0); return `${Math.floor(m/60)} h ${pad(m%60)}`; }

function bdCards(){
  const b = briefing, P = bdParse(b), now = new Date(), k = dateKey(now), R = recovery(now);
  const lvl = P.rec?.level || R.level || "none", score = P.rec ? P.rec.score : R.score;
  const lvlName = ({g:L("Green","Grün"), y:L("Yellow","Gelb"), r:L("Red","Rot")})[lvl] || "";
  const col = REC_COLOR[lvl] || "var(--muted)";
  const h = health.days[k]||{}, st = stagesOf(h), sm = h.sleepMin || (st ? st.deep+st.rem+st.light : 0);
  const cards = [];
  const card = (topic, body, cls) => cards.push({topic, html:`<section class="bd-c ${cls||""}" aria-roledescription="${L("card","Karte")}"><span class="bd-k">${topic}</span>${body}</section>`});
  // 1 today
  card(L("Today","Heute"), `<h2 class="bd-h1" data-notr>${esc(P.headline)}</h2><div class="bd-grow">
    ${score!=null ? `<div class="bd-ring">${bdRing(score/100, col, 180, 10, `<text x="50" y="52" text-anchor="middle" font-size="22" font-weight="700" fill="var(--ink)">${score}%</text><text x="50" y="66" text-anchor="middle" font-size="8" fill="var(--muted)">${L("Recovery","Erholung")}</text>`)}</div>
    <span class="bd-pill" style="--c:${col}">${lvlName}</span>` : ""}
    ${P.rec?.text ? `<p class="bd-say" data-notr>${esc(P.rec.text)}</p>` : ""}</div>`);
  // 2 sleep
  if(st || sm){
    const tot = st ? (st.deep+st.rem+st.light+st.awake)||1 : 1, slept = st ? st.deep+st.rem+st.light : sm;
    const dp = st ? st.deep/((st.deep+st.rem+st.light)||1) : 0, rp = st ? st.rem/((st.deep+st.rem+st.light)||1) : 0;
    const verdict = !st ? "" : st.awake>30 ? L("broken night","unruhige Nacht") : dp>=.18 ? L("strong deep sleep","starker Tiefschlaf") : dp<.12 ? L("little deep sleep","wenig Tiefschlaf") : rp<.15 ? L("little REM","wenig REM") : L("solid stages","solide Phasen");
    const parts = st ? [["deep",L("Deep","Tief")],["rem","REM"],["light",L("Light","Leicht")],["awake",L("Awake","Wach")]] : [];
    const nights = [...Array(7)].map((_,i)=>{ const d = addDays(now, i-6), x = stagesOf(health.days[dateKey(d)]); return {d, x, m: health.days[dateKey(d)]?.sleepMin||0}; });
    const max = Math.max(540, ...nights.map(n=>n.x ? n.x.deep+n.x.rem+n.x.light+n.x.awake : n.m));
    const need = profile.asleepNeed || 450;
    const day = d => d.toLocaleDateString(LANG==="de"?"de-DE":"en-GB", {weekday:"short"}).replace(".","");
    card(L("Sleep","Schlaf"), `<h2 class="bd-h2">${bdHM(slept)}${verdict?`, ${verdict}`:""}</h2>
      ${st ? `<div class="bd-stage" role="img" aria-label="${parts.map(p=>`${p[1]} ${st[p[0]]} min`).join(", ")}">${parts.map(p=>`<i style="width:${(st[p[0]]/tot*100).toFixed(1)}%;background:${BD_SC[p[0]]}"></i>`).join("")}</div>
      <div class="bd-leg">${parts.map(p=>`<span><i style="background:${BD_SC[p[0]]}"></i>${p[1]} ${st[p[0]]} min${p[0]!=="awake"?` · ${Math.round(st[p[0]]/((st.deep+st.rem+st.light)||1)*100)}%`:""}</span>`).join("")}</div>` : ""}
      <div><div class="bd-sub">${L("Last 7 nights","Letzte 7 Nächte")} · ${L("line","Linie")} = ${bdHM(need).replace(" h ",":")} h</div>
      <div class="bd-bars"><i class="bd-goal" style="bottom:${(need/max*100).toFixed(1)}%"></i>${nights.map(n=>{ const x = n.x; if(!x) return `<div class="bd-bar" style="height:${(n.m/max*100).toFixed(1)}%"><i style="flex:1;background:var(--s-light)"></i></div>`;
        return `<div class="bd-bar" style="height:${((x.deep+x.rem+x.light+x.awake)/max*100).toFixed(1)}%">${["deep","rem","light","awake"].map(s=>`<i style="flex:${x[s]};background:${BD_SC[s]}"></i>`).join("")}</div>`; }).join("")}</div>
      <div class="bd-bl">${nights.map((n,i)=>i===6?`<b>${esc(day(n.d))}</b>`:`<span>${esc(day(n.d))}</span>`).join("")}</div></div>`);
  }
  // 3 training
  if(P.ses){ const rest = /^(rest|day off|ruhe|fast day)/i.test(P.ses.name);
    const tm = bdTime(P.ses.name), nm = P.ses.name.replace(/^\d{1,2}:\d{2}\s*/,"");
    const tom = P.ses.text.match(/Tomorrow\s+(\d{1,2}:\d{2})\s+(.*?)(\.|$)/i);
    card(L("Training","Training"), `<div class="bd-grow"><div class="bd-big" data-notr>${esc(rest ? L("Rest day","Ruhetag") : nm)}</div>
      ${tm ? `<div class="bd-say" style="text-align:center"><b>${esc(tm)}</b></div>` : ""}
      ${P.ses.text && !tom ? `<p class="bd-say" style="text-align:center" data-notr>${esc(P.ses.text)}</p>` : ""}
      ${tom ? `<div class="bd-next"><div class="bd-cd">${L("Tom.","Morgen")}<br>${esc(tom[1])}</div><div data-notr><b>${esc(tom[2].replace(/\s*\(.*\)/,""))}</b>${/key/i.test(tom[2])?`<br><span class="bd-say" style="font-size:15px">${L("Key session","Schlüsseleinheit")}</span>`:""}</div></div>` : ""}</div>`);
  }
  // 4 tasks
  if(P.tasks && P.tasks.length) card(L("Top 3 tasks","Top 3 Aufgaben"), `<div class="bd-list">${P.tasks.map(t=>`<div class="bd-task"><span class="bd-box" aria-hidden="true"></span><div data-notr><b>${esc(t.t)}</b>${t.n?`<br><span class="bd-say" style="font-size:14px">${esc(t.n)}</span>`:""}</div></div>`).join("")}
    ${P.overdue ? `<button type="button" class="bd-warn" data-bdtasks>${P.overdue} ${L("overdue","überfällig")} ›</button>` : ""}</div>`);
  // 5 heads up
  if(P.heads.length) card(L("Watch out","Achtung"), `<div>${P.heads.map(x=>`<div class="bd-row"><span class="bd-t" style="color:${x.time?"var(--rec-y)":"var(--rec-r)"}">${esc(x.time||L("today","heute"))}</span><span data-notr>${esc(x.t)}${x.tag?` <em class="bd-tag">${esc(x.tag)}</em>`:""}</span></div>`).join("")}</div>`);
  // 6 tips
  if(P.tips.length) card(L("Tips","Tipps"), `<div>${P.tips.map(x=>`<div class="bd-row"><span class="bd-t" style="color:var(--sage)">${esc(x.time||L("always","immer"))}</span><span data-notr>${esc(x.t)}</span></div>`).join("")}</div>`);
  // 7 more (music, mail, week, fast day) only when the briefing has them
  if(P.more.length) card(L("Also today","Außerdem"), `<div>${P.more.map(x=>`<div class="bd-row"><span class="bd-t" style="font-size:13px">${esc(x.k)}</span><span data-notr>${esc(x.t)}</span></div>`).join("")}</div>`);
  // 8 tonight
  const N = P.night, ic = {
    coffee:`<svg viewBox="0 0 24 24"><path d="M4 9h12v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path d="M16 11h2a2 2 0 0 1 0 4h-2"/></svg>`,
    meal:`<svg viewBox="0 0 24 24"><path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 2-2 6 0 8v10"/></svg>`,
    lights:`<svg viewBox="0 0 24 24"><path d="M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z"/></svg>`};
  if(N.coffee || N.meal || N.lights) card(L("Tonight","Heute Abend"), `<div class="bd-grow"><div class="bd-tiles">
    ${[["coffee",L("Last coffee","Letzter Kaffee")],["meal",L("Last meal","Letzte Mahlzeit")],["lights",L("Lights out","Licht aus")]].filter(x=>N[x[0]]).map(x=>`<div class="bd-tile">${ic[x[0]]}<b>${esc(N[x[0]])}</b><span>${x[1]}</span></div>`).join("")}</div></div>`);
  // last: overview, the page that stays all day
  const ov = [];
  ov.push(`<div class="bd-ovs bd-ovr">${score!=null?bdRing(score/100, col, 54, 14, ""):""}<div><b>${score!=null?`${score}% ${lvlName}`:""}</b>${sm?` · ${bdHM(st?st.deep+st.rem+st.light:sm)} ${L("sleep","Schlaf")}`:""}${P.ses?`<br><span class="bd-say" style="font-size:14px" data-notr>${esc(P.ses.name)}${P.ses.text?` · ${esc(P.ses.text)}`:""}</span>`:""}</div></div>`);
  if(P.tasks?.length) ov.push(`<div class="bd-ovs"><div class="bd-sub">${L("Tasks","Aufgaben")}</div><span data-notr>${P.tasks.map(t=>esc(t.t)).join(" · ")}</span></div>`);
  if(P.heads.length) ov.push(`<div class="bd-ovs"><div class="bd-sub">${L("Watch out","Achtung")}</div><span data-notr>${P.heads.map(x=>`${x.time?`<b>${esc(x.time)}</b> `:""}${esc(x.t)}`).join(" · ")}</span></div>`);
  if(P.tips.length) ov.push(`<div class="bd-ovs"><div class="bd-sub">${L("Tips","Tipps")}</div><span data-notr>${P.tips.map(x=>esc(x.t)).join(" · ")}</span></div>`);
  if(P.more.length) ov.push(`<div class="bd-ovs"><div class="bd-sub">${L("Also today","Außerdem")}</div><span data-notr>${P.more.map(x=>`<b>${esc(x.k)}</b> ${esc(x.t)}`).join(" · ")}</span></div>`);
  if(N.coffee || N.meal || N.lights) ov.push(`<div class="bd-ovs"><div class="bd-sub">${L("Tonight","Heute Abend")}</div>${[[N.coffee,L("coffee until","Kaffee bis")],[N.meal,L("last meal","Essen")],[N.lights,L("lights out","Licht aus")]].filter(x=>x[0]).map(x=>`${x[1]} <b>${esc(x[0])}</b>`).join(" · ")}</div>`);
  ov.push(`<div class="bd-ovs"><div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="ghost" id="bdSpeak">▶ Play</button></div><label class="f" style="grid-template-columns:auto 1fr;align-items:center;gap:8px;margin-top:8px">Voice<select id="voiceSel" aria-label="Briefing voice"></select></label></div>`);
  card(L("Overview","Übersicht"), `<h2 class="bd-h2">${L("Your day at a glance","Dein Tag auf einen Blick")}</h2>${ov.join("")}`, "bd-ov");
  return cards;
}

function openBriefDeck(start){
  if(!briefing) return;
  closeBriefDeck();
  const cards = bdCards(), last = cards.length-1;
  const wrap = document.createElement("div");
  wrap.id = "bdeck"; wrap.className = "bdeck"; wrap.setAttribute("role","dialog"); wrap.setAttribute("aria-modal","true"); wrap.setAttribute("aria-label", L("Morning briefing","Morgenbriefing"));
  wrap.innerHTML = `<div class="bd-shell"><div class="bd-top">${cards.map((c,i)=>`<button type="button" aria-label="${esc(c.topic)}"></button>`).join("")}</div>
    <div class="bd-meta"><span>${L("Morning briefing","Morgenbriefing")}${briefing.time?` · ${esc(briefing.time)}`:""}</span><span id="bdCnt"></span><button type="button" class="ghost bd-x" id="bdClose" aria-label="${L("Close","Schließen")}">✕</button></div>
    <div class="bd-deck" id="bdDeck" tabindex="0">${cards.map(c=>c.html).join("")}</div>
    <div class="bd-nav"><button type="button" class="ghost" id="bdPrev">${L("Back","Zurück")}</button><button type="button" class="primary" id="bdNext">${L("Next","Weiter")}</button></div></div>`;
  document.body.appendChild(wrap); document.body.style.overflow = "hidden";
  if(typeof translateDom === "function" && LANG==="de") try{ translateDom(wrap); }catch(e){}
  const deck = wrap.querySelector("#bdDeck"), segs = [...wrap.querySelectorAll(".bd-top button")], cnt = wrap.querySelector("#bdCnt"), nx = wrap.querySelector("#bdNext"), pv = wrap.querySelector("#bdPrev");
  let cur = 0;
  const go = i => { i = Math.max(0, Math.min(last, i)); deck.scrollTo({left: i*deck.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"}); };
  const upd = () => { cur = Math.round(deck.scrollLeft / Math.max(1, deck.clientWidth)); segs.forEach((s,i)=>s.classList.toggle("on", i<=cur)); cnt.textContent = `${cur+1} / ${cards.length}`; nx.textContent = cur===last ? L("Done","Fertig") : L("Next","Weiter"); pv.disabled = cur===0; };
  deck.addEventListener("scroll", ()=>requestAnimationFrame(upd), {passive:true});
  segs.forEach((s,i)=>s.onclick = ()=>go(i));
  pv.onclick = ()=>go(cur-1);
  nx.onclick = ()=>{ if(cur===last){ closeBriefDeck(); if(typeof briefingDone==="function") briefingDone(); } else go(cur+1); };
  wrap.querySelector("#bdClose").onclick = closeBriefDeck;
  wrap.querySelector("[data-bdtasks]")?.addEventListener("click", ()=>{ closeBriefDeck(); const t = document.querySelector('[data-tab="tasks"]'); if(t) t.click(); });
  const sp = wrap.querySelector("#bdSpeak"); if(sp) sp.onclick = ()=>speakBriefing(sp);
  fillVoices();
  wrap.addEventListener("keydown", e=>{ if(e.key==="ArrowRight"){ e.preventDefault(); go(cur+1); } if(e.key==="ArrowLeft"){ e.preventDefault(); go(cur-1); } if(e.key==="Escape") closeBriefDeck(); });
  requestAnimationFrame(()=>{ deck.scrollLeft = (start<0 ? last : Math.min(start||0, last)) * deck.clientWidth; upd(); wrap.querySelector("#bdClose").focus(); });
}
function closeBriefDeck(){ const w = document.getElementById("bdeck"); if(!w) return; try{ window.speechSynthesis?.cancel(); }catch(e){} w.remove(); document.body.style.overflow = ""; }
document.addEventListener("click", e=>{ const t = e.target.closest?.("[data-bdeck]"); if(t){ e.preventDefault(); openBriefDeck(Number(t.dataset.bdeck)); } });
