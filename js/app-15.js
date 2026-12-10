/* ChurchTools duties -> tasks (10.12.2026, Oti). ChurchTools syncs "Meine Dienste" into a Google calendar subscription.
   When a sermon ("Predigt ...") or worship leading ("Lobpreisleitung ...") comes up within the lead time, the app adds
   ONE high priority task per kind and day (two Heiligabend services = one task). A key in tasksDoc.ctSeen remembers
   every task ever made, so a task Oti deletes or finishes is never created again. Read only on the calendar side.
   The ChurchTools calendar is NOT added to profile.calendars: it must not move training or count as a conflict. */
const CT_CAL = "c484j807tikjd1857t1v4jqpd0fpsfg3@import.calendar.google.com";
const CT_KINDS = [
  {k:"predigt", re:/^\s*predigt\b/i, title:"Predigt vorbereiten", tpl:"sermon", lead:7},
  {k:"lobpreis", re:/^\s*lobpreisleitung\b/i, title:"Lobpreisleitung vorbereiten", tpl:"worship", lead:7},
];
const CT_WORSHIP_TPL = {id:"worship", name:"Worship leading", stages:[["Pick songs and order",20],["Set list and keys in ChurchTools",15],["Send songs to band and tech",10],["Rehearse songs",45],["Transitions, prayer and Bible verse",20]]};
const CT_DOW = ["So","Mo","Di","Mi","Do","Fr","Sa"];
let ctState = {at:0, busy:false};

// pure part (tested in tools/ct-test.mjs): events + seen keys -> new tasks
function ctPlan(events, seen, today){
  const out = [], byKey = {};
  for(const ev of events||[]){
    if(ev.status==="cancelled") continue;
    const kind = CT_KINDS.find(x=>x.re.test(ev.summary||"")); if(!kind) continue;
    const startIso = ev.start?.dateTime || ev.start?.date; if(!startIso) continue;
    const start = ev.start.dateTime ? new Date(startIso) : fromKey(startIso), day = dateKey(start);
    if(day < today) continue;
    if(day > dateKey(addDays(fromKey(today), kind.lead))) continue;
    const key = `ct:${kind.k}:${day}`; if(seen.includes(key)) continue;
    const occ = ((ev.description||"").match(/\bbei\s+(.+?)\.?\s*$/i)||[])[1] || "Gottesdienst";
    const time = ev.start.dateTime ? `${pad(start.getHours())}:${pad(start.getMinutes())}` : "";
    if(byKey[key]){ if(time && !byKey[key].times.includes(time)) byKey[key].times.push(time); continue; }
    const youth = /jugend|ignite/i.test(occ);
    byKey[key] = {key, kind, day, occ, times: time ? [time] : [], youth};
    out.push(byKey[key]);
  }
  return out.map(x=>{
    const d = fromKey(x.day), label = `${CT_DOW[d.getDay()]} ${pad(d.getDate())}.${pad(d.getMonth()+1)}.`;
    const dueD = addDays(d, -1), due = dateKey(dueD) < today ? today : dateKey(dueD);
    return {src:x.key, kind:x.kind.k, tpl:x.kind.tpl, title:`${x.kind.title}: ${x.occ} ${label}`,
      area: x.youth ? "ignite" : "gegot", sub: x.youth ? null : "gegot-o", prio:"high", due,
      next:`Dienst laut ChurchTools: ${x.occ}, ${label}${x.times.length ? " "+x.times.join(" und ")+" Uhr" : ""}. Fertig sein bis ${CT_DOW[dueD.getDay()]} ${pad(dueD.getDate())}.${pad(dueD.getMonth()+1)}.`};
  });
}

async function ctSync(force){
  if(!mcp || !tasksDoc?.tasks || ctState.busy) return false;
  if(!force && Date.now()-ctState.at < 10*60000) return false;
  ctState.busy = true;
  try{
    const now = new Date(), lead = Math.max(...CT_KINDS.map(x=>x.lead));
    const r = await mcp.callTool(CAL_SERVER, "list_events", {calendarId:CT_CAL, startTime:addDays(now,-1).toISOString(), endTime:addDays(now, lead+2).toISOString(), orderBy:"startTime", pageSize:100, timeZone:"Europe/Berlin"});
    ctState.at = Date.now();
    const seen = tasksDoc.ctSeen = Array.isArray(tasksDoc.ctSeen) ? tasksDoc.ctSeen : [];
    // first live day (10.12.2026) wrote the key into src, which the app shows as "from ..."
    let fixed = false; for(const t of tasksDoc.tasks) if(/^ct:/.test(t.src||"")){ t.ctKey = t.src; t.src = "ChurchTools"; fixed = true; }
    const add = ctPlan(parsePayload(r.payload), seen, todayK());
    if(!add.length){ if(fixed) await saveTasks(); return fixed; }
    if(!tasksDoc.templates.some(t=>t.id==="worship")) tasksDoc.templates.push(structuredClone(CT_WORSHIP_TPL));
    for(const a of add){
      tasksDoc.tasks.push(newTask({title:a.title, area:a.area, sub:a.sub, prio:a.prio, due:a.due, next:a.next, tpl:a.tpl, src:"ChurchTools", ctKey:a.src, stages:stagesFromTpl(a.tpl)}));
      seen.push(a.src);
    }
    tasksDoc.ctSeen = seen.slice(-200);
    autoTop3(); renderTasksEverywhere(); await saveTasks();
    return true;
  }catch(e){ return false; }
  finally{ ctState.busy = false; }
}
document.addEventListener("visibilitychange", ()=>{ if(!document.hidden) setTimeout(()=>ctSync(false), 1500); });
