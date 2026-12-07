/* Raum Hub tasks in the Tasks tab (07.12.2026, Oti): read only. Comes from the coach push worker (/raum), which reads
   Raum Hub through a Cloudflare service binding. Ticking off happens only in Raum Hub; a tap opens the task there. */
const RAUM_URL = "https://otierdei.github.io/raum-worship-hub/";
let raumFeed = {data:null, at:0, busy:false, err:""};
try{ const c = JSON.parse(localStorage.getItem("ohc-raum")||"null"); if(c && c.tasks) raumFeed.data = c; }catch(e){}
function raumLoad(force){
  if(!window.API || !API.raum || !API.configured() || raumFeed.busy) return;
  if(!force && Date.now() - raumFeed.at < 5*60000) return;
  raumFeed.busy = true;
  API.raum(force).then(r=>{
    raumFeed.at = Date.now();
    if(r && r.ok){ raumFeed.data = r; raumFeed.err = r.stale ? L("Raum Hub not reachable, last copy shown.","Raum Hub nicht erreichbar, letzter Stand.") : ""; try{ localStorage.setItem("ohc-raum", JSON.stringify(r)); }catch(e){} }
    else raumFeed.err = L("Raum Hub tasks could not be loaded.","Raum Hub Aufgaben konnten nicht geladen werden.");
  }).catch(()=>{ raumFeed.err = L("Raum Hub tasks could not be loaded.","Raum Hub Aufgaben konnten nicht geladen werden."); })
  .finally(()=>{ raumFeed.busy = false; if(tab==="tasks") renderTasks(); });
}
function raumRow(x){
  const di = dueInfo({due:x.due}), meta = [x.link && x.link.name ? esc(x.link.name) : "", x.status==="prog" ? L("in progress","in Arbeit") : "", x.subs ? `${x.subsDone}/${x.subs} ${L("subtasks","Unteraufgaben")}` : ""].filter(Boolean).join(" · ");
  return `<div class="tk-row ro"><a class="tk-main" href="${RAUM_URL}#t=${encodeURIComponent(x.id)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center">
    <span style="display:grid;gap:2px;min-width:0"><span class="tk-t">${x.prio==="high"?`<span class="tk-hi" aria-label="${L("High priority","Hohe Priorität")}">!</span>`:""}${esc(x.title)}</span>${meta?`<span class="tk-m">${meta}</span>`:""}</span>
    ${di?`<span class="chip ${di.cls}" style="padding:2px 8px;font-size:11.5px">${esc(di.txt)}</span>`:""}</a></div>`;
}
function raumAgo(iso){ const m = Math.round((Date.now() - Date.parse(iso))/60000); return !isFinite(m) ? "" : m < 1 ? L("just now","gerade eben") : m < 60 ? L(`${m} min ago`,`vor ${m} min`) : L(`${Math.round(m/60)} h ago`,`vor ${Math.round(m/60)} h`); }
// inside the Raum Worship area
function raumRows(){
  raumLoad(false);
  const d = raumFeed.data, ts = d ? d.tasks : [];
  let h = `<div class="tk-sub"><div class="tk-subh">${L("From Raum Hub","Aus dem Raum Hub")} <span class="muted small">${d?ts.length:""}</span></div><p class="small muted" style="margin:0">${L("Read only. Tick off in Raum Hub, a tap opens the task there.","Nur Ansicht. Abhaken im Raum Hub, Antippen öffnet die Aufgabe dort.")}</p>`;
  if(raumFeed.err) h += `<p class="small" style="color:var(--y-ink)">${esc(raumFeed.err)}</p>`;
  if(!d) h += `<p class="small muted">${raumFeed.busy?L("Loading…","Lädt…"):L("Not loaded yet.","Noch nicht geladen.")}</p>`;
  else if(!ts.length) h += `<p class="small muted">${L("Nothing open for you in Raum Hub.","Im Raum Hub ist für dich nichts offen.")}</p>`;
  else h += `<div class="list">${ts.map(raumRow).join("")}</div>`;
  if(d && d.parts) h += `<p class="small muted">${L(`Plus ${d.parts} open parts in songs (see Raum Hub).`,`Dazu ${d.parts} offene Parts in Songs (im Raum Hub).`)}</p>`;
  h += `<div class="row" style="gap:6px;align-items:center"><button type="button" class="ghost" data-raum-open style="padding:6px 12px;min-height:34px">${L("Open Raum Hub","Raum Hub öffnen")} ›</button><button type="button" class="ghost" data-raum-reload style="padding:6px 12px;min-height:34px">${L("Refresh","Aktualisieren")}</button>${d?`<span class="small muted">${raumAgo(d.at)}</span>`:""}</div></div>`;
  return h;
}
// on Today: only what is overdue or due within 7 days
function raumTodayCard(){
  raumLoad(false);
  const d = raumFeed.data; if(!d) return "";
  const k = todayK(), lim = dateKey(addDays(new Date(),7));
  const ts = d.tasks.filter(x=>x.due && x.due<=lim); if(!ts.length) return "";
  const over = ts.filter(x=>x.due<k).length;
  return `<details class="card tk-area" ${over?"open":""}><summary><span${over?' style="color:var(--r-ink)"':""}>${L("Raum Hub","Raum Hub")}</span><span class="tk-cnt">${over?`${over} ${L("overdue","überfällig")} · `:""}${ts.length}</span></summary><div class="list">${ts.map(raumRow).join("")}</div></details>`;
}
document.addEventListener("click", e=>{
  if(e.target.closest?.("[data-raum-reload]")){ raumFeed.at = 0; raumFeed.err = ""; raumLoad(true); renderTasks(); }
  else if(e.target.closest?.("[data-raum-open]")) window.open(RAUM_URL + "#tasks", "_blank", "noopener");
});
