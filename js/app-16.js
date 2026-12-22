/* ================= rehab plan (Oti, 22.12.2026) =================
   Ankle sprain on the right, 20.12.2026 (X-ray without a fracture, brace for 4 to 6 weeks, crutches).
   While it runs it replaces the training plan: weekPlan() calls rehaApply() last, so runs, legs, jumps and football drop out.
   Five phases. A phase has an earliest date AND checks; Oti confirms the step himself, one check is always "doctor or physio agreed".
   Nothing moves on by date alone. Days in the future show the phase that is possible by then.
   Sources: JOSPT guideline 2021 (brace, progressive weight bearing, exercise: grade A), week scheme of Klinikum Ingolstadt for a
   lateral ligament tear (running and turns are later here on purpose), PAASS consensus 2021 for the return to sport checks. */
const REHA = {injury:"2026-12-20", from:"2026-12-22", end:"2027-03-01",
  start:["2026-12-20","2026-12-28","2027-01-11","2027-02-01","2027-02-15"],
  // no upper body session on these days (Christmas, holidays and the last day of vacation); the short ankle routine stays
  light:["2026-12-25","2027-01-01","2027-01-04"]};
const RL = (en, de) => L(en, de);
function rehaState(){ return logData.reha || {phase:1, hist:[{p:1, k:REHA.injury}], ok:{}}; }
function rehaDay(date){ return Math.round((fromKey(dateKey(date)) - fromKey(REHA.injury)) / 864e5); }
function rehaByDate(k){ let p = 1; REHA.start.forEach((s,i)=>{ if(k >= s) p = i+1; }); return p; }
// phase of a day: past and today as confirmed, future at the earliest possible phase; 0 = no rehab
function rehaPhase(date){
  const k = dateKey(date), S = rehaState(), today = coachToday();
  if(k < REHA.from || (S.done && k >= S.done)) return 0;
  if(k <= today) return (S.hist||[]).filter(h=>h.k <= k).reduce((p,h)=>Math.max(p,h.p), 1);
  if(k >= REHA.end) return 0;
  return Math.max(S.phase||1, rehaByDate(k));
}
function rehaOn(){ return rehaPhase(fromKey(coachToday())); }
function rehaSig(){ return "reha:"+LANG+JSON.stringify(logData.reha||{}); }
const PHASES = () => [
  {n:RL("Protect","Schützen"), goal:RL("Calm the swelling, keep the rest of the body strong.","Schwellung beruhigen, den Rest des Körpers stark halten."),
   rules:[RL("Brace as your doctor told you, day and night unless told otherwise.","Orthese so tragen, wie dein Arzt es gesagt hat, ohne andere Ansage Tag und Nacht."), RL("Full weight is allowed (your doctor), as far as pain lets you. Crutches while you limp.","Voll belasten ist erlaubt (dein Arzt), so weit der Schmerz es zulässt. Gehstützen, solange du hinkst."), RL("No running, no jumps, never roll the foot inwards.","Kein Laufen, keine Sprünge, den Fuß nie nach innen kippen.")],
   gate:[RL("The swelling is clearly going down","Die Schwellung geht deutlich zurück"), RL("Standing on it in the brace hurts 3 of 10 at most","Auftreten in der Orthese schmerzt höchstens 3 von 10")]},
  {n:RL("Load","Belasten"), goal:RL("Walk without crutches and without a limp, still in the brace.","Ohne Gehstützen und ohne Hinken gehen, weiter in der Orthese."),
   rules:[RL("All exercises in the brace, next to a chair or wall.","Alle Übungen in der Orthese, neben Stuhl oder Wand."), RL("Pain up to 3 of 10 is fine if it is gone the next morning.","Schmerz bis 3 von 10 ist in Ordnung, wenn er am nächsten Morgen weg ist.")],
   gate:[RL("30 min of daily walking without a limp","30 min Gehen im Alltag ohne Hinken"), RL("30 s on the right leg in the brace, steady","30 s sicher auf dem rechten Bein in der Orthese")]},
  {n:RL("Stable","Stabil"), goal:RL("Strong calf, steady ankle, normal upper body training.","Starke Wade, stabiles Gelenk, normales Oberkörpertraining."),
   rules:[RL("Brace on until your doctor ends it (4 to 6 weeks).","Orthese an, bis dein Arzt sie beendet (4 bis 6 Wochen)."), RL("Swollen in the evening? Halve the next day.","Abends geschwollen? Am nächsten Tag die Hälfte.")],
   gate:[RL("30 min brisk walk without pain","30 min zügig gehen ohne Schmerz"), RL("20 single leg calf raises on the right","20 einbeinige Wadenheber rechts"), RL("No swelling after exercise","Keine Schwellung nach dem Üben")]},
  {n:RL("Run","Laufen"), goal:RL("From walking to 20 min of easy running.","Vom Gehen zu 20 min lockerem Laufen."),
   rules:[RL("Flat, straight, even ground. Tape or brace as agreed.","Flach, geradeaus, ebener Boden. Tape oder Orthese nach Absprache."), RL("Always one day without running in between.","Immer ein Tag ohne Laufen dazwischen.")],
   gate:[RL("20 min easy running without pain","20 min locker laufen ohne Schmerz"), RL("Single leg stand right as steady as left","Einbeinstand rechts so sicher wie links")]},
  {n:RL("Football","Fußball"), goal:RL("Jumps, turns and the ball, then a full training.","Sprünge, Richtungswechsel, Ball, dann ein ganzes Training."),
   rules:[RL("Tape or brace for every football session this season.","Diese Saison bei jedem Fußball Tape oder Orthese."), RL("First a full training, only then a match.","Erst ein ganzes Training, dann erst ein Spiel.")],
   gate:[RL("10 single leg hops forward and sideways without pain","10 einbeinige Sprünge vor und seitlich ohne Schmerz"), RL("One full football training without pain","Ein ganzes Fußballtraining ohne Schmerz"), RL("You trust the ankle","Du vertraust dem Gelenk")]}];
const REHA_DOC = () => RL("Doctor or physio agreed","Arzt oder Physio hat zugestimmt");
const RB = (n, d, s) => ({n, d, s:s||1});
function rehaFoot(p){
  if(p===1) return [
    RB(RL("Leg up","Bein hochlagern"), RL("3 times today, 15 min each, foot above your heart, brace on","3 Mal heute, je 15 min, Fuß über Herzhöhe, Orthese an"), 3),
    RB(RL("Ankle pumps","Fuß auf und ab"), RL("15 slow reps, only up and down, as far as the brace and pain allow","15 langsame Wdh, nur auf und ab, so weit Orthese und Schmerz es zulassen"), 3),
    RB(RL("Thigh squeeze","Oberschenkel anspannen"), RL("10 × 5 s, leg long, press the knee down","10 × 5 s, Bein lang, Kniekehle nach unten drücken"), 2)];
  if(p===2) return [
    RB(RL("Ankle pumps","Fuß auf und ab"), RL("20 slow reps, only up and down","20 langsame Wdh, nur auf und ab"), 2),
    RB(RL("Weight shift","Gewicht verlagern"), RL("10 slow reps to the right, hold 3 s, hands on a chair","10 langsame Wdh nach rechts, 3 s halten, Hände am Stuhl"), 3),
    RB(RL("Calf raises, both legs","Wadenheben beidbeinig"), RL("12 slow reps, hands on a chair","12 langsame Wdh, Hände am Stuhl"), 3),
    RB(RL("Single leg balance","Einbeinstand"), RL("30 s on the right, brace on, knee slightly bent, chair in reach","30 s rechts, Orthese an, Knie leicht gebeugt, Stuhl in Reichweite"), 3)];
  if(p===3) return [
    RB(RL("Single leg balance","Einbeinstand"), RL("45 s on the right, move your arms or stand on a cushion","45 s rechts, Arme bewegen oder auf ein Kissen stellen"), 3),
    RB(RL("Single leg calf raise","Wadenheben einbeinig"), RL("8 to 15 slow reps on the right, 2 s down, fingertips on the wall","8 bis 15 langsame Wdh rechts, 2 s ablassen, Finger an der Wand"), 3),
    RB(RL("Band eversion","Band nach außen"), RL("15 slow reps, sitting, turn the foot outwards against the band","15 langsame Wdh, sitzend, Fuß gegen das Band nach außen drehen"), 3)];
  if(p===4) return [
    RB(RL("Single leg balance","Einbeinstand"), RL("45 s on the right, eyes closed or on a cushion","45 s rechts, Augen zu oder auf einem Kissen"), 3),
    RB(RL("Single leg calf raise","Wadenheben einbeinig"), RL("15 to 20 reps on the right","15 bis 20 Wdh rechts"), 3)];
  return [
    RB(RL("Hops","Hüpfen"), RL("2 × 10 on both legs, then 2 × 6 on the right, land softly and hold","2 × 10 beidbeinig, dann 2 × 6 rechts, weich landen und halten"), 4),
    RB(RL("Single leg balance","Einbeinstand"), RL("45 s on the right while you throw and catch a ball","45 s rechts, dabei einen Ball werfen und fangen"), 2)];
}
function rehaUpper(p){
  const base = [
    RB(RL("Knee push ups","Liegestütze auf den Knien"), RL("12 reps, feet in the air, the ankle stays free","12 Wdh, Füße in der Luft, das Gelenk bleibt frei"), 3),
    RB(RL("Seated band rows","Rudern im Sitzen mit Band"), RL("15 reps, band around a table leg, legs long","15 Wdh, Band um ein Tischbein, Beine lang"), 3),
    RB(RL("Seated curls","Curls im Sitzen"), RL(`10 reps, ${dbKg()} kg, both feet resting`,`10 Wdh, ${dbKg()} kg, beide Füße abgelegt`), 3),
    RB("Dead bug", RL("8 per side, slowly","8 pro Seite, langsam"), 2),
    RB(RL("Side plank on the knees","Seitstütz auf den Knien"), RL("25 s per side","25 s pro Seite"), 2)];
  if(p===1) return base;
  if(p===2) return [...base, RB(RL("Glute bridge","Brücke"), RL("12 reps, 2 s on top, heels down, brace on","12 Wdh, oben 2 s halten, Fersen am Boden, Orthese an"), 3)];
  // from phase 3: normal pulling and pushing again, getting on and off the bar with a chair, never jumping down
  return [
    RB("Pull ups", RL("5 to 8 reps, step up and down with a chair, never jump off","5 bis 8 Wdh, mit Stuhl hoch und runter, nie abspringen"), 4),
    RB("Push ups", RL("12 to 20 reps","12 bis 20 Wdh"), 3),
    RB("Dips", RL("6 to 10 reps, step down, never jump off","6 bis 10 Wdh, absteigen, nie abspringen"), 3),
    RB("Hammer curls", RL(`10 reps, ${dbKg()} kg`,`10 Wdh, ${dbKg()} kg`), 2),
    RB(RL("Glute bridge","Brücke"), RL("15 reps, later on the right leg only","15 Wdh, später nur mit dem rechten Bein"), 3),
    RB("Dead bug", RL("10 per side","10 pro Seite"), 2)];
}
function rehaRun(date){
  const S = rehaState(), h = (S.hist||[]).find(x=>x.p===4), s = h ? h.k : REHA.start[3], w = clamp(Math.floor((fromKey(dateKey(date)) - fromKey(s)) / (7*864e5)), 0, 3);
  const [run, walk, n] = [[1,2,8],[2,2,7],[4,1,5],[10,1,2]][w];
  return RB(RL("Walk and run","Gehen und Laufen"), RL(`${n} × ${run} min easy jog, ${walk} min walk, after 5 min of walking. Pain over 3 of 10: stop and walk home`,`${n} × ${run} min locker laufen, ${walk} min gehen, vorher 5 min gehen. Schmerz über 3 von 10: abbrechen und heimgehen`), 1);
}
function rehaDef(date, p){
  const k = dateKey(date), dow = date.getDay(), xmas = /-12-2[456]$/.test(k) || REHA.light.includes(k), vac = k >= "2026-12-26" && k <= "2027-01-04";
  const upper = !xmas && (p<=3 ? [1,3,5].includes(dow) : [1,5].includes(dow)), run = p>=4 && [3,6].includes(dow);   // no Tuesday (after ETS), no Thursday (fast)
  const foot = rehaFoot(p), blocks = [...(run ? [rehaRun(date)] : []), ...foot];
  if(p===5 && [3,6].includes(dow)) blocks.push(RB(RL("Turns with the ball","Richtungswechsel mit Ball"), RL("6 × 20 s: slalom, stops and turns, first slowly, later at match pace","6 × 20 s: Slalom, Stopps und Drehungen, erst langsam, später im Spieltempo"), 3));
  if(upper) blocks.push(...rehaUpper(p));
  const min = 10 + (run?25:0) + (upper ? (p<=2 ? 20 : 35) : 0) + (p===5 && [3,6].includes(dow) ? 10 : 0);
  const d = {name: upper ? RL("Ankle + upper body","Fuß + Oberkörper") : run ? RL("Ankle + walk and run","Fuß + Gehen und Laufen") : RL("Ankle routine","Fuß Routine"),
    sub:"", hard:false, keySession:false, min, type:"reha", reha:p, sessionKey:"reha"+p+(upper?"u":run?"r":""), blocks};
  if(upper && vac) d.sub = RL("Vacation: the upper body part is optional","Urlaub: der Oberkörper Teil ist freiwillig");
  d.lines = blocks.map(b=>`${b.n}${b.s>1?` (${b.s} ${RL("sets","Sätze")})`:""}: ${b.d}`); d.total = blocks.reduce((n,b)=>n+b.s,0);
  return d;
}
// last step of weekPlan: rehab days get the rehab session, whatever the plan, an old change or the football calendar says.
// A change made in the app itself still counts: "Rest" gives a real rest day, any other choice only sets the start time.
function rehaApply(days){
  let any = false;
  for(const d of days){
    const p = rehaPhase(d.date); if(!p) continue; any = true;
    const o = (profile.overrides||{})[dateKey(d.date)], own = o && !o.note, had = d.session && d.session.def;
    d.conflict = null; d.lost = null; d.coach = null; d.coachRest = false; d.strengthAMoved = false; d.override = false; d.reha = p;
    if(had && had.type==="sport") CN(d, "No football", "Kein Fußball", "The ankle is still in rehab.", "Das Sprunggelenk ist noch in der Reha.");
    if(own && o.key==="rest"){ d.session = null; d.override = true; continue; }
    const def = rehaDef(d.date, p), pref = own && o.start ? toMin(o.start) : toMin("10:00");
    let t = own && o.start ? pref : findSlot(d.busy, pref, def.min, d.wake.wake+30, d.bed.bed-60);
    if(t==null) t = findSlot(d.busy, toMin("17:00"), def.min, d.wake.wake+15, d.bed.bed-20);
    if(t==null) t = Math.max(d.wake.wake+15, 0);
    d.session = {def, start:t, end:t+def.min, moved:false, reha:p};
  }
  return any;
}
/* ---- Today: one quiet strip, the text waits behind the tap ---- */
function rehaCardHtml(){
  const p = rehaOn(); if(!p) return "";
  const P = PHASES(), day = rehaDay(fromKey(coachToday()));
  return `<button type="button" class="card rehac" id="rehaCard" aria-label="${esc(RL(`Rehab day ${day}, phase ${p} of 5, ${P[p-1].n}. Open`,`Reha Tag ${day}, Phase ${p} von 5, ${P[p-1].n}. Öffnen`))}">
    <span class="rehah"><b>${RL("Day","Tag")} ${day}</b><span>${esc(P[p-1].n)}</span></span>
    <span class="rehas" aria-hidden="true">${P.map((_,i)=>`<i class="${i<p-1?"done":i===p-1?"on":""}"></i>`).join("")}</span></button>`;
}
function rehaSheet(){
  const p = rehaOn(); if(!p) return;
  const P = PHASES(), S = rehaState(), F = P[p-1], today = coachToday(), early = p<5 ? REHA.start[p] : null, wait = early && today < early;
  const g = [...F.gate, REHA_DOC()], ok = (S.ok||{})[p] || {}, all = g.every((_,i)=>ok[i]);
  const when = early ? fromKey(early).toLocaleDateString(RL("en-GB","de-DE"),{day:"numeric",month:"long"}) : "";
  openSheet(RL(`Phase ${p}: ${F.n}`,`Phase ${p}: ${F.n}`), `<p>${esc(F.goal)}</p>
    <ul class="rehal">${F.rules.map(r=>`<li>${esc(r)}</li>`).join("")}</ul>
    <h3>${p<5 ? RL("Next phase when","Weiter, wenn") : RL("Rehab done when","Reha fertig, wenn")}</h3>
    <div class="rehag">${g.map((t,i)=>`<button type="button" class="rehach ${ok[i]?"on":""}" data-rg="${i}" aria-pressed="${!!ok[i]}"><span class="rehab" aria-hidden="true">${ok[i]?CHECK_SVG:""}</span><span>${esc(t)}</span></button>`).join("")}</div>
    <button type="button" class="bigbtn" id="rehaNext" ${all && !wait ? "" : "disabled"}>${p<5 ? RL(`Start phase ${p+1}: ${P[p].n}`,`Phase ${p+1} starten: ${P[p].n}`) : RL("Finish rehab","Reha abschließen")}</button>
    ${wait ? `<p class="small muted">${RL(`Earliest on ${when}.`,`Frühestens am ${when}.`)}</p>` : ""}
    <h3>${RL("See a doctor right away","Sofort zum Arzt")}</h3>
    <ul class="rehal"><li>${RL("Calf swollen, warm or painful. With shortness of breath or chest pain call 112.","Wade geschwollen, warm oder schmerzhaft. Mit Atemnot oder Brustschmerz 112 rufen.")}</li><li>${RL("Foot numb, cold or blue","Fuß taub, kalt oder blau")}</li><li>${RL("Pain or swelling gets worse instead of better","Schmerz oder Schwellung wird schlimmer statt besser")}</li></ul>
    <p class="small muted">${RL("This plan does not replace your doctor or physio. What they say comes first.","Der Plan ersetzt Arzt und Physio nicht. Was sie sagen, geht vor.")}</p>`, body => {
    const save = async S2 => { logData.reha = S2; bumpLog(); planCache.clear(); await saveDoc("log", logData); };
    body.querySelectorAll("[data-rg]").forEach(b=>b.onclick = async ()=>{ const S2 = structuredClone(rehaState()); S2.ok = S2.ok||{}; const o = S2.ok[p] = S2.ok[p]||{}; o[b.dataset.rg] = !o[b.dataset.rg]; const i = b.dataset.rg; const w = save(S2); rehaSheet(); $(`#sheetBody [data-rg="${i}"]`)?.focus(); await w; });
    body.querySelector("#rehaNext").onclick = async ()=>{ const S2 = structuredClone(rehaState());
      if(p<5){ S2.phase = p+1; S2.hist = [...(S2.hist||[]), {p:p+1, k:today}]; } else S2.done = dateKey(addDays(fromKey(today),1));
      const w = save(S2); closeSheet(); render(); await w; writeSchedule(true); };
  });
}
document.addEventListener("click", e=>{ if(e.target.closest("#rehaCard")) rehaSheet(); });

/* ---- Gait (Oti, 22.12.2026): walking asymmetry and double support from the Muse morning file, one value per day ----
   Baseline = days before the injury. The iPhone only measures with the phone in the pocket on flat ground, and it does not say which foot. */
function gaitSeries(f){ return Object.entries(health.days).filter(([,v])=>v.gait && v.gait[f]!=null).map(([k,v])=>[k, v.gait[f]]).sort((a,b)=>a[0]<b[0]?-1:1).slice(-60); }
function gaitChart(P, base, name){
  const W = 300, H = 92, x0 = fromKey(P[0][0]), end = fromKey(coachToday()), span = Math.max(7, Math.round((end-x0)/864e5)), X = k => 6 + Math.round((fromKey(k)-x0)/864e5)/span*(W-12);
  const vs = P.map(p=>p[1]).concat(base!=null?[base]:[]), lo = Math.min(...vs), hi = Math.max(...vs), pad = Math.max(1,(hi-lo)*.2), Y = v => 8 + (hi+pad-v)/(hi-lo+2*pad)*(H-16);
  const d = P.map((p,i)=>`${i && Math.round((fromKey(p[0])-fromKey(P[i-1][0]))/864e5)<=2 ? "L" : "M"}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(""), ij = REHA.injury >= P[0][0] ? X(REHA.injury) : null;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(name)}">${ij!=null?`<line x1="${ij}" x2="${ij}" y1="0" y2="${H}" stroke="var(--reha)" stroke-width="1.5" stroke-dasharray="3 4"/>`:""}${base!=null?`<line x1="0" x2="${W}" y1="${Y(base)}" y2="${Y(base)}" stroke="var(--muted)" stroke-width="1" stroke-dasharray="2 4"/>`:""}<path d="${d}" fill="none" stroke="var(--muted)" stroke-width="2" stroke-linejoin="round"/>${P.map(p=>`<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="4" fill="${p[0]>REHA.injury?"var(--reha)":"var(--muted)"}"/>`).join("")}</svg>`;
}
function gaitHtml(){
  const pc = v => { const s = v.toFixed(1); return (LANG==="de" ? s.replace(".",",") : s)+" %"; }, day = k => fromKey(k).toLocaleDateString(RL("en-GB","de-DE"),{day:"numeric",month:"short"});
  const S = [["as",RL("Asymmetry","Asymmetrie")],["ds",RL("Both feet on the ground","Beide Füße am Boden")]].map(([f,n])=>({n, P:gaitSeries(f)})).filter(s=>s.P.length);
  if(!S.length) return "";
  let gap = false;
  const rows = S.map(({n,P})=>{ const pre = P.filter(p=>p[0]<REHA.injury).slice(-14).map(p=>p[1]), base = pre.length>=3 ? mean(pre) : null, post = P.filter(p=>p[0]>REHA.injury).pop(); if(!post) gap = true;
    return `<div class="gaitr"><div class="gaith"><span>${n}</span><b>${post?pc(post[1]):"–"}</b></div><div class="gaits"><span>${base!=null?RL(`before the injury ${pc(base)}`,`vor der Verletzung ${pc(base)}`):""}</span><span>${post?day(post[0]):RL("no value yet","noch kein Wert")}</span></div>${gaitChart(P,base,n)}</div>`; }).join("");
  return `<div class="sech"><h3>${RL("Gait","Gangbild")}</h3></div>${rows}${gap?`<p class="small muted">${RL("Your iPhone measures this only in your trouser pocket on flat ground.","Dein iPhone misst das nur in der Hosentasche und auf ebenem Boden.")}</p>`:""}`;
}
