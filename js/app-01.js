/* Oti Hybrid Coach, GitHub version. Generated from the claude.ai artifact v67 by tools/build_from_v67.py.
   db, mcp and sample are provided by api.js (Google Apps Script backend).
   The code is split into several classic scripts that share one global scope; load them in order. */
"use strict";
const CAL_SERVER = "Google Calendar", DRIVE_SERVER = "Google Drive";
const DAY_NAMES = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const SHORT = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const PROFILE_VERSION = 2;
const DEFAULT_PROFILE = {
  version: PROFILE_VERSION,
  wake: "07:15", sleepNeed: 465, asleepNeed: 450, prepMin: 60,
  blockStart: "2026-09-28", planFrom: "2026-09-24",
  body: {age:"25 to 29", heightCm:185, weightKg:81, maxHr:192, goal:"Recomposition", priority:"Compete with myself"},
  proteinTarget: 150, stepGoal: 8000, coffeeCutoff: "14:00",
  week: {},
  sessions: {"1":{key:"strengthA",pref:"11:10"},"3":{key:"intervals",pref:"11:10"},"5":{key:"strengthB",pref:"14:00"},"6":{key:"easy",pref:"16:00"},"0":{key:"long",pref:"15:30"}},
  flex: [{dow:2,pref:"18:45"}],
  overrides: {},
  fastDays: [4],
  footballDates: [], football: {s:"19:00", e:"22:00"},
  calendars: ["primary"],
  baselines: {t5k:"24:00", t10k:"49:30", pullups:7, pushups:35, pistol:0, muscleUp:0},
  targets: {t5k:"22:15", t10k:"44:59", pullups:12, pushups:50, pistol:5, muscleUp:1},
  dream: {t5k:"19:59", t10k:"44:59", t10kBy:"2027-03-31"},
  tests: []
};
const METRICS = [
  {k:"t5k", n:"5k time", lower:true, fmt:"mm:ss"},
  {k:"t10k", n:"10k time", lower:true, fmt:"mm:ss"},
  {k:"pullups", n:"Pull ups", unit:"reps"},
  {k:"pushups", n:"Push ups", unit:"reps"},
  {k:"pistol", n:"Pistol squats", unit:"per leg"},
  {k:"muscleUp", n:"Muscle ups", unit:"reps"}
];
let profile = structuredClone(DEFAULT_PROFILE);
let health = {days:{}, workouts:[], importedAt:null, sources:[], driveSeen:{}};
let logData = {days:{}};
let briefing = null, LANG = "en";
let calEvents = {}, calState = {status:"idle", msg:""}, driveState = {status:"idle", msg:""};
let db = null, sample = null, mcp = null;
let tab = "today", weekOffset = 0, sheetFocus = null;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad = n => String(n).padStart(2,"0");
const toMin = hm => { if(!hm) return null; const [h,m] = hm.split(":").map(Number); return h*60+(m||0); };
const fmt = m => { m = Math.round(m); m = ((m % 1440) + 1440) % 1440; return pad(Math.floor(m/60))+":"+pad(m%60); };
const dur = m => { m=Math.round(m); const h=Math.floor(m/60), r=m%60; return h? `${h}h ${pad(r)}` : `${r} min`; };
const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const fromKey = k => { const [y,m,d] = k.split("-").map(Number); return new Date(y,m-1,d); };
const addDays = (d,n) => { const x = new Date(d); x.setDate(x.getDate()+n); return x; };
const mondayOf = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const w = (x.getDay()+6)%7; return addDays(x,-w); };
const secs = t => { if(t==null||t==="") return null; if(typeof t==="number") return t; const p=String(t).split(":").map(Number); return p.length===3? p[0]*3600+p[1]*60+p[2] : p[0]*60+(p[1]||0); };
const mmss = s => `${Math.floor(s/60)}:${pad(Math.round(s%60))}`;
const pace = s => `${Math.floor(s/60)}:${pad(Math.round(s%60))}/km`;
const mean = a => a.length ? a.reduce((x,y)=>x+y,0)/a.length : null;
const sd = a => { if(a.length<2) return null; const m=mean(a); return Math.sqrt(mean(a.map(x=>(x-m)**2))); };
const store = {
  get(k){ try{ return JSON.parse(localStorage.getItem("ohc:"+k)); }catch(e){ return null; } },
  set(k,v){ try{ localStorage.setItem("ohc:"+k, JSON.stringify(v)); }catch(e){} }
};

/* ================= persistence ================= */

const clamp = (x,a,b) => Math.max(a, Math.min(b, x));
/* ================= persistence ================= */
async function saveDoc(name, obj){
  store.set(name, obj); try{ bumpLog(); }catch(e){}
  if(!db) return;
  try{ await db.doc("app/"+name).set(JSON.parse(JSON.stringify(obj))); }
  catch(e){ setSync("y", e.code==="quota_exceeded" ? "Storage full" : "Not saved"); }
}
async function loadDocs(fast){
  // fast: only this device's last copy, so the app shows data at once; the server copy follows
  const get = fast ? async name => (db && db.peek ? db.peek(name) : null) || store.get(name) : async name => { let v=null; if(db){ try{ const s=await db.doc("app/"+name).get(); if(s.exists) v=s.data(); }catch(e){} } return v || store.get(name); };
  const p = await get("profile");
  if(p && p.version===PROFILE_VERSION){ profile = {...structuredClone(DEFAULT_PROFILE), ...JSON.parse(JSON.stringify(p))};
    for(const g of ["baselines","targets","dream"]) profile[g] = {...DEFAULT_PROFILE[g], ...(profile[g]||{})}; }
  else if(p){ profile = structuredClone(DEFAULT_PROFILE); if(Array.isArray(p.calendars)) profile.calendars = p.calendars; if(Array.isArray(p.tests)) profile.tests = p.tests.filter(t=>METRICS.some(m=>m.k===t.metric)); }
  const h = await get("health"); if(h) health = {days:{},workouts:[],sources:[],driveSeen:{},...JSON.parse(JSON.stringify(h))};
  const l = await get("log"); if(l) logData = normProtein({days:{},...JSON.parse(JSON.stringify(l))}); try{ bumpLog(); }catch(e){}
  const b = await get("briefing"); if(b) briefing = JSON.parse(JSON.stringify(b));
  const hb = await get("habits"); if(hb && hb.version===HABITS_VERSION) habits = mergeHabits(hb);
  const tk = await get("tasks"); if(tk && tk.version===TASKS_VERSION) tasksDoc = mergeTasks(tk);
  applyLang(logData.ui?.lang || "en", false);
  // one off training changes are stored in the log doc; merged over the defaults
  profile.overrides = {...(profile.overrides||{}), ...(logData.overrides||{})};
}
/* ---- protein entries ---- */
// 03.11.2026: each tap is its own entry (L.pe), the day total (L.protein) is their sum. Two devices that tap on the
// same day now add up after a merge instead of one total overwriting the other.
// L.pSum = the total this app last wrote. If L.protein differs from it, someone set the total from outside
// (HQ inbox, "heute 140 g"): that total is kept through a correction entry whose id is the same on every device.
function proteinSum(L){ return (L.pe||[]).reduce((a,e)=>a+(Number(e&&e.g)||0), 0); }
function proteinMigrate(L){ if(!Array.isArray(L.pe)){ L.pe = L.protein ? [{id:"base", g:Number(L.protein)||0}] : []; L.pSum = proteinSum(L); } }
function proteinAdd(L, g, dev){
  proteinMigrate(L);
  const sum = Math.max(0, proteinSum(L)), add = Math.max(-sum, Number(g)||0);
  if(add) L.pe.push({id: Date.now().toString(36)+Math.random().toString(36).slice(2,7), g:add, t:Date.now(), d:dev||""});
  L.protein = L.pSum = Math.max(0, proteinSum(L));
}
// server: the normalized server copy during a merge. Its migration entry ("base") wins over a local one, because a
// local one may come from a stale copy (review 03.11.).
function normProtein(log, server){
  for(const [k, L] of Object.entries((log && log.days) || {})){
    if(!L || typeof L !== "object") continue;
    if(L.protein != null && !Array.isArray(L.pe)) proteinMigrate(L);
    if(!Array.isArray(L.pe)) continue;
    const sb = server && server.days && server.days[k] && Array.isArray(server.days[k].pe) ? server.days[k].pe.find(e=>e && e.id==="base") : null;
    if(sb){ const i = L.pe.findIndex(e=>e && e.id==="base"); if(i >= 0) L.pe[i] = {...sb}; }
    let sum = proteinSum(L);
    if(L.protein != null && L.pSum != null && Number(L.protein) !== Number(L.pSum) && Number(L.protein) !== sum){
      const adj = Math.max(-sum, (Number(L.protein)||0) - sum);
      const id = `adj:${L.pSum}>${L.protein}`;
      if(adj && !L.pe.some(e=>e && e.id===id)){ L.pe.push({id, g:adj, t:Date.now(), d:"set"}); sum += adj; }
    }
    // two minus taps at the same time can push the sum below zero: a floor entry with a fixed id brings it back to 0
    if(sum < 0){ const id = `floor:${L.pe.length}:${sum}`; if(!L.pe.some(e=>e && e.id===id)){ L.pe.push({id, g:-sum, t:Date.now(), d:"floor"}); sum = 0; } }
    L.protein = L.pSum = Math.max(0, sum);
  }
  return log;
}
/* ---- end protein ---- */
if(window.API && API.db && API.db.setNormalizer) API.db.setNormalizer("log", normProtein);
function setSync(kind, text){ const p=$("#syncPill"); p.className="chip "+kind; p.innerHTML=`<span class="dot"></span>${esc(text)}`; }

/* ================= training model ================= */
function latest(k){
  const t = (profile.tests||[]).filter(x=>x.metric===k).sort((a,b)=>a.date<b.date?1:-1)[0];
  return t ? t.value : profile.baselines[k];
}
/* ================= adaptive training (19.10.2026) =================
   1) Progression from logged sets: each main exercise has a rep offset over its test based base.
      Logged at the moment you tick a set (log day .prog[id] = {sk, bi, sets, reps, lvl, dl, full}), so history never
      depends on how the plan is computed later. Rules (double progression with reps in reserve, checked by a reviewer):
      all sets full + RIR 2 or more -> +1 rep next time; full but RIR 0/1 or no RIR -> hold; any set reduced or open -> miss,
      two misses in a row -> -1. Neutral: deload weeks, yellow/red days without "full plan", watch ticked sessions.
      Gap over 10 days -> -1, over 21 days -> back to the base. A new valid max test starts from the base again.
      Cap about 75% of your max; at the cap the note suggests a harder variant instead of more reps.
   2) Day form rewrites the numbers of today's session (formDef). */
function validTest(metric){
  // a max test logged on a red recovery day does not count (it would lower the base)
  const ts = (profile.tests||[]).filter(x=>x.metric===metric).sort((a,b)=>a.date<b.date?1:-1);
  for(const t of ts){ if(!t.red) return t.value; }
  return profile.baselines[metric];
}
function testDate(metric){
  const ts = (profile.tests||[]).filter(x=>x.metric===metric && !x.red).sort((a,b)=>a.date<b.date?1:-1);
  return ts[0]?.date || null;
}
const PROG_METRIC = {pullups:"pullups", chinups:"pullups", push0:"pushups", push1:"pushups", push2:"pushups"};
const PROG_NEXT = {pullups:"At the cap: keep the reps and make every set explosive to the chest (muscle up prep).", chinups:"At the cap: slow 3 s lowering on every rep.", push0:"At the cap: next phase moves to decline push ups.", push1:"At the cap: next phase moves to archer push ups.", push2:"At the cap: add a 2 s pause at the bottom.", pike0:"At the cap: elevate your feet.", pike1:"At the cap: higher feet or a slower lowering."};
// walk the logged history of one exercise before a date; returns {off, note}
function progHistory(id, beforeKey){
  const m = PROG_METRIC[id], td = m ? testDate(m) : null, bs = profile.blockStart || "";
  const days = Object.keys(logData.days||{}).filter(k=>k>=bs && (!td || k>td) && k<beforeKey && logData.days[k]?.prog?.[id]).sort();
  let off = 0, miss = 0, last = null, note = "";
  const gapRule = k => { if(!last) return; const g = (fromKey(k) - fromKey(last))/864e5;
    if(g > 21){ off = 0; miss = 0; note = "Back to your base after more than 3 weeks off."; } else if(g > 10){ off -= 1; miss = 0; note = "One rep less after more than 10 days off."; } };
  for(const k of days){
    const L = logData.days[k], e = L.prog[id], st = L.sets||{};
    const states = [...Array(e.sets)].map((_,i)=>st[`${e.sk}:${e.bi}:${i}`]);
    if(!states.some(Boolean)) continue;                       // session not trained that day
    gapRule(k); last = k;
    // alternative chosen that day (Oti, 18.11.2026): counts as trained, but its reps never move the original's progression
    if(L.alt && L.alt[`${e.sk}:${e.bi}`]){ note = "Held: alternative done last time."; continue; }
    if(e.dl){ note = "Held: deload week."; continue; }
    if((e.lvl==="y" || e.lvl==="r") && !e.full){ note = `Held: ${e.lvl==="y"?"yellow":"red"} day.`; continue; }
    const full = states.every(x=>x===true), rir = L.rir?.[e.sk];
    if(full){ miss = 0;
      if(rir!=null && rir>=2){ off += 1; note = `+1 rep: all sets last time, ${rir>=3?"3+":rir} in reserve.`; }
      else note = rir==null ? "Held: all sets done, but no reserve given." : `Held: all sets done, only ${rir} in reserve.`;
    } else { miss += 1;
      if(miss >= 2){ off -= 1; miss = 0; note = "−1 rep: sets reduced or open twice in a row."; }
      else note = "Held: some sets reduced or open last time.";
    }
  }
  if(last) gapRule(beforeKey);
  off = clamp(off, -3, 8);
  return {off, note};
}
const progMemo = new Map();
function progReps(id, base, cap, beforeKey, dl){
  const sig = id+"|"+base+"|"+cap+"|"+beforeKey+"|"+progSig();
  if(progMemo.has(sig)) return progMemo.get(sig);
  const h = progHistory(id, beforeKey);
  let reps = Math.max(2, base + h.off), note = h.note;
  if(reps >= cap && !dl){ reps = cap; note = (note ? note + " " : "") + (PROG_NEXT[id] || ""); }
  const r = {reps, note, off:h.off};
  if(progMemo.size > 400) progMemo.clear();
  progMemo.set(sig, r); return r;
}
// changes when anything that the progression reads changes (used in the plan cache key)
let progSigCache = {at:-1, v:""};
function progSig(){
  const days = logData.days||{};
  if(progSigCache.at === logRev) return progSigCache.v;
  let s = (profile.blockStart||"") + JSON.stringify(profile.tests||[]) + ":";
  for(const k of Object.keys(days)){ const L = days[k]; if(!L.prog) continue; s += k + JSON.stringify(L.prog) + JSON.stringify(L.rir||{}) + JSON.stringify(L.alt||{}) + (L.form||"") + (L.fullPlan?"F":"");
    for(const e of Object.values(L.prog)) for(let i=0;i<e.sets;i++) s += String(L.sets?.[`${e.sk}:${e.bi}:${i}`] ?? "-"); s += ";"; }
  progSigCache = {at:logRev, v:String(hashStr(s))}; return progSigCache.v;
}
let logRev = 0; function bumpLog(){ logRev++; try{ progMemo.clear(); }catch(e){} }
function hashStr(s){ let h = 0; for(let i=0;i<s.length;i++){ h = (h*31 + s.charCodeAt(i))|0; } return h; }

// day form: yellow and red change the numbers of the session itself; "Use full plan today" keeps the plan
// the raw recovery level of a day (yellow right after a fast day is expected and counts as green)
function recLevel(k){
  try{ const l = recovery(fromKey(k)).level; if(l==="y" && isFast(addDays(fromKey(k),-1))) return "g"; return l==="y"||l==="r" ? l : "g"; }catch(e){ return "g"; }
}
function formLevel(k){
  const L = logData.days[k]||{};
  if(L.fullPlan) return "g";
  if(L.form && (k !== dateKey(new Date()) || Object.keys(L.sets||{}).length)) return L.form;   // once you trained, the level of that moment stays
  return recLevel(k);
}
function formDef(def, lvl){
  if(!def || (lvl!=="y" && lvl!=="r") || def.type==="sport") return def;
  const d = structuredClone(def); d.form = lvl;
  const isMain = (b,bi) => bi>0 && !/warm up|cool down|break the fast/i.test(b.n);
  let mains = d.blocks.map((b,bi)=>isMain(b,bi)?bi:-1).filter(i=>i>=0);
  // the anchor is the main strength lift (the first exercise with progression, e.g. pull ups), not a jump drill
  const anchor = mains.find(bi=>d.blocks[bi].prog); if(anchor!=null) mains = [anchor, ...mains.filter(bi=>bi!==anchor)];
  if(d.type==="strength"){
    if(lvl==="y"){
      let cut = 0; mains.slice(1).forEach(bi=>{ const b = d.blocks[bi]; if(b.s>=3){ b.d = b.d.replace(new RegExp("^"+b.s+" × "), (b.s-1)+" × "); b.s -= 1; cut++; } });
      if(!cut){ d.formNote = "Yellow: the session is already short, keep it as shown and stop every set 2 reps before failure."; }
      else d.formNote = `Adjusted for yellow: ${d.blocks[mains[0]]?.n || "the main lift"} as planned, one set less on the other exercises, stop every set 2 reps before failure.`;
    } else {
      mains.forEach((bi,i)=>{ const b = d.blocks[bi]; if(i===0){ b.d = b.d.replace(new RegExp("^"+b.s+" × "), "2 × "); b.s = Math.min(2,b.s); b.d += " (easy)"; } else { b.s = 0; b.skip = true; } });
      d.blocks.push({n:"Mobility · 15 min", d:MOB_ROUTINE_LONG, s:1});
      d.formNote = `Adjusted for red: only ${d.blocks[mains[0]]?.n || "the main lift"}, 2 easy sets, then mobility. Recovery beats training today.`;
    }
  } else if(d.type==="run"){
    if(def.keySession) return def;                             // key sessions keep their numbers; the banner offers to move them on red
    if(lvl==="y"){
      d.blocks.forEach(b=>{ const m = /^(\d+) min easy$/.exec(b.n); if(m){ const n = Math.max(20, Math.round(Number(m[1])*0.8/5)*5); b.n = `${n} min easy`; } else if(/tempo|hill sprints/i.test(b.n)){ b.s = 0; b.skip = true; } });
      d.min = Math.max(25, Math.round((d.min||0)*0.8)); d.formNote = "Adjusted for yellow: the run is 20% shorter and truly easy, no tempo or sprints today.";
    } else {
      let first = true;
      d.blocks.forEach((b,bi)=>{ if(bi===0) return; if(first && /min easy/.test(b.n)){ b.n = "30 to 45 min walk"; b.d = "Brisk walk instead of running, nose breathing"; first = false; } else if(!/break the fast/i.test(b.n)){ b.s = 0; b.skip = true; } });
      d.formNote = "Adjusted for red: walk instead of running.";
    }
  } else return def;
  d.lines = d.blocks.filter(b=>!b.skip).map(b=>`${b.n}${b.s>1?` (${b.s} sets)`:""}: ${b.d}`); d.total = d.blocks.reduce((n,b)=>n+b.s,0);
  return d;
}
const MOB_ROUTINE_LONG = "2 rounds: 10 cat cow, 3 world's greatest stretch per side, 60 s deep squat hold, 5 hip 90/90 switches per side, 10 shoulder circles with a towel, 30 s dead hang";
function paces(){
  const p5 = secs(latest("t5k"))/5;
  return { E1:p5*1.215, E2:p5*1.424, T:p5*1.06, I:p5*0.985, R:p5*0.94, G:secs(profile.targets.t5k)/5 };
}
const FB_RE = /fu(ß|ss)ball|football|kicken/i;
function isFootball(date){ const k = dateKey(date); return (profile.footballDates||[]).includes(k) || calEventsForDay(date).some(e=>FB_RE.test(e.t)) || soccerEvening(k); }
// Oti 13.12.2026: a soccer workout from the watch (shortcut or Muse) starting 17:00 or later counts as a football evening, no manual entry needed
const SOCCER_RE = /soccer|fu(ß|ss)ball|football/i;
function soccerEvening(k){ return ((health && health.workouts) || []).some(w=>w.date===k && SOCCER_RE.test(String((logData.wtypes||{})[w.date+" "+w.start] || w.type || "")) && (!w.start || toMin(w.start) >= 17*60)); }
// football from the plan, the calendar or a logged change of the day (Sunday football logged as "Football" counts too)
function footballDay(date){ return isFootball(date) || (profile.overrides||{})[dateKey(date)]?.key==="football"; }
// wake time after a football evening (Oti, 04.12.2026): 07:15 after the match did not hold (woke 09:07 to 10:42), so 08:30 is the rule
const FOOTBALL_WAKE = "08:30";
// both football rules of 04.12.2026 start here, so past weeks and logged sessions keep the plan they had
const FOOTBALL_RULES_FROM = "2026-12-05";
// hard Sunday (Oti, 15.11.2026): football, a long run marked hard (tempo finish) or intervals, from overrides or the plan
function hardSunday(date){
  const o = (profile.overrides||{})[dateKey(date)];
  const wPrev = weekIndex(date);
  if(o) return o.key==="football" || o.key==="intervals" || o.key==="test5k" || (o.key==="long" && !!sessionDef("long", wPrev).hard);
  if(isFootball(date)) return true;
  const s = (profile.sessions||{})[0];
  return !!(s && (s.key==="intervals" || (s.key==="long" && sessionDef("long", wPrev).hard)));
}
function dbKg(){ return profile.body?.dbKg ?? 15; }
// every session starts with 5 min warm up and mobility (injury prevention)
const WARMUP = {
  strength: "1 min skipping or jumping jacks, arm circles, cat cow, 10 hip hinges, 10 bodyweight squats, 5 scapula pull ups, 10 wall slides",
  run: "leg swings 10 per side, hip circles, 10 walking lunges with a twist, calf raises, ankle hops, then 1 min brisk walk",
  sport: "leg swings, hip openers, lunges with a twist, short sideways shuffles, then the jog below"
};
function finishDef(d){
  if(!d.blocks.some(b=>/mobility/i.test(b.n))){
    d.blocks.unshift({n:"Warm up + mobility · 5 min", d:WARMUP[d.type] || WARMUP.strength, s:1});
    // runs that already start with a 15 min easy warm up: jog 10 min instead, so the session keeps its length
    const wu = d.blocks.find(b=>b.n==="Warm up" && /^15 min easy/.test(b.d));
    if(wu) wu.d = wu.d.replace(/^15 min easy/, "10 min easy"); else d.min = (d.min||0) + 5;
  } d.lines = d.blocks.map(b=>`${b.n}${b.s>1?` (${b.s} sets)`:""}: ${b.d}`); d.total = d.blocks.reduce((n,b)=>n+b.s,0); return d; }
// match day (Hero League plan, Oti 14.11.2026): re warm before every game (5 games of 8 min, 11 to 22 min breaks), hard coffee stop
function footballDef(){ return finishDef({name:"Football", sub:`Match, counts as a hard session · no coffee after ${profile.coffeeCutoff}`, hard:true, keySession:false, min:180, type:"sport", sessionKey:"football", blocks:[
  {n:"Warm up", d:"10 min jog, leg swings, 3 short sprints before kick off", s:1},
  {n:"Play", d:"Full effort. Before every game: 2 min side shuffles and 2 short sprints, jacket on in the breaks. Drink about 500 ml per hour.", s:1},
  {n:"After", d:"30 to 40 g protein within an hour after the last game, lights out as the app says", s:1}]}); }
// day before a football Sunday (Hero League plan, Oti 14.11.2026): the long run becomes short and fast, no tempo
function preMatchDef(){ const P = paces();
  return finishDef({name:"Easy run + strides", sub:"Day before the match: short and fast", hard:false, keySession:false, min:55, type:"run", sessionKey:"easy", blocks:[
    {n:"45 min easy", d:`${pace(P.E2)} to ${pace(P.E1)}, HR under 150`, s:1},
    {n:"4 × 10 s strides", d:"Smoothly speed up to about 90 %, walk back, 1 min rest. Quick and relaxed, never strained: fresh legs for tomorrow.", s:4}]}); }
function afterFootball(def){ const d = structuredClone(def);
  // Copenhagen stays with 2 sets (Hero League plan, Oti 14.11.2026): groin protection once a week, little leg fatigue
  d.blocks = d.blocks.filter(b=>!/Romanian deadlift|Pistol|Broad jump/.test(b.n)).map(b=>/Bulgarian/.test(b.n)? {...b, s:2, d:b.d+" (legs tired from football: 2 sets only)"} : /Copenhagen/.test(b.n)? {...b, s:Math.min(b.s,2)} : b);
  d.sub = "Pull + arms, light legs after football"; return finishDef(d); }
// compact strength (Oti, 19.10.2026): when the normal session does not fit its day (Monday lessons now start 13:00),
// one set less on every exercise with 3 or more sets and no core finisher, so it fits 11:10 to 12:00 before lunch
function compactDef(def){ const d = structuredClone(def);
  d.blocks = d.blocks.filter(b=>!/Hollow body|Hanging knee|Tuck L sit/.test(b.n)).map(b=>b.s>=3? {...b, s:b.s-1, d:b.d.replace(new RegExp("^"+b.s+" × "), (b.s-1)+" × ")} : b);
  d.name = def.name+" compact"; d.sub = (def.sub||"")+" · compact to fit the day"; d.min = 50; d.compact = true;
  d.lines = d.blocks.map(b=>`${b.n}${b.s>1?` (${b.s} sets)`:""}: ${b.d}`); d.total = d.blocks.reduce((n,b)=>n+b.s,0); return d; }
function isFastDow(date){ return (profile.fastDays||[]).includes(date.getDay()); }
// public holidays Baden-Wuerttemberg (no fast on these days)
function bwHoliday(date){
  const y=date.getFullYear(), a=y%19, b=Math.floor(y/100), c=y%100, d=Math.floor(b/4), e=b%4, f=Math.floor((b+8)/25), g=Math.floor((b-f+1)/3), h=(19*a+b-d-g+15)%30, i=Math.floor(c/4), kk=c%4, l=(32+2*e+2*i-h-kk)%7, m=Math.floor((a+11*h+22*l)/451), mo=Math.floor((h+l-7*m+114)/31), da=((h+l-7*m+114)%31)+1;
  const easter=new Date(y,mo-1,da), E=n=>dateKey(addDays(easter,n)), F=(mm,dd)=>`${y}-${pad(mm)}-${pad(dd)}`;
  const H={[F(1,1)]:["New Year","Neujahr"],[F(1,6)]:["Epiphany","Heilige Drei Könige"],[E(-2)]:["Good Friday","Karfreitag"],[E(1)]:["Easter Monday","Ostermontag"],[F(5,1)]:["Labour Day","Tag der Arbeit"],[E(39)]:["Ascension","Christi Himmelfahrt"],[E(50)]:["Whit Monday","Pfingstmontag"],[E(60)]:["Corpus Christi","Fronleichnam"],[F(10,3)]:["German Unity Day","Tag der Deutschen Einheit"],[F(11,1)]:["All Saints","Allerheiligen"],[F(12,25)]:["Christmas","Weihnachten"],[F(12,26)]:["Boxing Day","2. Weihnachtstag"]};
  return H[dateKey(date)]||null;
}
const NOFAST_RE = /reise|travel|flug|flight|konferenz|conference|bundestagung|tagung|kongress|congress|retreat|urlaub|vacation|holiday trip/i;
// reason why a fast day is cancelled: manual list in habits.noFast, public holiday, or travel/conference in the calendar
function fastSkip(date){
  if(!isFastDow(date)) return null;
  const k = dateKey(date);
  try{ const r = (habits.noFast||[]).find(x=>x.from<=k && (x.to||x.from)>=k); if(r) return r.why || L("No fast","Kein Fasten"); }catch(e){}
  const h = bwHoliday(date); if(h) return L(h[0],h[1]);
  const t = [...allDayFor(date), ...calEventsForDay(date).map(e=>e.t)].find(x=>NOFAST_RE.test(x));
  return t || null;
}
function isFast(date){ return isFastDow(date) && !fastSkip(date); }
function weekIndex(date){ return Math.floor((mondayOf(date) - mondayOf(fromKey(profile.blockStart))) / (7*864e5)) + 1; }
const DELOAD = w => w===4 || w===8;
// Strength A+B in one session (Oti, 21.10.2026): when a strength day is lost, the next one combines both.
// Main lifts of A (pull ups) and B (push variation) keep their sets and progression, everything else 2 sets
// (pike 3), no jumps, pistols, hamstring work, chin ups, curls or core finishers, so it stays about 65 min.
function comboDef(w){
  const A = sessionDef("strengthA", w), B = sessionDef("strengthB", w);
  const pick = (D, re, cap, extra) => { const b = D.blocks.find(x=>re.test(x.n)); if(!b) return null; const c = structuredClone(b);
    if(cap && c.s > cap){ c.d = c.d.replace(new RegExp("^"+c.s+" × "), cap+" × "); c.s = cap; } if(extra) c.d += extra; return c; };
  const blocks = [
    pick(A, /^Pull ups/), B.blocks.find(x=>x.prog && /^push/.test(x.prog.id)) && structuredClone(B.blocks.find(x=>x.prog && /^push/.test(x.prog.id))),
    pick(A, /^Bulgarian/, 2, " (legs still sore: keep 3 reps in reserve, fewer reps instead of skipping)"), pick(B, /^Pike/, 3), pick(B, /^Dips/, 2),
    pick(A, /^Copenhagen/, 2), pick(A, /^Hammer/, 2), pick(B, /^DB overhead/, 2), pick(B, /^False grip/, 2)].filter(Boolean);
  if(w>=13 && !DELOAD(w)) blocks.push(PLYO_B());
  const d = {name:"Strength A+B", sub:"Pull + push + light legs, combined", hard:true, min:65, type:"strength", blocks};
  d.sessionKey = "strengthAB"; if(A.deload) d.deload = true;
  return finishDef(d);
}
// football week (Oti, 04.12.2026): Strength A+B plus repeated sprints replaces the Wednesday intervals after a football Sunday.
// Sprints go last so the tick keys of the A+B blocks stay the same as in comboDef.
function footballWeekDef(w){
  const d = structuredClone(comboDef(w)); d.blocks = d.blocks.filter(b=>!/^Plyos/.test(b.n));   // sprints are the jumping work in a football week
  d.blocks.push({n:"Repeated sprints", d:"2 series of 6 × 15 s, 20 s walk between the sprints, 3 min easy walk between the series. About 90 %, every sprint as fast as the first, one quick turn halfway like in the hall. Stop the series when you clearly slow down.", s:2});
  d.name = "Strength A+B + sprints"; d.sub = "Football week: replaces the intervals, football is your hard run"; d.min += 15; d.footballWeek = true;
  d.lines = d.blocks.map(b=>`${b.n}${b.s>1?` (${b.s} sets)`:""}: ${b.d}`); d.total = d.blocks.reduce((n,b)=>n+b.s,0); return d; }
function sessionDef(key, w){
  if(key==="strengthAB") return comboDef(w);
  if(w >= B2_W0 && /^(intervals|easy|long)$/.test(key)) return block2Run(key, w - B2_W0 + 1);
  const P = paces(), wb = w >= B2_W0 ? B2_WB[(w - B2_W0) % 12] : clamp(w,1,12), dl = DELOAD(wb), cyc = (wb-1)%4, phase = wb<=3?0:wb<=7?1:2;
  const E = `${pace(P.E2)} to ${pace(P.E1)}, HR under 150`;
  let d;
  // Run sessions spell out exactly how to run them: time per rep, recovery, effort, pacing check, fallback (Oti, 28.10.2026)
  const WU = `15 min easy (${pace(P.E2)} to ${pace(P.E1)}, HR under 150), then 4 strides: 20 s each, smoothly speed up to about 5k pace, then 40 s easy jog or walk back`;
  const CD = `10 min easy jog, then walk 2 min`;
  const p5 = secs(latest("t5k"))/5;
  const testRun = km => `Run ${km} km all out. Start at ${pace(km===5? p5 : p5*1.045)} and hold it evenly; ${km===5? "after 3 km" : "after 7 km"} speed up if you still can, last 500 m everything. Do not start faster than that pace. Log the time in Progress, it resets all your paces.`;
  if(key==="test5k") d = {name:"5k test", hard:true, keySession:true, min:55, type:"run", blocks:[
      {n:"Warm up", d:WU, s:1},{n:"5k time trial", d:testRun(5), s:1},{n:"Cool down", d:CD, s:1}]};
  else if(key==="intervals"){
    // [reps, metres, pace zone, recovery jog between reps]
    const plan = [[5,400,"I","90 s"],[5,800,"I","2 min"],[6,800,"I","2 min"],[4,400,"I","2 min"],[5,1000,"I","2:30 min"],[6,800,"I","2 min"],[4,1200,"I","3 min"],[6,400,"R","2:30 min"],[3,1600,"I","3 min"],[6,1000,"G","2 min"],[5,1200,"I","2:30 min"],["TEST"]][wb-1];
    const FEEL = {
      I: "Hard but controlled, about 8 of 10. Heart rate climbs to around 170 to 180 by the last reps.",
      R: "Fast and relaxed, about 7 of 10. Deload week: smooth, tall, quick feet, never strained.",
      G: "Your goal 5k pace, about 8 of 10. Practise holding it exactly, rep after rep."
    };
    if(wb===3 || wb===7){ const n = wb===3?8:10;
      d = {name:"Hill repeats", hard:true, keySession:true, min:55, type:"run", blocks:[
      {n:"Warm up", d:WU.replace("15 min easy", "15 min easy to your hill"), s:1},
      {n:`${n} × 60 s uphill`, d:`Each rep: 60 s up a steady, moderate hill at about 5k effort, 8 of 10. Tall posture, short quick steps, drive the arms. Recovery: jog slowly back down to your start point (about 90 s), then go again. Pacing check: every rep should end at about the same spot on the hill. If you fall clearly short despite full effort, run the rest for 45 s instead of stopping and tick them as reduced.`, s:n},
      {n:"Cool down", d:CD, s:1}]}; }
    else if(plan[0]==="TEST" && wb===12) d = {name:"10k test", hard:true, keySession:true, min:75, type:"run", blocks:[
      {n:"Warm up", d:WU, s:1},{n:"10k time trial", d:testRun(10), s:1},{n:"Cool down", d:CD, s:1}]};
    else if(plan[0]==="TEST") d = {name:"5k test", hard:true, keySession:true, min:55, type:"run", blocks:[
      {n:"Warm up", d:WU, s:1},{n:"5k time trial", d:testRun(5), s:1},{n:"Cool down", d:CD, s:1}]};
    else { const [reps, m, z, rec] = plan, ps = P[z], rep = mmss(ps*m/1000);
      d = {name:"Intervals", hard:true, keySession:true, min:60, type:"run", blocks:[
      {n:"Warm up", d:WU, s:1},
      {n:`${reps} × ${m} m`, d:`Each rep: ${m} m in ${rep} min (${pace(ps)}). After each rep ${rec} slow jog, keep moving, do not stand; no jog after the last rep, go straight into the cool down. ${dl && z==="I"? "Deload week: controlled, about 7 of 10, finish feeling you could do two more." : FEEL[z]} Pacing check: the last rep is as fast as the first. If rep 1 is clearly faster than ${rep}, you pay for it from rep 3. If you cannot hold the pace despite full effort, run the rest about 8 s per km slower instead of stopping and tick them as reduced. Best on a flat route without traffic lights${m%400===0? `, on a 400 m track that is ${m/400} ${m===400?"lap":"laps"}` : m===1000? ", on a 400 m track 2.5 laps" : ""}.`, s:reps},
      {n:"Cool down", d:CD, s:1}]}; }
  } else if(key==="easy"){
    const m = [35,40,40,30,45,30,45,35,45,50,45,30][wb-1];
    const hs = [4,5,6,4,6,5,8,5,8,10,10,6][wb-1], hsec = wb>=7?10:8;
    // ball wall appended (Hero League plan, Oti 14.11.2026: pass accuracy 57 %), last block so earlier tick keys stay valid
    d = {name:"Easy run + hill sprints", hard:false, min:m+25, type:"run", blocks:[{n:`${m} min easy`, d:E, s:1},{n:`${hs} × ${hsec} s hill sprints`, d:"Max effort uphill, walk back down, full 2 min rest. Stop if form breaks.", s:hs},
      {n:"Ball wall", d:"10 min at a wall, garage or rebounder: 50 one touch passes per foot, then 50 first touches with your head up and a pass back. Inside and outside, both feet.", s:1}]};
  } else if(key==="long"){
    const m = [50,60,65,50,70,55,75,55,80,80,85,50][wb-1], tempo = [2,5,7,9,10].includes(wb);
    d = {name:"Long run", hard:tempo, min:m+10, type:"run", blocks:[{n:`${tempo? m-(wb>=9?15:10) : m} min easy`, d:E, s:1}].concat(tempo? [{n:`${wb>=9?15:10} min tempo finish`, d:`Straight from the easy part, no break: the last ${wb>=9?15:10} min at ${pace(P.T)}. Comfortably hard, about 7 of 10: you can say a few words but not chat. Steady, do not sprint the end.`, s:1}] : [])};
  } else {
    const maxPU = Number(validTest("pullups"))||7, maxPush = Number(validTest("pushups"))||35;
    const sets = dl? 3 : 4 + (cyc>=2?1:0);
    // reps of the main exercises: test based base, then the progression offset from your logged sets (no fixed weekly step any more)
    const wkStart = dateKey(addDays(fromKey(profile.blockStart), (Math.max(1,w)-1)*7));
    const pr = progReps("pullups", Math.max(2, Math.round(maxPU*0.55) + (dl?-1:0)), Math.max(3, Math.round(maxPU*0.75)), wkStart, dl);
    const pu = pr.reps;
    if(key==="strengthA"){
      // alternatives (Oti, 18.11.2026): home kit only (loop and resistance bands with a door anchor, dumbbells, chair, table, pull up bar).
      // Nordic curls stay out for good (no heel anchor). Alternative texts never start with "N × " so set trims elsewhere stay correct.
      d = {name:"Strength A", sub:"Pull + legs", hard:true, min:60, type:"strength", blocks:[
        {n:"Broad jumps + lateral bounds", d:"5 broad jumps, then 5 bounds per side, full intent, 90 s rest (soccer power)", s:dl?2:3,
          alt:[{n:"Squat jumps + skater hops", d:"5 squat jumps, then 5 skater hops per side, full intent, soft landing, 90 s rest (little space needed)"}]},
        {n:"Pull ups", d: wb>=5 ? `${sets} × ${pu}: strict, but pull the last 2 sets explosively to the chest (muscle up prep), 2 min rest` : `${sets} × ${pu} strict, 2 min rest`, s:sets, prog:{id:"pullups", reps:pu, note:pr.note},
          alt:[{n:"Band assisted pull ups", d:`${pu+2} reps, loop band over the bar under one knee, strict, 3 s lowering, 2 min rest`},
               {n:"Inverted rows under the table", d:`${[8,10,10][phase]} to ${[10,12,12][phase]} reps under a sturdy table, body straight, chest to the edge${phase===2?", 2 s pause at the top":""}, 2 min rest`}]},
        {n:"Bulgarian split squat", d:["12 per leg, bodyweight","10 per leg, 3 s lowering","8 per leg, pause at the bottom, then explode"][phase], s:dl?2:3,
          alt:[{n:"Reverse lunges", d:["12 per leg, bodyweight, step back","10 per leg, 3 s lowering, dumbbell at your chest","8 per leg with the dumbbell, pause at the bottom, then drive up"][phase]},
               {n:"Step ups onto the chair", d:["10 per leg onto a sturdy chair, push through the front heel","8 per leg, 3 s lowering","8 per leg holding the dumbbell, slow lowering, no push off the back foot"][phase]}]},
        {n:"Pistol progression", d:["Box pistol to knee height, 5 per leg","Box pistol to a lower box, 5 per leg","Pistol holding a door frame, 4 per leg"][phase], s:3,
          alt:[{n:"Skater squats", d:["5 per leg, back knee down to a cushion","5 per leg, back knee lightly to the floor","4 per leg, 3 s lowering, arms forward"][phase]},
               {n:"Cossack squats", d:["6 per side, hold the door frame","6 per side, free, heel stays down","5 per side, dumbbell at your chest"][phase]}]},
        // hamstrings (Oti, 18.11.2026): single leg Romanian deadlift with one dumbbell replaces the slider leg curls at the same place,
        // so block order, block count and the tick keys of earlier days stay the same
        {n:"Single leg Romanian deadlift", d:[`8 per leg @ ${dbKg()} kg, 3 s lowering, hips square, soft knee`,`8 per leg @ ${dbKg()} kg, 4 s lowering, 1 s pause at the bottom`,`6 per leg @ ${dbKg()} kg, 5 s lowering, then stand up powerfully`][phase], s:3,
          alt:[{n:"Band hamstring curl", d:["12 per leg, band low on the door anchor, lying on your stomach, curl in 1 s, lower in 3 s","10 per leg, lower in 4 s","8 per leg, 2 s hold at the top, lower in 5 s"][phase]}]},
        {n:"Copenhagen plank", d:`${[15,20,25][phase]} s per side, knee version first (groin injury prevention for soccer)`, s:dl?2:3,
          alt:[{n:"Band adductor pull", d:`${[12,15,15][phase]} per side, band at ankle height on the door anchor, pull the leg across in 1 s, back in 3 s`}]},
        {n:"Hammer curls", d:`8 to 10 @ ${dbKg()} kg`, s:3,
          alt:[{n:"Band hammer curls", d:"12 to 15, stand on the band, palms facing each other, 2 s lowering"}]},
        {n:"Hollow body hold", d:`${30+phase*10} s`, s:3,
          alt:[{n:"Dead bug", d:`${[8,10,12][phase]} per side, lower back pressed to the floor, 3 s reach`}]}]};
    } else {
      const pvBase = [["Push ups", Math.max(8,Math.round(maxPush*0.6)+(dl?-3:0)), Math.round(maxPush*0.75)],
                      ["Decline push ups (feet on chair)", Math.max(6,Math.round(maxPush*0.45)+(dl?-3:0)), Math.round(maxPush*0.6)],
                      ["Archer push ups", 5+(dl?-1:0), 8]][phase];
      const pp = progReps("push"+phase, pvBase[1], Math.max(pvBase[1], pvBase[2]), wkStart, dl);
      const pk = progReps("pike"+(phase===0?0:1), dl?6:8, 12, wkStart, dl);
      const cu = progReps("chinups", Math.max(3,Math.round(maxPU*0.5)) + (dl?-1:0), Math.max(4, Math.round(maxPU*0.75)), wkStart, dl);
      d = {name:"Strength B", sub:"Push + arms", hard:true, min:60, type:"strength", blocks:[
        {n:pvBase[0], d:`${sets} × ${pp.reps}${phase===2?" per side":""}`, s:sets, prog:{id:"push"+phase, reps:pp.reps, note:pp.note},
          alt:[{n:"Band resisted push ups", d:["8 to 12 reps, band across the upper back, ends under the hands","8 to 10 reps, 2 s lowering","6 to 8 reps, 2 s pause at the bottom"][phase]},
               {n:"DB floor press", d:`${["12","10","8"][phase]} per arm @ ${dbKg()} kg, elbows about 45 degrees, 2 s lowering`}]},
        {n:"Pike push ups", d:phase===0?`${pk.reps} reps`:`${pk.reps} reps, feet elevated`, s:4, prog:{id:"pike"+(phase===0?0:1), reps:pk.reps, note:pk.note},
          alt:[{n:"DB or band overhead press", d:[`10 to 12 per arm @ ${dbKg()} kg or a band under your feet, ribs down`,`8 to 10 per arm, 3 s lowering`,`8 to 10 per arm, seated on the chair, strict`][phase]}]},
        {n:"Dips", d:`${[6,8,10][phase]} to ${[8,10,12][phase]} reps on the parallel bars at the calisthenics park (two chairs if you train at home), full depth`, s:3,
          alt:[{n:"Chair dips", d:`${[8,10,12][phase]} to ${[10,12,15][phase]} reps, hands on a sturdy chair behind you, ${phase===2?"legs straight":"knees bent"}, upper arms to level`},
               {n:"Close grip push ups", d:`${[8,10,12][phase]} to ${[10,12,15][phase]} reps, hands under the shoulders, elbows close to the body`}]},
        {n:"Chin ups", d:`${cu.reps} reps, underhand`, s:3, prog:{id:"chinups", reps:cu.reps, note:cu.note},
          alt:[{n:"Band assisted chin ups", d:`${cu.reps+2} reps, loop band over the bar under one knee, underhand, 3 s lowering`},
               {n:"Band rows", d:"12 to 15, band on the door anchor at chest height, elbows back, 2 s squeeze"}]},
        {n:"DB overhead triceps extension", d:`10 to 12 @ ${dbKg()} kg, one dumbbell`, s:3,
          alt:[{n:"Band triceps pushdown", d:"12 to 15, band high on the door anchor, elbows at your sides, 2 s back up"}]},
        {n:"DB curls", d:`8 to 10 @ ${dbKg()} kg`, s:3,
          alt:[{n:"Band curls", d:"12 to 15, stand on the band, palms up, 2 s lowering"}]},
        {n:"Hanging knee raises", d:phase===2?"10, try 3 toes to bar":"10 reps", s:3,
          alt:[{n:"Lying leg raises", d:`${phase===2?12:10} reps, lower back pressed down, 3 s lowering`}]},
        {n:"False grip hang", d:"20 s, wrists over the bar, shoulders pulled down (muscle up prep)", s:3,
          alt:[{n:"Dead hang", d:"30 s, full grip, shoulders active, no swinging"}]}]};
    }
  }
  if(w >= B2_W0) block2Strength(d, key, w - B2_W0 + 1, dl);
  // plyometrics (Oti, 14.12.2026): from week 13 at the start of strength work. Appended as the LAST block (tick keys of
  // earlier blocks stay valid) and named "Plyos" so match day rules can drop it; the name tells Oti to do it first.
  if(w>=13 && !dl && key==="strengthA"){ const bj = d.blocks.find(b=>/^Broad jumps/.test(b.n)); if(bj) bj.d += ". Then 2 × 20 pogo hops: stiff ankles, quick ground contact, about 85 contacts in all"; }
  if(w>=13 && !dl && key==="strengthB"){ if(w >= B2_W0) d.blocks.unshift(PLYO_B()); else d.blocks.push(PLYO_B()); }
  d.sessionKey = key; if(dl) d.deload = true;
  return finishDef(d);
}
/* ================= block 2 (Oti, 14.12.2026), moved behind the rehab on 22.12.2026: 01.03. to 23.05.2027 =================
   Football and muscle up lead, 10k sub 45 by the end of March is second: one quality run a week (Wednesday) is the
   minimum dose, Saturday is football conditioning, Sunday an easy long run of at most 60 min or the match.
   Deload weeks 4 and 8; pull up max and muscle up attempt in weeks 6 and 12; 10k test Wednesday of week 12 (24.03.). */
const B2_W0 = 23;                                         // week index of Monday 01.03.2027 (was 15 = 04.01.; the rehab fills the weeks between, block 2 then starts at its week 1)
const B2_WB = [9,10,11,8,12,9,10,8,11,12,11,12];          // load pattern borrowed from block 1 (phase 2, deload on 8)
const B2_DL = b => b===4 || b===8;
function block2Strength(d, key, b, dl){
  const test = b===6 || b===12;
  if(key==="strengthA"){
    const hb = d.blocks.findIndex(x=>/^Hollow body/.test(x.n));
    if(hb>=0) d.blocks[hb] = {n:"Tuck L sit", d:`${[10,12,15][Math.min(2,Math.floor((b-1)/4))]} s on the parallel bars or two chairs, knees to chest, shoulders down`, s:3,
      alt:[{n:"Tuck L sit on the floor", d:"10 to 15 s, hands next to the hips, push the floor away, feet just off the ground"}]};
    const pu = d.blocks.findIndex(x=>/^Pull ups/.test(x.n));
    const mu = {n:"Muscle up transitions", d: dl ? "3 slow negatives from the top of the bar, 3 s each" : "4 band assisted transitions: false grip, explosive pull to the chest, lean over the bar, press out. 90 s rest", s: dl?2:3,
      alt:[{n:"Low bar transitions", d:"5 transitions on a bar at chest height, feet on the ground helping"}]};
    if(pu>=0) d.blocks.splice(pu+1, 0, mu);
    if(test) d.blocks.unshift({n:"Test: max pull ups + muscle up", d:"After the warm up: one set of strict pull ups to failure, log the number in Progress. Rest 5 min, then 3 muscle up attempts on the bar (band allowed for the third). Log a clean one as muscle up 1.", s:1});
    d.name = test ? "Strength A · test" : "Strength A"; d.sub = "Muscle up + legs";
  } else if(key==="strengthB"){
    const di = d.blocks.findIndex(x=>/^Dips/.test(x.n));
    if(di>=0) d.blocks.splice(di+1, 0, {n:"Straight bar dips", d: dl ? "2 × 5, slow" : `${[5,6,8][Math.min(2,Math.floor((b-1)/4))]} reps on the pull up bar or the low bar at the park: lean over, elbows back, press to straight arms (the top of a muscle up)`, s: dl?2:3,
      alt:[{n:"Bench dips with lean", d:"8 to 10 reps, chest forward over the hands, slow lowering"}]});
    // Tuck L sit lives on Friday (Oti, 14.12.2026): Monday's Strength A always runs compact, which drops the core finisher
    const hk = d.blocks.findIndex(x=>/^Hanging knee/.test(x.n));
    if(hk>=0) d.blocks[hk] = {n:"Tuck L sit", d:`${[10,12,15][Math.min(2,Math.floor((b-1)/4))]} s on the parallel bars or two chairs, knees to chest, shoulders down`, s:3,
      alt:[{n:"Tuck L sit on the floor", d:"10 to 15 s, hands next to the hips, push the floor away, feet just off the ground"}]};
    d.sub = "Push + muscle up top";
  }
}
function block2Run(key, b){
  const P = paces(), dl = B2_DL(b), E = `${pace(P.E2)} to ${pace(P.E1)}, HR under 150`;
  const WU = `15 min easy (${pace(P.E2)} to ${pace(P.E1)}, HR under 150), then 4 strides: 20 s each, smoothly speed up to about 5k pace, then 40 s easy jog or walk back`;
  const CD = "10 min easy jog, then walk 2 min";
  let d;
  if(key==="intervals"){
    // [type, reps, metres, recovery]; T = threshold (your 10k goal effort), I = intervals, R = relaxed deload reps
    const plan = [["T",3,1600,"2 min"],["I",6,800,"2 min"],["T",3,2000,"2 min"],["R",6,400,"2:30 min"],["T",4,2000,"2 min"],["I",5,1000,"2:30 min"],
                  ["T",3,3000,"3 min"],["R",6,400,"2:30 min"],["I",4,1200,"3 min"],["T",2,4000,"3 min"],["I",5,1000,"2 min"],["TEST"]][b-1];
    if(plan[0]==="TEST"){ const p5 = secs(latest("t5k"))/5;
      d = {name:"10k test", hard:true, keySession:true, min:75, type:"run", blocks:[{n:"Warm up", d:WU, s:1},
        {n:"10k time trial", d:`Run 10 km all out. Start at ${pace(p5*1.045)} and hold it evenly; after 7 km speed up if you still can, last 500 m everything. Goal: under 45:00. Log the time in Progress.`, s:1},{n:"Cool down", d:CD, s:1}]}; }
    else { const [z, reps, m, rec] = plan, ps = z==="T" ? P.T : z==="R" ? P.R : P.I, rep = mmss(ps*m/1000);
      d = {name: z==="T" ? "Threshold run" : "Intervals", hard:true, keySession:true, min: z==="T" ? 60 : 60, type:"run", blocks:[{n:"Warm up", d:WU, s:1},
        {n:`${reps} × ${m>=1000? (m/1000)+" km" : m+" m"}`, d:`Each rep: ${m} m in ${rep} min (${pace(ps)}). After each rep ${rec} slow jog. ${z==="T" ? "Comfortably hard, about 7 of 10: this is the pace that carries a 10k. Even, never racing the first rep." : z==="R" ? "Deload week: fast and relaxed, never strained." : "Hard but controlled, about 8 of 10."} If you cannot hold the pace, run the rest 8 s per km slower and tick them as reduced.`, s:reps},
        {n:"Cool down", d:CD, s:1}]}; }
  } else if(key==="easy"){
    const series = dl ? 1 : b<=3 ? 2 : 3;
    d = {name:"Football conditioning", hard:false, min:50, type:"run", blocks:[{n:"10 min easy jog", d:E, s:1},
      {n:"Repeated sprints", d:`${series} series of 6 × 15 s with one quick turn halfway, 20 s walk between the sprints, 3 min easy walk between the series. About 90 %, every sprint as fast as the first; stop a series when you clearly slow down.`, s:series},
      {n:"Ball wall", d:"10 min at a wall, garage or rebounder: 50 one touch passes per foot, then 50 first touches with your head up and a pass back. Inside and outside, both feet.", s:1}]};
  } else {
    const m = [45,50,55,40,55,50,60,40,60,55,50,40][b-1];
    d = {name:"Long run", hard:false, min:m+10, type:"run", blocks:[{n:`${m} min easy`, d:E, s:1}]};
  }
  d.sessionKey = key; if(dl) d.deload = true;
  return finishDef(d);
}
const PLYO_B = () => ({n:"Plyos · do these first, right after the warm up", d:"2 × 20 pogo hops (stiff ankles, quick contacts), 2 × 6 skater bounds per side (stick each landing 1 s), 2 × 5 single leg forward hops per leg (pistol prep). Full intent, 60 to 90 s rest, about 80 contacts. Skip if your legs are sore.", s:2,
  alt:[{n:"Low plyos", d:"2 × 20 pogo hops and 2 × 10 lateral line hops, about 60 contacts, for small spaces"}]});
function easyRunDef(min, fast){
  const P = paces(), E = `${pace(P.E2)} to ${pace(P.E1)}, HR under ${fast?145:150}`;
  const blocks = [{n:`${min} min easy`, d: fast? E+". Fasted: truly easy, walk if it feels hard." : E, s:1}];
  if(fast) blocks.push({n:"Break the fast", d:"40 g protein as the first thing you eat, right after the run", s:1});
  return finishDef({name: fast? "Easy run (fasted)" : "Easy run", sub:"", hard:false, keySession:false, min, type:"run", sessionKey:"easyRun", blocks});
}
function calRange(){
  const mon = mondayOf(new Date());
  return {start: addDays(mon,-1), end: addDays(mon,15)};
}
function parsePayload(p){
  if(p==null) return [];
  if(typeof p==="string"){ try{ p = JSON.parse(p); }catch(e){ return []; } }
  if(Array.isArray(p)) return p;
  return p.events || p.items || [];
}
function calEventsForDay(date){
  const k0 = date.getTime(), out = [];
  for(const list of Object.values(calEvents)){
    for(const ev of list){
      if(ev.status==="cancelled" || !ev.start || !ev.start.dateTime) continue;
      // training blocks the app itself exported to the calendar are not outside commitments
      if(/Quelle: Coach App/i.test(ev.description||"")) continue;
      const s = new Date(ev.start.dateTime), e = new Date(ev.end?.dateTime || ev.start.dateTime);
      const sm = (s - k0)/6e4, em = (e - k0)/6e4;
      if(em <= 0 || sm >= 1440) continue;
      out.push({t:ev.summary||"Busy", s:Math.max(sm,0), e:em, src:"cal", cont: sm<0});
    }
  }
  // student lessons ("Name - Musikunterricht") become one "Music lessons" block; a gap of 60 min or more splits it
  const LES = /musikunterricht|music lesson|schlagzeugunterricht/i;
  const les = out.filter(e=>LES.test(e.t)).sort((a,b)=>a.s-b.s), merged = [];
  for(const e of les){ const last = merged[merged.length-1]; if(last && e.s - last.e < 60) last.e = Math.max(last.e, e.e); else merged.push({t:"Music lessons", s:e.s, e:e.e, src:"cal"}); }
  return [...out.filter(e=>!LES.test(e.t)), ...merged];
}
function allDayFor(date){
  const k = dateKey(date), out = [];
  for(const list of Object.values(calEvents)) for(const ev of list){ if(ev.start?.date && ev.start.date<=k && (ev.end?.date||ev.start.date)>k) out.push(ev.summary||"All day"); }
  return out;
}
function startCalendar(){
  if(!mcp){ calState={status:"off",msg:"Calendar not available in this view"}; return; }
  const {start,end} = calRange();
  calState = {status:"loading", msg:"Reading calendar…"};
  for(const cid of profile.calendars){
    const input = {startTime:start.toISOString(), endTime:end.toISOString(), orderBy:"startTime", pageSize:250, timeZone:"Europe/Berlin"};
    if(cid!=="primary") input.calendarId = cid;
    mcp.watchTool(CAL_SERVER, "list_events", input, ev => {
      if(ev.type==="data"){
        calEvents[cid] = parsePayload(ev.result.payload);
        calState = {status:"ok", msg:"Calendar synced", at: ev.result.cache?.storedAt || Date.now()};
      } else {
        const c = ev.error?.code;
        if(["needs_reauth","server_not_connected","blocked_by_policy","approval_required","not_in_manifest"].includes(c)) delete calEvents[cid];
        calState = {status:"err", code:c, msg: calMsg(c)};
      }
      render();
    }, {refetchInterval: 15*60*1000});
  }
}
function calMsg(c){
  return ({needs_reauth:"Backend key rejected: check the key in Setup.",
    server_not_connected:"Connect the backend in Setup (gear icon).",
    selection_required:"Choose which Google Calendar connector to use in the prompt above.",
    not_in_manifest:"Calendar access was declined for this page. Reload to allow it.",
    blocked_by_policy:"Your organization blocks calendar access here.",
    server_unavailable:"Google Calendar did not answer. Showing your weekly template only."})[c] || "Calendar could not be read. Showing your weekly template only.";
}

/* ================= plan engine ================= */
// ILD teaching Saturdays: from the Arbeit calendar, with the known dates as a fallback beyond the loaded weeks
const ILD_RE = /\bILD\b/i;
const ILD_DATES = ["2026-10-10","2026-11-07","2026-12-05","2027-01-16","2027-02-13","2027-03-13","2027-04-10","2027-06-12"];
function isILD(date){ return ILD_DATES.includes(dateKey(date)) || calEventsForDay(date).some(e=>ILD_RE.test(e.t)) || allDayFor(date).some(t=>ILD_RE.test(t)); }
// Baden Wuerttemberg school holidays: the "...ferien" ranges in habits.noFast. No music lessons from the template then (Oti, 26.10.2026)
function isSchoolHoliday(date){
  const k = dateKey(date);
  try{ return (habits.noFast||[]).some(x=>/ferien/i.test(x.why||"") && x.from<=k && (x.to||x.from)>=k); }catch(e){ return false; }
}
function busyFor(date){
  const t = (profile.week[String(date.getDay())]||[]).map(x=>({t:x.t,s:toMin(x.s),e:toMin(x.e),src:"tmpl"}));
  if(isSchoolHoliday(date)) for(let i=t.length-1;i>=0;i--) if(/music lessons/i.test(t[i].t)) t.splice(i,1);
  const cal = calEventsForDay(date).filter(e=>!/bewegungspause|movement break/i.test(e.t));
  if(cal.some(e=>e.t==="Music lessons")) for(let i=t.length-1;i>=0;i--) if(/music lessons/i.test(t[i].t)) t.splice(i,1);
  for(const re of [/deep ?work/i, /lunch|mittag/i, /dinner|abendessen/i]) if(cal.some(e=>re.test(e.t))) for(let i=t.length-1;i>=0;i--) if(re.test(t[i].t)) t.splice(i,1);
  if((profile.footballDates||[]).includes(dateKey(date)) && !cal.some(e=>FB_RE.test(e.t))) t.push({t:"Football", s:toMin(profile.football.s), e:toMin(profile.football.e), src:"tmpl"});
  if(isILD(date)) for(let i=t.length-1;i>=0;i--) if(/songwriting/i.test(t[i].t)) t.splice(i,1);
  if(isILD(date) && !cal.some(e=>ILD_RE.test(e.t))) cal.push({t:"ILD", s:toMin("09:00"), e:toMin("16:00"), src:"cal"});
  let all = [...t, ...cal];
  // morning after a football evening (Oti, 04.12.2026): wake at 08:30, so deep work that would start earlier starts one hour after waking
  if(dateKey(date) >= FOOTBALL_RULES_FROM && footballDay(addDays(date,-1))){ const ds = toMin(FOOTBALL_WAKE) + profile.prepMin;
    all = all.map(b=> /deep ?work/i.test(b.t) && b.s < ds && b.e > ds + 30 ? {...b, s:ds, shifted:true} : b); }
  return all.sort((a,b)=>a.s-b.s);
}
function wakeFor(date){
  const base = toMin(profile.wake), afterMatch = dateKey(date) >= FOOTBALL_RULES_FROM && footballDay(addDays(date,-1));
  const anchor = afterMatch ? Math.max(base, toMin(FOOTBALL_WAKE)) : base, busy = busyFor(date);
  const first = busy.find(b=>b.e>240 && !b.cont);
  if(first && first.s < anchor + profile.prepMin){ const wk = first.s - profile.prepMin; return {wake: wk, early: base - wk > 30, reason:first.t, afterMatch}; }
  return {wake: anchor, early:false, afterMatch};
}
function bedFor(date){
  const next = wakeFor(addDays(date,1));
  const ideal = next.wake + 1440 - profile.sleepNeed;
  const rw = Math.max(1, weekIndex(date)), ramp = Math.max(1395, 1470 - 15*(rw-1));
  let target = Math.max(ideal, Math.min(date.getDay()===6 ? Math.min(ramp, 1425) : ramp, next.wake + 1440 - 390));
  if(typeof isEveningDay==="function" && habits && isEveningDay(date)) target = Math.min(target, toMin(habits.evening.time) + 45);
  const lastEnd = Math.min(1440+120, Math.max(0, ...busyFor(date).filter(b=>b.e>=17*60 && b.e-b.s<=16*60).map(b=>b.e)));
  // football evening (Hero League plan, Oti 14.11.2026): realistic lights out 23:45 (or 60 min after a later end), wake time stays
  if(footballDay(date) && target < Math.max(23*60+45, lastEnd+60)){ const b = Math.max(23*60+45, lastEnd+60); return {bed:b, late:true, reason:"football", nextWake:next.wake, inBed: next.wake+1440-b, early: next.early, earlyReason: next.reason}; }
  if(lastEnd && lastEnd + 45 > target) return {bed:lastEnd+60, late:true, reason:"late event", nextWake:next.wake, inBed: next.wake+1440-(lastEnd+60), early: next.early, earlyReason: next.reason};
  return {bed:target, late:false, ramp:target>ideal, nextWake:next.wake, inBed: next.wake+1440-target, early: next.early, earlyReason: next.reason};
}
function findSlot(busy, pref, len, earliest, latest){
  // lunch may be cut into by 10 min, deep work only needs a 10 min gap after it, everything else 20 min
  const free = t => busy.every(b => { const lunch = /lunch|mittag/i.test(b.t), focus = /deep ?work/i.test(b.t);
    return t + len + (lunch? -10 : 20) <= b.s || t >= b.e + (focus? 10 : lunch? 0 : 20); });
  for(let t=pref; t+len<=latest; t+=15) if(t>=earliest && free(t)) return t;
  for(let t=pref-15; t>=earliest; t-=15) if(t+len<=latest && free(t)) return t;
  return null;
}
const planCache = new Map();
/* ================= coach: load, match days, goal guard (Oti, 14.12.2026) =================
   Oti: "the plan does not adapt to my strain or my changes". Before this, weekPlan only knew fixed rules.
   Backtest on his own data 02.11. to 14.12.2026 (leg fatigue below, decay 1.5 days): the 4 days he cut the plan himself
   (09.11., 16.11., 23.11., 14.12.) scored 106, 113, 107, 146; every day that was not a Monday after football scored 66 at most.
   The only other day over 100 (07.12., 101) had HRV 24 % above baseline and the easy run went well, so HRV decides
   between a recovery run and a rest day. Research (14.12.2026): load ratios (ACWR) are not used as a hard injury rule,
   match fatigue can last up to 72 h, so the match day is the anchor of the week. */
const COACH_FROM = "2026-12-15";            // rules act on days from here on; past days keep the plan they had
const LEG_TAU = 1.5, LEG_HIGH = 100, LEG_FULL = 140;
const coachToday = () => (typeof window!=="undefined" && window.__coachToday) || dateKey(new Date());
function runMinutes(k){ return (health.workouts||[]).filter(w=>w.date===k && /run/i.test(w.type||"")).reduce((n,w)=>n+(w.min||0),0); }
// leg load of one finished day: football (watch zones), runs and strength with legs
function legLoadOf(k){
  const lg = logData.days[k]||{}, done = lg.done||{}, rir = lg.rir||{}, ws = (health.workouts||[]).filter(w=>w.date===k);
  let L = 0;
  const fbW = ws.find(w=>SOCCER_RE.test(String((logData.wtypes||{})[w.date+" "+w.start]||w.type||"")) || (done.football && (w.min||0)>=60 && !/run/i.test(w.type||"")));
  if(done.football || fbW){ const m = fbW?.min || 120, hi = fbW?.zones ? (fbW.zones[3]+fbW.zones[4])/100 : 0.35; L += m*(0.4+1.6*hi); }
  if(done.strengthA || done.strengthAB) L += 45 + (((rir.strengthA ?? rir.strengthAB) === 0) ? 15 : 0);
  if(done.strengthB) L += 5;
  const rm = runMinutes(k);
  if(done.intervals || done.test5k) L += 60;
  else if(done.long) L += (rm||60)*0.8;
  else if(done.easy) L += (rm||35)*0.5 + 20;
  else if(done.easyRun || rm) L += (rm||30)*0.5;
  return L;
}
function legFatigue(date){ let F = 0; for(let e=1;e<=7;e++) F += legLoadOf(dateKey(addDays(date,-e)))*Math.exp(-(e-0.5)/LEG_TAU); return Math.round(F); }
function readinessOf(date){
  const h = health.days[dateKey(date)]||{}, B = baselines(date);
  return { hrv: h.hrv && B.hrv ? Math.round((h.hrv/B.hrv-1)*100) : null, rhr: h.rhr && B.rhr ? Math.round((h.rhr-B.rhr)*10)/10 : null };
}
function legHeavy(def){ return !!def && (/^(strengthA|strengthAB|intervals|test5k|long|easy)$/.test(def.sessionKey||"") || def.footballWeek); }
function coachSig(){ const t = fromKey(coachToday()), r = readinessOf(t); return coachToday()+":"+legFatigue(t)+":"+r.hrv+":"+r.rhr; }
// put a displaced session on a later free day of the same week (not the day before or two days before a match)
function coachMove(days, from, def, w){
  for(const d of days){
    if(d.date <= from.date || d.session || dateKey(d.date) < coachToday() || (profile.overrides||{})[dateKey(d.date)]) continue;
    if(footballDay(d.date) || footballDay(addDays(d.date,1)) || (legHeavy(def) && footballDay(addDays(d.date,2)))) continue;
    if(isFast(d.date) && def.hard) continue;
    const t = findSlot(d.busy, toMin("17:00"), def.min, d.wake.wake+45, d.bed.bed-(def.hard?150:90));
    if(t!=null){ d.session = {def, start:t, end:t+def.min, moved:true, fromDay:SHORT[from.date.getDay()]}; return d; }
  }
  return null;
}
const CN = (d, en, de, why_en, why_de) => (d.coach = d.coach||[]).push({t:L(en,de), why:L(why_en,why_de), de:{t:de, why:why_de}});
function coachAdjust(days, w){
  const ov = profile.overrides||{}, today = coachToday();
  for(const d of days){
    const k = dateKey(d.date); if(k < COACH_FROM || ov[k] || !d.session || d.session.def.type==="sport") continue;
    const def = d.session.def;
    // match day minus 1: rest (Oti 14.12.2026 chose a rest day before the Hero League)
    if(footballDay(addDays(d.date,1))){
      CN(d, `Rest day instead of ${def.name}`, `Ruhetag statt ${def.name}`,
        "Match tomorrow: fresh legs. Optional 10 to 15 min activation (skips, 3 short strides, mobility).",
        "Morgen Spiel: frische Beine. Optional 10 bis 15 min Aktivierung (Skippings, 3 kurze Steigerungen, Mobility).");
      if(def.keySession && !coachMove(days, d, def, w)) d.lost = (d.lost||[]).concat(def.name);
      d.session = null; d.conflict = null; d.coachRest = true; continue;
    }
    // match day minus 2: no heavy legs, no plyometrics
    if(footballDay(addDays(d.date,2))){
      if(/^strength(A|AB)$/.test(def.sessionKey||"") || def.footballWeek){
        const B = noPlyo(sessionDef("strengthB", w));
        d.session = {...d.session, def:B, end:d.session.start+B.min};
        CN(d, `Strength B instead of ${def.name}`, `Strength B statt ${def.name}`,
          "Match in 2 days: upper body only. Leg strength 48 h before a match costs sprint power.",
          "In 2 Tagen Spiel: nur Oberkörper. Beinkraft 48 h vor dem Spiel kostet Sprintkraft.");
      } else if(def.type==="strength"){ const B = noPlyo(def); if(B.blocks.length!==def.blocks.length){ d.session = {...d.session, def:B}; CN(d, "No plyometrics today", "Heute keine Sprünge", "Match in 2 days.", "In 2 Tagen Spiel."); } }
      else if(def.hard){
        const moved = coachMove(days, d, def, w);
        const e = easyRunDef(30, isFast(d.date)); d.session = {...d.session, def:e, end:d.session.start+e.min};
        CN(d, `Easy run instead of ${def.name}`, `Lockerer Lauf statt ${def.name}`,
          moved ? `Match in 2 days. ${def.name} moves to ${DAY_NAMES[moved.date.getDay()]}.` : "Match in 2 days, and no free day for it this week.",
          moved ? `In 2 Tagen Spiel. ${def.name} rutscht auf ${L(DAY_NAMES[moved.date.getDay()], ["Sonntag","Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag"][moved.date.getDay()])}.` : "In 2 Tagen Spiel, und diese Woche ist kein freier Tag dafür.");
        if(!moved) d.lost = (d.lost||[]).concat(def.name);
      }
    }
    // today: leg fatigue and readiness
    if(k===today && d.session && (legHeavy(d.session.def) || d.session.afterHardSunday)){
      const cur = d.session.def, F = legFatigue(d.date), r = readinessOf(d.date);
      const redPhys = r.hrv!=null && r.hrv<=-15 && r.rhr!=null && r.rhr>=4;
      if(F>=LEG_HIGH || redPhys){
        const nums = `leg load ${F}, HRV ${r.hrv==null?"?":(r.hrv>=0?"+":"")+r.hrv+" %"}, resting HR ${r.rhr==null?"?":(r.rhr>=0?"+":"")+r.rhr}`;
        const numsDe = `Beinlast ${F}, HRV ${r.hrv==null?"?":(r.hrv>=0?"+":"")+r.hrv+" %"}, Ruhepuls ${r.rhr==null?"?":(r.rhr>=0?"+":"")+r.rhr}`;
        if((cur.keySession || /^strength(A|AB)$/.test(cur.sessionKey||"") || cur.footballWeek) && !cur.afterHardSunday){
          const moved = coachMove(days, d, cur, w); if(!moved) d.lost = (d.lost||[]).concat(cur.name);
        }
        if(F<LEG_FULL && !redPhys && r.hrv!=null && r.hrv>=15){
          if(d.session.afterHardSunday) continue;   // already the recovery run
          const e = easyRunDef(25, isFast(d.date)); e.name = "Recovery run"; e.sub = "HR under 140, walk if the legs are heavy";
          d.session = {...d.session, def:e, end:d.session.start+e.min};
          CN(d, `Recovery run instead of ${cur.name}`, `Erholungslauf statt ${cur.name}`, `Legs still loaded (${nums}), but your body recovered well.`, `Beine noch belastet (${numsDe}), aber dein Körper hat sich gut erholt.`);
        } else {
          d.session = null; d.conflict = null; d.coachRest = true;
          CN(d, `Rest day instead of ${cur.name}`, `Ruhetag statt ${cur.name}`, `Your legs have not recovered yet (${nums}). A 20 to 30 min walk is enough.`, `Deine Beine sind noch nicht erholt (${numsDe}). 20 bis 30 min Spaziergang reichen.`);
        }
      }
    }
  }
}
function noPlyo(def){ const d = structuredClone(def); d.blocks = d.blocks.filter(b=>!/^Plyos/.test(b.n)); d.lines = d.blocks.map(b=>`${b.n}${b.s>1?` (${b.s} sets)`:""}: ${b.d}`); d.total = d.blocks.reduce((n,b)=>n+b.s,0); return d; }
// goal guard (Oti, 14.12.2026): every week 2 pulling sessions (muscle up, 12 pull ups), 1 leg or pistol session, 1 quality run (10k sub 45)
function goalGuard(days){
  const ss = days.map(d=>d.session?.def).filter(Boolean);
  const pull = ss.filter(x=>/^strength/.test(x.sessionKey||"") || x.footballWeek).length;
  const legs = ss.filter(x=>/^strength(A|AB)$/.test(x.sessionKey||"") || x.footballWeek).length;
  const qual = ss.filter(x=>/^(intervals|test5k)$/.test(x.sessionKey||"") || (x.sessionKey==="long" && x.hard)).length;
  const miss = [];
  if(pull<2) miss.push(L(`pulling ${pull}/2 (muscle up, pull ups)`, `Ziehen ${pull}/2 (Muscle up, Klimmzüge)`));
  if(legs<1) miss.push(L("legs 0/1 (pistol)", "Beine 0/1 (Pistol)"));
  if(qual<1) miss.push(L("quality run 0/1 (10k goal)", "Qualitätslauf 0/1 (10k Ziel)"));
  return {pull, legs, qual, miss};
}
function weekPlan(monday){
  const key = coachSig()+"|"+dateKey(monday)+"|"+(profile.footballDates||[]).join()+"|"+((health&&health.workouts)||[]).filter(w=>SOCCER_RE.test(w.type||"")).map(w=>w.date+w.start).join()+"|"+Object.keys(calEvents).length+"|"+JSON.stringify(profile.sessions)+"|"+profile.blockStart+"|"+JSON.stringify(profile.overrides||{})+"|"+Object.values(calEvents).reduce((n,l)=>n+l.length,0)+"|"+progSig()+"|"+(typeof rehaSig==="function"?rehaSig():"");
  if(planCache.has(key)) return planCache.get(key);
  const w = weekIndex(monday);
  const days = [...Array(7)].map((_,i)=>{ const d=addDays(monday,i); const wk=wakeFor(d), bd=bedFor(d); return {date:d, busy:busyFor(d), wake:wk, bed:bd, session:null}; });
  const byDow = dow => days.find(x=>x.date.getDay()===dow);
  const unplaced = [];
  for(const [dow, s] of Object.entries(profile.sessions)){
    let day = byDow(Number(dow)); if(profile.planFrom && dateKey(day.date) < profile.planFrom) continue; let def = sessionDef(s.key, w), pref = toMin(s.pref), moved = false;
    const sun = byDow(0), fbSun = isFootball(sun.date);
    if(fbSun && s.key==="easy" && Number(dow)===6) continue;
    if(fbSun && s.key==="long"){ day = byDow(6); pref = toMin("16:00"); def = preMatchDef(); }
    if(s.key==="strengthA" && isFootball(addDays(day.date,-1))) def = afterFootball(def);
    let t = findSlot(day.busy, pref, def.min, day.wake.wake+45, day.bed.bed - (def.hard?150:90));
    if(t==null && def.type==="strength"){ const c = compactDef(def), tc = findSlot(day.busy, pref, c.min, day.wake.wake+45, day.bed.bed-150); if(tc!=null){ def = c; t = tc; } }
    if(t!=null) day.session = {def, start:t, end:t+def.min, moved, fromDay: moved? "Sun" : undefined};
    else unplaced.push({def, from:day});
  }
  for(const u of unplaced){
    let done = false;
    for(const f of profile.flex){
      const day = byDow(f.dow); if(day.session || (profile.planFrom && dateKey(day.date) < profile.planFrom)) continue;
      const t = findSlot(day.busy, toMin(f.pref), u.def.min, day.wake.wake+45, day.bed.bed-(u.def.hard?150:90));
      if(t!=null){ day.session = {def:u.def, start:t, end:t+u.def.min, moved:true, fromDay: SHORT[u.from.date.getDay()]}; done=true; break; }
    }
    if(!done) u.from.conflict = u.def.name;
  }
  for(const d of days){ if(isFootball(d.date) && !(profile.planFrom && dateKey(d.date) < profile.planFrom)){ const fb = d.busy.find(x=>FB_RE.test(x.t)) || {s:toMin(profile.football.s), e:toMin(profile.football.e)}; if(d.session && d.session.def.sessionKey!=="football") unplaced.push({def:d.session.def, from:d}); d.session = {def:footballDef(), start:fb.s, end:fb.e, moved:false}; } }
  // Monday after a hard Sunday (Oti, 15.11.2026): no Strength A, only a short recovery run.
  // Strength A moves to Friday as Strength A+B; if that does not fit, the upper body part goes after Wednesday's intervals.
  { const mon = byDow(1), sunPrev = addDays(monday,-1);
    if(mon.session && mon.session.def.sessionKey==="strengthA" && !(profile.overrides||{})[dateKey(mon.date)] && hardSunday(sunPrev) && !(profile.planFrom && dateKey(mon.date) < profile.planFrom)){
      const rec = easyRunDef(25, false); rec.name = "Recovery run"; rec.sub = "After a hard Sunday: Strength A moves to Friday";
      rec.blocks = rec.blocks.map(b=>/min easy$/.test(b.n)? {...b, n:"20 to 30 min very easy", d:"HR under 140, no strides. Legs heavy: walk 30 min briskly instead."} : b);
      rec.lines = rec.blocks.map(b=>`${b.n}${b.s>1?` (${b.s} sets)`:""}: ${b.d}`);
      const t = findSlot(mon.busy, mon.session.start, rec.min, mon.wake.wake+45, mon.bed.bed-90);
      mon.session = {def:rec, start: t ?? mon.session.start, end:(t ?? mon.session.start)+rec.min, moved:false, afterHardSunday:true};
      const fri = byDow(5), wed = byDow(3);
      let placed = false;
      if(fri.session && fri.session.def.sessionKey==="strengthB"){
        const c = comboDef(w), tc = findSlot(fri.busy, fri.session.start, c.min, fri.wake.wake+45, fri.bed.bed-150);
        if(tc!=null){ c.sub = "Strength A from Monday plus B, combined"; fri.session = {def:c, start:tc, end:tc+c.min, moved:true, fromDay:"Mon"}; placed = true; }
      }
      if(!placed && wed.session && wed.session.def.type==="run" && findSlot(wed.busy.filter(b=>!(b.s>=wed.session.start && b.e<=wed.session.end)), wed.session.start, wed.session.def.min+25, 0, wed.bed.bed-150)===wed.session.start){
        const A = sessionDef("strengthA", w), add = A.blocks.filter(b=>/^Pull ups|^Hammer|^Copenhagen/.test(b.n)).map(b=>({...b, n:"After the run: "+b.n}));
        const def = structuredClone(wed.session.def); def.blocks = [...def.blocks, ...add]; def.min += 25; def.sub = (def.sub? def.sub+" · ":"")+"plus Strength A upper body (Monday was recovery)";
        def.lines = def.blocks.map(b=>`${b.n}${b.s>1?` (${b.s} sets)`:""}: ${b.d}`); def.total = def.blocks.reduce((n,b)=>n+b.s,0);
        wed.session = {...wed.session, def, end:wed.session.start+def.min}; placed = true;
      }
      if(!placed) mon.conflict = "Strength A (no free slot after the hard Sunday)";
      mon.strengthAMoved = placed;
    } }
  // football week (Oti, 04.12.2026): intervals ran 1 of 6 times since 26.10., four times moved and then dropped. After a football
  // Sunday the Wednesday intervals drop out (football counts as the hard run) and Strength A+B plus repeated sprints is the one
  // strength session of the week: Wednesday if it fits there, else Friday, else the flex day. Separate A and B drop out.
  // Tests (5k, 10k) stay. Days with a logged change stay as they are. If no day has a slot, the old order stays.
  { const wed = byDow(3), sunPrev = addDays(monday,-1), ov = profile.overrides||{};
    if(dateKey(monday) >= FOOTBALL_RULES_FROM && weekIndex(monday) < B2_W0 && footballDay(sunPrev) && wed.session && !ov[dateKey(wed.date)]
       && wed.session.def.keySession && /^(Intervals|Hill repeats)$/.test(wed.session.def.name)){
      const c = footballWeekDef(w), fri = byDow(5);
      const cands = [[wed, wed.session.start], [fri, fri.session ? fri.session.start : toMin("14:00")], ...profile.flex.map(f=>[byDow(f.dow), toMin(f.pref)])];
      let hit = null;
      for(const [d, pref] of cands){
        if(ov[dateKey(d.date)] || (d.session && d!==wed && !/^strength(A|B|AB)$/.test(d.session.def.sessionKey||""))) continue;
        const tc = findSlot(d.busy, pref, c.min, d.wake.wake+45, d.bed.bed-150);
        if(tc!=null){ hit = [d, tc]; break; }
      }
      if(hit){
        const [hd, tc] = hit;
        for(const d of days){
          if(d.session && !ov[dateKey(d.date)] && (/^strength(A|B|AB)$/.test(d.session.def.sessionKey||"") || d===wed)) d.session = null;
          if(d.conflict && /Strength|Intervals/.test(d.conflict)) d.conflict = null; }
        hd.session = {def:c, start:tc, end:tc+c.min, moved:false, footballWeek:true};
        const mon = byDow(1); mon.strengthAMoved = false;
        if(mon.session && mon.session.afterHardSunday){ mon.session.def = structuredClone(mon.session.def); mon.session.def.sub = `After football: strength and sprints come on ${DAY_NAMES[hd.date.getDay()]}`; }
      }
    } }
  coachAdjust(days, w);
  // one off changes for single days (Today → Change today's training)
  for(const d of days){
    const o = (profile.overrides||{})[dateKey(d.date)]; if(!o) continue;
    if(o.key==="rest"){ d.session = null; d.conflict = null; d.override = true; continue; }
    let def = o.key==="easyRun" ? easyRunDef(o.min||30, isFast(d.date)) : sessionDef(o.key, w);
    if(o.key==="strengthA" && isFootball(addDays(d.date,-1))) def = afterFootball(def);
    let st = o.start ? toMin(o.start) : findSlot(d.busy, toMin("17:00"), def.min, d.wake.wake+45, d.bed.bed-(def.hard?150:90));
    if(st==null) st = toMin("17:00");
    d.session = {def, start:st, end:st+def.min, moved:false, override:true}; d.conflict = null;
  }
  // an override on Friday or Wednesday replaced the moved Strength A: flag it on Monday instead of losing it silently
  { const mon = byDow(1); if(mon.strengthAMoved){ const ov = profile.overrides||{};
      if(ov[dateKey(byDow(5).date)] || ov[dateKey(byDow(3).date)]) if(!days.some(d=>d.session && /strengthA/.test(d.session.def.sessionKey||"") && d!==mon)) mon.conflict = "Strength A (moved session was replaced by a change)"; } }
  // ILD Saturday: training moves to 17:30 and stays easy (no sprints, no tempo, no intervals)
  for(const d of days){
    if(!d.session || d.session.override || d.session.def.type==="sport" || !isILD(d.date)) continue;
    let def = d.session.def;
    if(def.type==="run"){
      const easyMin = def.blocks.map(b=>/^(\d+) min easy$/.exec(b.n)).filter(Boolean).reduce((n,m)=>n+Number(m[1]),0) || 30;
      def = easyRunDef(Math.min(easyMin, 60), false); def.name = "Easy run after ILD"; def.sub = "ILD day: easy only, sprints and tempo dropped";
    }
    const st = toMin("17:30");
    d.session = {...d.session, def, start:st, end:st+def.min, ild:true}; d.conflict = null;
  }
  // rehab plan (22.12.2026, js/app-16.js): replaces every session while it runs
  const reha = typeof rehaApply==="function" && rehaApply(days);
  // hard day after a late night becomes a flag
  days.forEach((d,i)=>{ const prev = i>0? days[i-1] : {bed:bedFor(addDays(d.date,-1))}; d.afterLate = prev.bed.late && prev.bed.bed >= 23*60+30; });
  // goal guard: reports missing weekly doses (briefing and Today). It does not add sessions by itself:
  // Oti declined an automatic Strength B on the Tuesday flex evening after ETS (14.12.2026).
  const guard = !reha && dateKey(addDays(monday,6)) >= COACH_FROM ? goalGuard(days) : null;
  const res = {w, days, guard}; planCache.clear(); planCache.set(key,res); return res;
}
function dayFromPlan(date){ return weekPlan(mondayOf(date)).days.find(d=>dateKey(d.date)===dateKey(date)); }

/* ================= recovery ================= */
function baselines(date){
  const keys = [...Array(21)].map((_,i)=>dateKey(addDays(date,-(i+1))));
  return { rhr: mean(keys.map(x=>health.days[x]?.rhr).filter(Boolean)), hrv: mean(keys.map(x=>health.days[x]?.hrv).filter(Boolean)) };
}
// Validated on Oti's own history (Jun to Sep 2026): the old one night rule fired 6 times in 87 nights, 5 of them travel (USA flights in July)
// or noise and 1 real illness (30/31 Aug). Rule now: RISK = night pulse up two nights in a row, or breathing AND pulse up the same night.
// A single raised night is only a "watch" note (no training change).
function illFlags(date){
  const k = dateKey(date), h = health.days[k]||{}, keys = [...Array(21)].map((_,i)=>dateKey(addDays(date,-(i+1))));
  const base = f => { const v = keys.map(x=>health.days[x]?.[f]).filter(x=>x!=null); return v.length>=5 ? mean(v) : null; };
  const bR = base("rr"), bH = base("hrn");
  return {rr: h.rr!=null && bR!=null && h.rr - bR > 0.8, hrn: h.hrn!=null && bH!=null && h.hrn - bH > 5, h, bR, bH};
}
function illness(date){
  const t = illFlags(date); if(!t.rr && !t.hrn) return null;
  const y = illFlags(addDays(date,-1)), out = [];
  if(t.rr) out.push(`breathing ${t.h.rr.toFixed(1)}/min (normal ${t.bR.toFixed(1)})`);
  if(t.hrn) out.push(`night pulse ${Math.round(t.h.hrn)} (normal ${Math.round(t.bH)})`);
  const risk = (t.hrn && y.hrn) || (t.rr && t.hrn);
  return risk ? {level:"risk", text:"Illness risk: " + out.join(", ") + (t.hrn && y.hrn ? ", second night in a row" : "")}
              : {level:"watch", text:"Watch: " + out.join(", ") + ". One night alone is often travel, a late night or alcohol. Go easy only if you feel off."};
}
function sleepMinFor(k){ const h = health.days[k]||{}, lg = logData.days[k]||{}; return h.sleepMin ?? (lg.sleepH ? lg.sleepH*60 : null); }
function recovery(date){
  const k = dateKey(date), h = health.days[k]||{}, lg = logData.days[k]||{}, B = baselines(date);
  const parts = []; let ws = 0, ss = 0;
  if(h.hrv && B.hrv){ const s = clamp(50 + (h.hrv/B.hrv-1)*250, 0, 100); ws+=.4; ss+=.4*s; const p=Math.round((h.hrv/B.hrv-1)*100); parts.push([s>=50?"g":s>=30?"y":"r", `HRV ${Math.round(h.hrv)} ms (${p>=0?"+":""}${p}%)`]); }
  if(h.rhr && B.rhr){ const dlt = h.rhr - B.rhr, s = clamp(60 - dlt*9, 0, 100); ws+=.3; ss+=.3*s; parts.push([dlt<3?"g":dlt<6?"y":"r", `RHR ${Math.round(h.rhr)} (${dlt>=0?"+":""}${Math.round(dlt)})`]); }
  const sm = sleepMinFor(k);
  // sleep keeps 30 % in total: length 60, quality 25, efficiency 15 of it (Oti 22.12.2026). The quality score follows the length almost
  // one to one (r 0.92 over 8 nights), so it must not get extra weight. A missing value simply drops out.
  if(sm){ const s = clamp(sm/profile.asleepNeed*100, 0, 100), hw = h.sleepMin!=null, q = hw ? h.sq : null, e = hw ? h.eff : null, es = e!=null ? clamp((e-75)/15*100, 0, 100) : null;
    const wq = q!=null ? .25 : 0, we = es!=null ? .15 : 0, mix = (.6*s + wq*(q||0) + we*(es||0))/(.6+wq+we); ws+=.3; ss+=.3*mix;
    if(q!=null) parts.push([q>=75?"g":q>=50?"y":"r", `${L("Sleep quality","Schlafqualität")} ${q}`]); if(e!=null) parts.push([e>=85?"g":e>=75?"y":"r", `${L("Sleep efficiency","Schlafeffizienz")} ${Math.round(e)} %`]); parts.push([s>=88?"g":s>=75?"y":"r", `Slept ${dur(sm)}`]); }
  let score = ws ? ss/ws : null;
  if(lg.feel){ const f = [15,35,55,75,90][lg.feel-1]; score = score==null ? f : score + (lg.feel-3)*6; parts.push([lg.feel>=3?"g":lg.feel===2?"y":"r", ["Feeling wrecked","Feeling flat","Feeling normal","Feeling good","Feeling great"][lg.feel-1]]); }
  const d = dayFromPlan(date);
  if(d?.afterLate){ if(score!=null) score -= 5; parts.push(["y","Late night before"]); }
  if(score==null) return {score:null, parts, level:"none", estimated:true};
  score = Math.round(clamp(score,1,99));
  const ill0 = illness(date), ill = ill0?.level==="risk" ? ill0 : null; if(ill0) parts.unshift([ill ? "r" : "y", ill0.text]);
  let level = score>=67?"g":score>=34?"y":"r"; if(ill && level==="g") level = "y";
  return {score, parts, level, ill, estimated: !(h.hrv && B.hrv)};
}
function adjust(def, level){
  if(!def) return null;
  if(def.type==="sport") return level==="r"? {t:"Red before football", lines:["Play at most one half","Skip the sprint duels and drink a lot"]} : null;
  if(level==="r"){
    if(def.keySession) return {t:"Protect the key session", lines:["Move it to tomorrow or the next free slot, don't drop it","Today: 30 min walk + 10 min mobility"]};
    if(def.type==="strength") return {t:"Minimum dose", lines:["Only the first exercise, 2 easy sets","Then 15 min mobility and done"]};
    return {t:"Swap", lines:["Walk 30 to 45 min instead of running"]};
  }
  if(level==="y"){
    if(def.keySession) return {t:"Key session stays", lines:["Do it fully","Stop if two reps come in 5 s/km slower than target"]};
    if(def.type==="strength") return {t:"Trim", lines:["Drop the last set of every exercise after the first","Stop every set 2 reps before failure"]};
    return {t:"Trim", lines:["Cut the run by 20%, keep it truly easy"]};
  }
  return null;
}
const REC_COLOR = {g:"var(--rec-g)", y:"var(--rec-y)", r:"var(--rec-r)", none:"var(--muted)"};
const VERDICT = {g:"Green. Your body can take load today. Go after it.", y:"Yellow. Train, but hold something back.", r:"Red. Recovery beats training today.", none:"No data for last night yet. Do the check in below."};

/* ================= rings ================= */
function ring(pct, color, size, stroke, valueHtml, label, vSize){
  const r = (size-stroke)/2, c = 2*Math.PI*r, p = pct==null ? 0 : clamp(pct,0,1);
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${stroke}"/>
    <circle class="arc" cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c*(1-p)).toFixed(1)}" /></svg>
    <div class="c"><div class="v" style="font-size:${vSize||Math.round(size*0.26)}px">${valueHtml}</div>${label?`<div class="l">${label}</div>`:""}</div></div>`;
}
const CHECK_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;

/* ================= logging ================= */
function doneCount(k, def){ const s = logData.days[k]?.sets || {}; let n = 0; def.blocks.forEach((b,bi)=>{ for(let i=0;i<b.s;i++) if(s[`${def.sessionKey}:${bi}:${i}`]) n++; }); return n; }
// a session counts as done when all training sets are ticked; meal blocks ("Break the fast") do not count
function trainingDone(k, def){ const st = logData.days[k]?.sets || {}; return def.blocks.every((b,bi)=>/break the fast/i.test(b.n) || [...Array(b.s)].every((_,i)=>st[`${def.sessionKey}:${bi}:${i}`])); }
function watchConfirmed(k){ const L = logData.days[k]; return !!(L?.autoDone && L.auto && Object.keys(L.auto).length); }
function isDone(k, def){ return !!logData.days[k]?.done?.[def.sessionKey] || watchConfirmed(k); }
// short technique videos: opens a YouTube search for a good tutorial (no fixed video that could disappear)
const HOWTO = [[/broad jump/i,"broad jump lateral bound technique"],[/pull ups/i,"strict pull up technique tutorial"],[/chin ups/i,"chin up technique tutorial"],[/bulgarian/i,"bulgarian split squat bodyweight technique"],[/pistol/i,"box pistol squat progression tutorial"],[/romanian deadlift/i,"single leg romanian deadlift dumbbell technique"],[/copenhagen/i,"copenhagen plank knee version tutorial"],[/hammer curl/i,"dumbbell hammer curl technique"],[/db curls/i,"dumbbell curl technique"],[/hollow/i,"hollow body hold tutorial"],[/archer push/i,"archer push up progression tutorial"],[/decline push/i,"decline push up technique"],[/pike push/i,"pike push up tutorial"],[/^push ups/i,"perfect push up technique"],[/^dips/i,"parallel bar dips technique"],[/overhead triceps/i,"dumbbell overhead triceps extension technique"],[/hanging knee/i,"hanging knee raise technique"],[/false grip/i,"false grip hang muscle up tutorial"],[/warm up \+ mobility/i,"5 minute full body warm up mobility routine"]];
function howto(n){ const h = HOWTO.find(([re])=>re.test(n)); return h ? `<a class="small" href="https://www.youtube.com/results?search_query=${encodeURIComponent(h[1])}" target="_blank" rel="noopener" style="color:var(--lift);font-weight:600;text-decoration:none;white-space:nowrap">▶ Video</a>` : ""; }
/* ---- alternatives and extra sets (Oti, 18.11.2026) ----
   Both live in the log doc of the day, keyed "<sessionKey>:<block index>" exactly like the set ticks, and both remember the
   original exercise name, so a changed plan for that day (compact, after football) never shows them on another exercise:
     L.alt[key] = {o:"<original name>", a:"<alternative name>"}       the alternative chosen for that day
     L.xs[key]  = {o:"<original name>", n:<count>, t:{"0":true|"r"}}   extra sets; never needed for "session done"
   Plain objects keyed by id: the three way merge of the log in api.js merges them per key like L.sets. Logs without them stay valid. */
const blkKey = (sk, bi) => `${sk}:${bi}`;
function altFor(L, sk, bi, b){ const a = L && L.alt && L.alt[blkKey(sk,bi)]; if(!a || !b || !Array.isArray(b.alt) || a.o !== b.n) return null; return b.alt.find(x=>x.n===a.a) || null; }
function xsFor(L, sk, bi, b){ const x = L && L.xs && L.xs[blkKey(sk,bi)]; return x && b && x.o === b.n && Number(x.n) > 0 ? x : null; }
const isExBlock = b => !/warm up|mobility|cool down|break the fast/i.test(b.n);
function defLines(d){ return d.blocks.filter(b=>!b.skip).map(b=>`${b.n}${b.s>1?` (${b.s} sets)`:""}: ${b.d}`); }
// the def as trained that day: chosen alternatives replace name and text (tick keys and set counts stay the same)
function withAlt(def, k){
  const L = logData.days[k]; if(!def || !L || !L.alt) return def;
  let ch = false; const blocks = def.blocks.map((b,bi)=>{ const a = altFor(L, def.sessionKey, bi, b); if(!a) return b; ch = true;
    return {...b, n:a.n, d:a.d + (/ \(easy\)$/.test(b.d) ? " (easy)" : ""), altOf:b.n, prog:undefined}; });
  if(!ch) return def; const d = {...def, blocks}; d.lines = defLines(d); return d;
}
// the progression entry of a block, written when you tick the original (never for an alternative)
function progMark(L, def, bi){ const b = def.blocks[bi]; if(!b || !b.prog || altFor(L, def.sessionKey, bi, b)) return;
  L.prog = L.prog||{}; L.prog[b.prog.id] = {sk:def.sessionKey, bi:Number(bi), sets:b.s, reps:b.prog.reps, lvl: L.form, dl: !!def.deload, full: !!L.fullPlan}; }
function blocksHtml(def, k){
  const Lg = logData.days[k] || {}, s = Lg.sets || {}, str = def.type==="strength";
  return def.blocks.map((b,bi)=>{
    if(b.skip) return "";
    const sk = def.sessionKey, a = str ? altFor(Lg, sk, bi, b) : null, x = str ? xsFor(Lg, sk, bi, b) : null, nm = a ? a.n : b.n, ds = a ? a.d + (/ \(easy\)$/.test(b.d) ? " (easy)" : "") : b.d;
    let on = 0; const boxes = [...Array(b.s)].map((_,i)=>{ const id=`${sk}:${bi}:${i}`, v = s[id], c=!!v, rd = v==="r"; if(c) on++;
      return `<button class="check ${c?"on":""} ${rd?"rd":""}" data-k="${k}" data-id="${id}" aria-pressed="${c}" aria-label="${esc(tr(nm))} ${L("set","Satz")} ${i+1}${rd?L(" reduced"," reduziert"):""}"><span class="n">${i+1}</span>${rd?`<span class="rdm">−</span>`:CHECK_SVG}</button>`; }).join("");
    let xon = 0; const xboxes = x ? [...Array(Number(x.n))].map((_,j)=>{ const v = (x.t||{})[j], c = !!v, rd = v==="r"; if(c) xon++;
      return `<button class="check xchk ${c?"on":""} ${rd?"rd":""}" data-k="${k}" data-xk="${blkKey(sk,bi)}" data-xi="${j}" aria-pressed="${c}" aria-label="${esc(tr(nm))} ${L("extra set","Zusatzsatz")} ${j+1}${rd?L(" reduced"," reduziert"):""}"><span class="n">+${j+1}</span>${rd?`<span class="rdm">−</span>`:CHECK_SVG}</button>`; }).join("") : "";
    const note = !a && b.prog?.note ? `<div class="small" style="color:var(--lift);margin-top:2px">${esc(b.prog.note)}</div>` : "";
    const alts = str && Array.isArray(b.alt) ? b.alt : [], ai = a ? alts.indexOf(a) : -1, nxt = ai+1 < alts.length ? alts[ai+1] : null;
    const altBtn = alts.length ? `<button type="button" class="ghost kxbtn" data-alt="${blkKey(sk,bi)}" data-k="${k}" data-ai="${ai+1 < alts.length ? ai+1 : -1}" aria-label="${esc(L("Switch to ","Wechseln zu ")+tr(nxt? nxt.n : b.n))}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg><span>${nxt ? (alts.length>1 ? `${L("Alternative","Alternative")} ${ai+2}` : L("Alternative","Alternative")) : L("Original","Original")}</span></button>` : "";
    const xBtns = str && isExBlock(b) ? `<button type="button" class="ghost kxbtn" data-xadd="${blkKey(sk,bi)}" data-k="${k}" aria-label="${esc(L("Add a set to ","Satz hinzufügen zu ")+tr(nm))}">${L("+ Set","+ Satz")}</button>${x?`<button type="button" class="ghost kxbtn" data-xdel="${blkKey(sk,bi)}" data-k="${k}" aria-label="${esc(L("Remove the last extra set of ","Letzten Zusatzsatz entfernen bei ")+tr(nm))}">${L("− Set","− Satz")}</button>`:""}` : "";
    const ctl = altBtn || xBtns ? `<div class="kxrow">${altBtn}${xBtns}</div>` : "";
    return `<div class="block ${on===b.s?"done":""} ${a?"isalt":""}"><div class="bh"><span class="bn">${esc(nm)}</span><span class="row" style="gap:10px;flex-wrap:nowrap">${str||def.type==="reha"?howto(nm):""}<span class="small muted mono">${on}/${b.s}${x?` +${xon}`:""}</span></span></div>${a?`<div class="small muted kxof"><span>${L("Instead of","Statt")}</span> <span>${esc(b.n)}</span></div>`:""}<div class="bd">${esc(ds)}</div>${note}<div class="sets">${boxes}${xboxes}</div>${ctl}</div>`;
  }).join("") + (str ? `<p class="small muted" style="margin:4px 2px 0">Tap a set once for done, twice for reduced reps, a third time to clear.</p><p class="small muted" style="margin:2px 2px 0">${L("Extra sets are optional and do not count for done.","Zusatzsätze sind freiwillig und zählen nicht für erledigt.")}</p>` : "");
}
// reps in reserve after the last sets of a strength session (0, 1, 2, 3+); drives the progression
function rirHtml(def, k){
  if(!def || def.type!=="strength") return "";
  const L = logData.days[k]||{}, v = L.rir?.[def.sessionKey];
  if(!doneCount(k, def)) return "";
  return `<div class="card" style="gap:8px"><div style="font-weight:700">How many more reps could you have done on your last sets?</div>
    <div class="row" style="gap:8px">${[0,1,2,3].map(n=>`<button type="button" class="${v===n?"primary":"ghost"}" data-rir="${n}" data-k="${k}" data-sk="${def.sessionKey}">${n===3?"3+":n}</button>`).join("")}</div>
    <p class="small muted">2 or more with every set done means one rep more next time.</p></div>`;
}
function bindRir(root){
  document.querySelectorAll(root+" [data-rir]").forEach(b=>b.onclick = async ()=>{ const L = logData.days[b.dataset.k] = logData.days[b.dataset.k]||{}; L.rir = L.rir||{}; L.rir[b.dataset.sk] = Number(b.dataset.rir); bumpLog(); planCache.clear(); render(); await saveDoc("log", logData); });
}
function bindChecks(root, defFor){
  document.querySelectorAll(root+" .check:not(.mbc):not(.xchk)").forEach(btn=>btn.addEventListener("click", async ()=>{
    const k = btn.dataset.k, id = btn.dataset.id, L = logData.days[k] = logData.days[k]||{};
    const def = defFor(k);
    L.sets = L.sets||{};
    const cur = L.sets[id];
    if(def && def.type==="strength"){ if(!cur) L.sets[id] = true; else if(cur===true) L.sets[id] = "r"; else delete L.sets[id]; }
    else { if(cur) delete L.sets[id]; else L.sets[id] = true; }
    L.manual = true;
    if(def){
      L.done = L.done||{}; const was = !!L.done[def.sessionKey]; L.done[def.sessionKey] = trainingDone(k,def) || watchConfirmed(k); if(!was && L.done[def.sessionKey]) L.doneAt = Date.now();
      // remember what this block was when you trained it (for the progression) and the day form
      const bi = Number(id.split(":")[1]);
      if(!L.form) L.form = recLevel(k);          // the real recovery level of that day, kept once you trained
      progMark(L, def, bi);                      // not for a chosen alternative (Oti, 18.11.2026)
    }
    bumpLog(); planCache.clear(); render(); await saveDoc("log", logData);
  }));
  bindRir(root);
  bindKx(root, defFor);
}
// alternative switch, extra sets: same save path as the ticks (log doc, three way merge on the server)
function bindKx(root, defFor){
  const blk = (k, key) => { const def = defFor(k); if(!def) return {}; const [sk, bi] = [key.slice(0, key.lastIndexOf(":")), Number(key.slice(key.lastIndexOf(":")+1))]; return {def, sk, bi, b: def.sessionKey===sk ? def.blocks[bi] : null}; };
  const save = async (sched) => { bumpLog(); planCache.clear(); render(); await saveDoc("log", logData); if(sched && typeof writeSchedule==="function") writeSchedule(true); };
  document.querySelectorAll(root+" [data-alt]").forEach(btn=>btn.addEventListener("click", async ()=>{
    const k = btn.dataset.k, key = btn.dataset.alt, {def, bi, b} = blk(k, key); if(!b || !Array.isArray(b.alt)) return;
    const L = logData.days[k] = logData.days[k]||{}, ai = Number(btn.dataset.ai);
    if(ai >= 0 && b.alt[ai]){ L.alt = L.alt||{}; L.alt[key] = {o:b.n, a:b.alt[ai].n}; }
    else if(L.alt){ delete L.alt[key]; if(!Object.keys(L.alt).length) delete L.alt;
      // back to the original with sets already ticked: they count for the original's progression again
      if([...Array(b.s)].some((_,i)=>(L.sets||{})[`${key}:${i}`])){ if(!L.form) L.form = recLevel(k); progMark(L, def, bi); } }
    await save(true); }));
  document.querySelectorAll(root+" [data-xadd]").forEach(btn=>btn.addEventListener("click", async ()=>{
    const k = btn.dataset.k, key = btn.dataset.xadd, {b} = blk(k, key); if(!b) return;
    const L = logData.days[k] = logData.days[k]||{}; L.xs = L.xs||{};
    const x = xsFor(L, key.slice(0, key.lastIndexOf(":")), Number(key.slice(key.lastIndexOf(":")+1)), b);
    if(x){ if(x.n < 6) x.n = Number(x.n) + 1; } else L.xs[key] = {o:b.n, n:1, t:{}};
    await save(false); }));
  document.querySelectorAll(root+" [data-xdel]").forEach(btn=>btn.addEventListener("click", async ()=>{
    const k = btn.dataset.k, key = btn.dataset.xdel, L = logData.days[k]; const x = L && L.xs && L.xs[key]; if(!x) return;
    x.n = Math.max(0, Number(x.n) - 1); if(x.t) delete x.t[x.n];
    if(!x.n){ delete L.xs[key]; if(!Object.keys(L.xs).length) delete L.xs; }
    await save(false); }));
  document.querySelectorAll(root+" .xchk").forEach(btn=>btn.addEventListener("click", async ()=>{
    const k = btn.dataset.k, key = btn.dataset.xk, j = btn.dataset.xi, L = logData.days[k]; const x = L && L.xs && L.xs[key]; if(!x) return;
    x.t = x.t||{}; const cur = x.t[j];
    if(!cur) x.t[j] = true; else if(cur===true) x.t[j] = "r"; else delete x.t[j];
    await save(false); }));
}
function defForKey(k){ const d = dayFromPlan(fromKey(k)); return d?.session?.def ? formDef(d.session.def, formLevel(k)) : null; }

/* ================= timeline ================= */
function lastMealFor(d){
  const din = d.busy.find(b=>/dinner|abendessen/i.test(b.t)); if(din) return din.s;
  let lm = d.bed.bed - 180;
  for(const b of d.busy) if(b.s >= 17*60 && b.s < lm && b.e > lm - 60) lm = Math.min(lm, b.s - 15);
  return lm;
}
function strip(d, withAxis){
  const S=5*60, E=25*60, W=E-S, pct = m => ((clamp(m,S,E)-S)/W*100).toFixed(2)+"%", wid = (a,b) => ((clamp(b,S,E)-clamp(a,S,E))/W*100).toFixed(2)+"%";
  let h = "";
  for(let t=6*60;t<E;t+=180) h += `<i class="tick" style="left:${pct(t)}"></i>`;
  if(d.wake.wake > S) h += `<div class="blk sleepb" style="left:0;width:${wid(S,d.wake.wake)}"></div>`;
  h += `<div class="blk sleepb" style="left:${pct(d.bed.bed)};width:${wid(d.bed.bed,E)}"></div>`;
  const FO = /deep ?work/i;
  for(const b of d.busy) h += `<div class="blk ${FO.test(b.t)?"focus":/lunch|mittag|dinner|abendessen/i.test(b.t)?"meal":"busy"}" style="left:${pct(b.s)};width:${wid(b.s,b.e)}" title="${esc(b.t)}">${esc(b.t)}</div>`;
  if(d.session) h += `<div class="blk train" style="left:${pct(d.session.start)};width:${wid(d.session.start,d.session.end)}">${esc(d.session.def.name)}</div>`;
  if(dateKey(d.date)===dateKey(new Date())){ const n=new Date(); h += `<i class="now" style="left:${pct(n.getHours()*60+n.getMinutes())}"></i>`; }
  const ax = withAxis ? `<div class="axis" aria-hidden="true">${[6,9,12,15,18,21,24].map(x=>`<span style="left:${pct(x*60)}">${pad(x%24)}</span>`).join("")}</div>` : "";
  return `<div class="strip" role="img" aria-label="Day timeline">${h}</div>${ax}`;
}
function agenda(d){
  const it = [{s:d.wake.wake, h:`<span class="t sl">${fmt(d.wake.wake)}</span><span class="sl">Wake${d.wake.early?` early for ${esc(d.wake.reason)}`:""}, daylight within 30 min</span>`}];
  for(const b of d.busy){ const c = /deep ?work/i.test(b.t)? "fo" : /lunch|mittag|dinner|abendessen/i.test(b.t)? "me" : ""; it.push({s:b.s, h:`<span class="t${c?" "+c:""}">${fmt(b.s)} to ${fmt(b.e)}</span><span class="${c}">${esc(b.t)}</span>`}); }
  if(d.session) it.push({s:d.session.start, h:`<span class="t tr">${fmt(d.session.start)} to ${fmt(d.session.end)}</span><span class="tr">${esc(d.session.def.name)}${d.session.moved?` (moved from ${d.session.fromDay})`:""}</span>`});
  const cc = toMin(profile.coffeeCutoff); it.push({s:cc, h:`<span class="t fd">${fmt(cc)}</span><span class="fd">Last coffee</span>`});
  const fast = isFast(d.date), preFast = isFast(addDays(d.date,1));
  if(fast){ it.push({s:d.wake.wake+1, h:`<span class="t fd">all day</span><span class="fd">Fast: water, tea, coffee only. Walk 30 to 45 min for your steps</span>`}); }
  if(!d.busy.some(b=>/dinner|abendessen/i.test(b.t)) || fast || preFast) it.push({s:lastMealFor(d), h:`<span class="t fd">${fmt(lastMealFor(d))}</span><span class="fd">${fast?"Break the fast: 40 g protein first, then a normal dinner":preFast?"Last meal before the fast: big, carbs + 50 g protein":"Last big meal"}</span>`});
  it.push({s:d.bed.bed-60, h:`<span class="t sl">${fmt(d.bed.bed-60)}</span><span class="sl">Wind down, screens away</span>`});
  it.push({s:d.bed.bed, h:`<span class="t sl">${fmt(d.bed.bed)}</span><span class="sl">Lights out · ${dur(d.bed.inBed)} until ${fmt(d.bed.nextWake)}</span>`});
  return `<div class="agenda">${it.sort((a,b)=>a.s-b.s).map(i=>`<div>${i.h}</div>`).join("")}</div>`;
}

/* ================= day calendar: blocks sized by time, rules as markers, everything opens a window ================= */
const CAL_ITEMS = {};
const RICON = {
  coffee:'<path d="M4 9h12v5a5 5 0 0 1 -5 5h-2a5 5 0 0 1 -5 -5z"/><path d="M16 11h2a2 2 0 0 1 0 4h-2"/><path d="M8 3v3M12 3v3"/>',
  meal:'<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10"/><path d="M17 3c-2 2-2 6 0 8v10"/>',
  wind:'<path d="M3 8h11a3 3 0 1 0 -3 -3"/><path d="M3 12h15a3 3 0 1 1 -3 3"/><path d="M3 16h7"/>',
  moon:'<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  fast:'<path d="M12 3v18M5 8h14M7 13h10"/>' };
const ricon = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${RICON[k]}</svg>`;
