/* Coach App: small api layer that replaces the claude.ai artifact capabilities (db, mcp, sample).
   Backend: Google Apps Script web app (apps-script/Code.gs) in Oti's Google account.
   Every request is a POST with Content-Type text/plain (no CORS preflight), body {key, action, ...}.
   Nothing personal lives in this file: the endpoint URL and the secret key are stored only on the device. */
"use strict";
(function(){
  const LS = {
    get(k){ try{ return JSON.parse(localStorage.getItem("coach:"+k)); }catch(e){ return null; } },
    set(k,v){ try{ localStorage.setItem("coach:"+k, JSON.stringify(v)); }catch(e){} },
    del(k){ try{ localStorage.removeItem("coach:"+k); }catch(e){} }
  };
  const DOCS = ["profile","log","health","schedule","briefing","habits","tasks","monthly"];
  // docs that the scheduled tasks also write: on a version conflict we merge (server keys survive, our values win)
  const MERGE_DOCS = new Set(["health"]);
  // log (03.11.2026): merged three ways against the copy last read from the server, like tasks.
  // Before, "my values win" let a stale copy (Mac window open all day, or a cold start where the server read timed out)
  // overwrite newer protein totals from the iPhone. Simulated with the real log: 40 g and 50 g lost.
  const LOG3_DOCS = new Set(["log"]);
  const norms = {};              // name -> fn(data) that repairs derived fields after a merge (log: protein totals)
  const norm = (name, d, server) => { try{ if(norms[name] && d) norms[name](d, server); }catch(e){} return d; };
  const clone = x => x == null ? x : JSON.parse(JSON.stringify(x));
  // log: the server copy is normalized first, so a total HQ set through the inbox turns into an entry before the merge
  // (review 03.11.: otherwise "mine" won on protein and the HQ total was lost)
  const merge3n = (name, base, server, mine) => { const S = norm(name, clone(server) || {}); return norm(name, merge3(base, S, mine), S); };
  // docs that HQ (Claude) also changes through the inbox (mode patch): on a conflict, or when an unsaved local copy
  // meets a newer server copy, merge three ways by id against the copy last read from the server.
  // (28./29.10.2026: a stale unsaved copy of tasks was shown instead of the server copy and then saved over it,
  //  which deleted tasks HQ had just added.)
  const PATCH_DOCS = new Set(["tasks"]);

  // one tap setup: https://.../#connect=<base64url of {u,k}>
  (function readHash(){
    const m = location.hash.match(/connect=([A-Za-z0-9_\-]+)/);
    if(!m) return;
    try{
      const j = JSON.parse(atob(m[1].replace(/-/g,"+").replace(/_/g,"/")));
      if(j.u && j.k) LS.set("cfg", {url:j.u, key:j.k});
    }catch(e){}
    history.replaceState(null, "", location.pathname + location.search);
  })();

  // ask the browser to keep this app's storage (iOS may otherwise clear a Home Screen app that was not opened for a while)
  try{ if(navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(p=>{ if(!p) navigator.storage.persist().catch(()=>{}); }).catch(()=>{}); }catch(e){}
  let cfg = LS.get("cfg") || null;
  const versions = LS.get("versions") || {};
  const pending = LS.get("pending") || {};       // doc -> data that could not be saved yet
  let online = null, lastErr = "";

  const configured = () => !!(cfg && cfg.url && cfg.key);

  // phase 2 (07.11.2026): the docs can live in Cloudflare D1 (push worker /data). Calendar and Drive stay on Apps Script.
  // Switched per device in Setup; the worker carries over the Drive version numbers, so switching needs no reset.
  const DATA_ACTIONS = new Set(["readAll","read","write"]);
  const dataOnCf = () => LS.get("dataBackend") === "cf";
  // one switch for all devices: the worker says where the docs live (GET /health dataLive). Checked once per page
  // load before the first doc request; if the worker cannot be reached, the last known choice stays.
  let liveCheck = null;
  function checkLive(){
    if(!liveCheck) liveCheck = Promise.race([
      fetch(PUSH_URL + "/health", {cache: "no-store"}).then(r=>r.json()).then(j=>{ if(typeof j.dataLive === "boolean") LS.set("dataBackend", j.dataLive ? "cf" : "gas"); }),
      new Promise(r=>setTimeout(r, 3000))
    ]).catch(()=>{});
    return liveCheck;
  }
  async function call(action, params, {timeout=25000}={}){
    if(!configured()) throw Object.assign(new Error("not configured"), {code:"server_not_connected"});
    if(DATA_ACTIONS.has(action)) await checkLive();
    const ctl = new AbortController(); const t = setTimeout(()=>ctl.abort(), timeout);
    try{
      const r = await fetch(DATA_ACTIONS.has(action) && dataOnCf() ? PUSH_URL + "/data" : cfg.url, {method:"POST", headers:{"Content-Type":"text/plain;charset=utf-8"},
        body: JSON.stringify({key:cfg.key, action, ...(params||{})}), signal: ctl.signal, redirect:"follow"});
      const txt = await r.text();
      let j; try{ j = JSON.parse(txt); }catch(e){ throw Object.assign(new Error("Backend answered without JSON. Is the web app deployed for \"Anyone\"?"), {code:"server_unavailable"}); }
      if(j.error) throw Object.assign(new Error(j.error), {code: j.code || (j.error==="bad key" ? "needs_reauth" : "server_unavailable")});
      online = true; return j;
    }catch(e){
      if(e.name==="AbortError" || e instanceof TypeError){ online = false; e.code = e.code || "server_unavailable"; }
      lastErr = e.message || String(e); throw e;
    }finally{ clearTimeout(t); }
  }

  /* ---------- db shim: db.doc("app/<name>").get() / .set(obj) like the artifact runtime ---------- */
  const isObj = x => x && typeof x === "object" && !Array.isArray(x);
  function mergeDeep(server, mine){
    if(!isObj(server) || !isObj(mine)) return mine;
    const out = {...server};
    for(const [k,v] of Object.entries(mine)) out[k] = isObj(v) && isObj(server[k]) ? mergeDeep(server[k], v) : v;
    return out;
  }
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const idList = x => Array.isArray(x) && x.length > 0 && x.every(o => isObj(o) && o.id != null);
  // three way merge: what I changed against base wins, everything else comes from the server
  function merge3(base, server, mine){
    if(same(mine, base)) return server;
    if(same(server, base)) return mine;
    // both sides created the same object since the last read (18.11.2026: two devices add the first extra set of a day):
    // merge them against an empty base instead of letting one copy replace the other
    if(base == null && isObj(server) && isObj(mine)) base = {};
    if(isObj(base) && isObj(server) && isObj(mine)){
      const out = {};
      for(const k of new Set([...Object.keys(server), ...Object.keys(mine)])){
        const inS = k in server, inM = k in mine, inB = k in base;
        if(inS && inM) out[k] = merge3(base[k], server[k], mine[k]);
        else if(inS){ if(!inB || !same(server[k], base[k])) out[k] = server[k]; }      // I deleted it: keep only if the server changed it
        else if(!inB || !same(mine[k], base[k])) out[k] = mine[k];                         // server deleted it: keep only if I changed it
      }
      return out;
    }
    if((idList(base) || idList(server) || idList(mine)) && [base, server, mine].every(x => x == null || Array.isArray(x))){
      const B = new Map((base||[]).map(o=>[String(o.id), o])), S = new Map((server||[]).map(o=>[String(o.id), o])), M = new Map((mine||[]).map(o=>[String(o.id), o]));
      const out = [];
      for(const [id, s] of S){
        if(M.has(id)) out.push(B.has(id) ? merge3(B.get(id), s, M.get(id)) : M.get(id));
        else if(!B.has(id) || !same(s, B.get(id))) out.push(s);                            // new on the server, or changed there after I deleted it
      }
      for(const [id, m] of M){ if(!S.has(id) && (!B.has(id) || !same(m, B.get(id)))) out.push(m); }   // new here, or changed here after the server deleted it
      return out;
    }
    return mine;
  }
  let prefetch = null;           // one readAll shared by all get() calls of one load
  function readAllOnce(){
    if(!prefetch) prefetch = call("readAll").then(r=>r.docs||{}).catch(e=>{ prefetch = null; throw e; });
    return prefetch;
  }
  const chains = {};             // serialize writes per doc
  // docs read from the server in this page session. A doc that was not read from the server is never written
  // as a whole: the write goes with an impossible base version, so the server answers with its current copy first.
  // (20.10.2026: a phone that had been offline kept a small local copy and overwrote the full log on the server.)
  const loaded = new Set(), mergeEpoch = {}, preMerge = {};
  // newest version this device has seen per doc (own writes and server answers). A read that answers with an
  // older version started before our last write: showing it would undo the change on screen (04.11.2026:
  // protein back to the old total, task ticks jumping back until the next reload).
  // kept in memory only: a new backend with fresh version numbers (planned move to Cloudflare) must never be ignored
  const seen = {};
  const see = (name, v) => { if(v != null && !(seen[name] >= v)) seen[name] = v; };
  async function writeDoc(name, data){
    let attempt = 0, merged = false; const original = data;
    while(true){
      const base = loaded.has(name) ? (versions[name] ?? 0) : -1;
      const r = await call("write", {doc:name, data, baseVersion: base});
      // only clear the queue if nothing newer was queued meanwhile (04.11.2026: two quick taps, e.g. +20 g then +30 g,
      // lost the second one because the first write cleared it from the queue when it finished)
      if(r.ok){ versions[name] = r.version; LS.set("versions", versions); see(name, r.version); if(pending[name] === original){ delete pending[name]; LS.set("pending", pending); } loaded.add(name); LS.set("base:"+name, data);
        // the app must continue with what is now on the server, not with its older copy
        if(merged){ preMerge[name] = JSON.parse(JSON.stringify(original)); mergeEpoch[name] = (mergeEpoch[name]||0) + 1; LS.set("cache:"+name, data); try{ window.dispatchEvent(new CustomEvent("coach:merged", {detail:{name, data: JSON.parse(JSON.stringify(data))}})); }catch(e){} }
        return r; }
      if(r.conflict && attempt < 2){
        attempt++;
        versions[name] = r.current?.version ?? 0; see(name, r.current?.version);
        if(MERGE_DOCS.has(name) && r.current){ data = mergeDeep(r.current.data || {}, data); merged = true; loaded.add(name); continue; }
        if(PATCH_DOCS.has(name) && r.current){
          const base = LS.get("base:"+name);
          // without a base we cannot tell my changes from old data: keep the server copy, never overwrite it
          data = base ? merge3(base, r.current.data || {}, data) : (r.current.data || {});
          LS.set("base:"+name, r.current.data || {}); merged = true; loaded.add(name); continue;
        }
        if(LOG3_DOCS.has(name) && r.current){
          const base = LS.get("base:"+name);
          // without a base (first run on a device) fall back to the old deep merge so a fresh tap is not lost
          data = base ? merge3n(name, base, r.current.data || {}, data) : norm(name, mergeDeep(norm(name, clone(r.current.data) || {}), data));
          LS.set("base:"+name, r.current.data || {}); merged = true; loaded.add(name); continue;
        }
        throw Object.assign(new Error("Version conflict on "+name+": reload to see the newest data"), {code:"conflict"});
      }
      throw Object.assign(new Error("Version conflict on "+name), {code:"conflict"});
    }
  }
  function queueWrite(name, data){
    let snapshot = JSON.parse(JSON.stringify(data)); const epoch = mergeEpoch[name]||0;
    pending[name] = snapshot; LS.set("pending", pending);
    const prev = chains[name] || Promise.resolve();
    const p = prev.catch(()=>{}).then(async ()=>{
      if(pending[name] !== snapshot) return;        // a newer write superseded this one
      // taken from the old copy before a merge with the server: lay it over the merged copy instead of replacing it
      if(MERGE_DOCS.has(name) && (mergeEpoch[name]||0) > epoch){ snapshot = mergeDeep(LS.get("cache:"+name) || {}, snapshot); pending[name] = snapshot; LS.set("pending", pending); }
      if((PATCH_DOCS.has(name) || LOG3_DOCS.has(name)) && (mergeEpoch[name]||0) > epoch && preMerge[name]){ snapshot = LOG3_DOCS.has(name) ? merge3n(name, preMerge[name], LS.get("cache:"+name) || {}, snapshot) : merge3(preMerge[name], LS.get("cache:"+name) || {}, snapshot); pending[name] = snapshot; LS.set("pending", pending); }
      return writeDoc(name, snapshot);
    });
    chains[name] = p;
    return p.catch(e=>{ if(e.code==="server_unavailable"){ return; } throw e; });   // offline: stays in pending, flushed later
  }
  async function flushPending(){
    for(const name of Object.keys(pending)){ try{ await writeDoc(name, pending[name]); }catch(e){ if(e.code==="server_unavailable") return; } }
  }
  window.addEventListener("online", ()=>flushPending());

  const db = {
    doc(path){
      const name = String(path).replace(/^app\//,"");
      return {
        async get(){
          let rec = null;
          try{ const all = await readAllOnce(); rec = all[name] || null; }
          catch(e){ const c = pending[name] || LS.get("cache:"+name); return {exists: !!c, data: ()=>c}; }
          loaded.add(name);
          // stale answer: a write of ours landed after this read started; keep our newer copy
          if(rec && seen[name] > rec.version){ const c = pending[name] || LS.get("cache:"+name); if(c) return {exists:true, data:()=>c}; }
          const base = LS.get("base:"+name);
          if(rec){ versions[name] = rec.version; LS.set("versions", versions); see(name, rec.version); LS.set("cache:"+name, rec.data); LS.set("base:"+name, rec.data); }
          // an unsaved local change is shown on top of the server copy, never instead of it
          if(pending[name]){
            let p = pending[name];
            if(rec && MERGE_DOCS.has(name)) p = mergeDeep(rec.data || {}, pending[name]);
            else if(rec && PATCH_DOCS.has(name)){ p = base ? merge3(base, rec.data || {}, pending[name]) : rec.data; pending[name] = p; LS.set("pending", pending); }
            else if(rec && LOG3_DOCS.has(name)){ p = base ? merge3n(name, base, rec.data || {}, pending[name]) : norm(name, mergeDeep(norm(name, clone(rec.data) || {}), pending[name])); pending[name] = p; LS.set("pending", pending); }
            return {exists:true, data:()=>p};
          }
          return {exists: !!rec, data: ()=>rec ? rec.data : undefined};
        },
        async set(obj){ LS.set("cache:"+name, obj); return queueWrite(name, obj); }
      };
    },
    refresh(){ prefetch = null; },
    // last known copy on this device, without waiting for the server (04.11.2026: show data instantly on open)
    peek(name){ const c = pending[name] || LS.get("cache:"+name); return c ? JSON.parse(JSON.stringify(c)) : null; },
    setNormalizer(name, fn){ norms[name] = fn; }
  };
  // coming back to the app: the next load reads fresh data
  document.addEventListener("visibilitychange", ()=>{ if(!document.hidden){ db.refresh(); flushPending(); } });

  /* ---------- mcp shim: same call shapes the v67 code used for Google Calendar and Google Drive ---------- */
  const mcp = {
    async callTool(server, tool, input){
      if(/calendar/i.test(server)){
        if(tool==="list_calendars"){ const r = await call("calendars"); return {payload:{calendars:r.calendars}}; }
        if(tool==="list_events"){ const r = await call("events", {calendarId: input.calendarId || "primary", startTime: input.startTime, endTime: input.endTime}); return {payload:{events:r.events}}; }
      }
      if(/drive/i.test(server)){
        if(tool==="search_files"){ const r = await call("driveSearch", {query: input.query, pageSize: input.pageSize||25}); return {payload:{files:r.files}}; }
        if(tool==="download_file_content"){ const r = await call("driveDownload", {fileId: input.fileId}, {timeout:40000}); return {payload:{content:r.content}}; }
      }
      throw Object.assign(new Error("unsupported "+server+"/"+tool), {code:"not_in_manifest"});
    },
    watchTool(server, tool, input, cb, {refetchInterval}={}){
      let stop = false;
      const run = async ()=>{
        try{ const r = await mcp.callTool(server, tool, input); if(!stop) cb({type:"data", result:{payload:r.payload, cache:{storedAt:Date.now()}}}); }
        catch(e){ if(!stop) cb({type:"error", error:{code:e.code||"server_unavailable", message:e.message}}); }
      };
      run(); const id = refetchInterval ? setInterval(run, refetchInterval) : null;
      return ()=>{ stop = true; if(id) clearInterval(id); };
    }
  };

  /* ---------- Coach button: open claude.ai with the prompt prefilled (stays inside Oti's subscription) ---------- */
  async function copy(text){
    try{ await navigator.clipboard.writeText(text); return true; }
    catch(e){ try{ const ta = document.createElement("textarea"); ta.value = text; ta.style.position="fixed"; ta.style.opacity="0"; document.body.appendChild(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); return ok; }catch(e2){ return false; } }
  }
  const MAX_URL = 12000;   // [Guessing] safe length for a claude.ai link; longer prompts go via clipboard
  function coachUrl(prompt){
    const enc = encodeURIComponent(prompt);
    return enc.length <= MAX_URL ? "https://claude.ai/new?q="+enc : "https://claude.ai/new";
  }
  async function openCoach(prompt){
    const copied = await copy(prompt);
    const url = coachUrl(prompt);
    window.__lastCoachUrl = url;
    const w = window.open(url, "_blank", "noopener");
    if(!w) location.href = url;
    return {url, copied, prefilled: url.includes("?q=")};
  }
  // sample() kept so the v67 code path stays valid: it opens Claude instead of streaming an answer here
  async function sample(prompt){
    const r = await openCoach(prompt);
    return {text: r.prefilled
      ? "Opened Claude with your data in a new tab. The prompt is also on your clipboard."
      : "Opened Claude in a new tab. The prompt was too long for the link, so it is on your clipboard: paste it there."};
  }

  /* ---------- Push: coach push worker on Cloudflare (worker/ in this repo) ----------
     Uses the same secret key as the Apps Script backend; the worker only keeps its hash.
     iPhone: works only when the app is opened from the Home Screen (iOS 16.4+). */
  const PUSH_URL = "https://coach-push.othniel-erdei.workers.dev";
  const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const standalone = () => (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  const deviceName = () => /iPhone/.test(navigator.userAgent) ? "iPhone" : /iPad/.test(navigator.userAgent) ? "iPad" : /Mac/.test(navigator.userAgent) ? "Mac" : "Browser";
  async function pushCall(path, body){
    const r = await fetch(PUSH_URL + path, {method: body ? "POST" : "GET", headers: body ? {"Content-Type":"text/plain;charset=utf-8"} : undefined, body: body ? JSON.stringify(body) : undefined});
    const j = await r.json().catch(()=>({error:"bad answer"}));
    if(!r.ok || j.error) throw Object.assign(new Error(j.error || ("HTTP "+r.status)), {code: j.code || r.status});
    return j;
  }
  function keyToBytes(b64){ const s = b64.replace(/-/g,"+").replace(/_/g,"/"); const bin = atob(s + "===".slice((s.length+3)%4)); return Uint8Array.from(bin, c=>c.charCodeAt(0)); }
  async function pushSubscribe({ask}={}){
    if(!configured()) throw new Error("Connect the backend first.");
    if(!pushSupported()) throw new Error(standalone() ? "This browser has no push support." : "Open the app from the Home Screen icon, then try again.");
    if(Notification.permission !== "granted"){
      if(!ask) return null;
      const p = await Notification.requestPermission();
      if(p !== "granted") throw new Error("Notifications are not allowed. iPhone: Settings > Notifications > Coach.");
    }
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    const last = LS.get("pushEndpoint");
    if(!sub){
      const {publicKey} = await pushCall("/vapid");
      sub = await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey)});
    }
    await pushCall("/setup", {key: cfg.key});
    const j = sub.toJSON();
    await pushCall("/subscribe", {key: cfg.key, device: deviceName(), subscription: {endpoint: j.endpoint, keys: j.keys}, replaces: last && last !== j.endpoint ? last : undefined});
    LS.set("pushEndpoint", j.endpoint); LS.set("pushChecked", Date.now());
    return j.endpoint;
  }
  // each time the app comes to the front: re-send the subscription (iOS can drop or rotate it without notice)
  async function pushRefresh(){
    try{
      if(!configured() || !pushSupported() || Notification.permission !== "granted") return;
      if(Date.now() - (LS.get("pushChecked")||0) < 6*3600*1000) return;
      await pushSubscribe({ask:false});
    }catch(e){ LS.set("pushError", String(e.message||e)); }
  }
  document.addEventListener("visibilitychange", ()=>{ if(!document.hidden) pushRefresh(); });
  setTimeout(pushRefresh, 4000);
  const pushTest = () => pushCall("/push", {key: cfg.key, title: "Coach test", body: "Push from your Coach app works. " + new Date().toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"}), tag: "test", by: "app test"});
  const pushStatus = () => pushCall("/status", {key: cfg.key});

  function pushHtml(e){
    const perm = pushSupported() ? Notification.permission : "unsupported";
    const on = perm === "granted" && LS.get("pushEndpoint");
    const hint = !standalone() && /iPhone|iPad/.test(navigator.userAgent) ? "Open the app from the Home Screen icon to turn on push." :
      perm === "denied" ? "Blocked. iPhone: Settings > Notifications > Coach > Allow." : "";
    return `<div class="card" id="pushCard"><div class="spread"><h3>Push notifications</h3><span class="chip ${on?"g":"y"}"><span class="dot"></span>${on?"On":"Off"}</span></div>
      <p class="small muted">Briefings and reminders come straight from your app. Claude's own pushes stay on until this has worked 3 times.</p>
      <div class="row"><button class="primary" id="pushOn">${on?"Renew push":"Turn on push"}</button><button class="ghost" id="pushTest" ${on?"":"disabled"}>Send test push</button><button class="ghost" id="pushStat" ${configured()?"":"disabled"}>Status</button></div>
      <p id="pushMsg" class="small muted">${e(hint || LS.get("pushError") || "")}</p></div>`;
  }
  function bindPush(){
    const m = t => { const x = document.getElementById("pushMsg"); if(x) x.textContent = t; };
    const on = document.getElementById("pushOn"); if(!on) return;
    on.onclick = async ()=>{ m("Turning on…"); try{ await pushSubscribe({ask:true}); LS.del("pushError"); m("Push is on. Tap \"Send test push\"."); const t = document.getElementById("pushTest"); if(t) t.disabled = false; }catch(err){ m("Not on: " + (err.message||err)); } };
    const t = document.getElementById("pushTest");
    if(t) t.onclick = async ()=>{ m("Sending…"); try{ const r = await pushTest(); m(r.delivered ? `Sent to ${r.delivered} device(s). It should arrive in a few seconds.` : `Not delivered: ${JSON.stringify(r.results||r)}`); }catch(err){ m("Error: " + (err.message||err)); } };
    const s = document.getElementById("pushStat");
    if(s) s.onclick = async ()=>{ m("Checking…"); try{ const r = await pushStatus(); m(`${r.subs.length} device(s). Last: ` + (r.log.slice(0,3).map(x=>`${x.ts.slice(5,16).replace("T"," ")} ${x.kind} ${x.delivered??""}/${x.sent??""}`).join(" · ") || "nothing yet")); }catch(err){ m("Error: " + (err.message||err)); } };
  }

  /* ---------- Setup card ---------- */
  function connectLink(){
    if(!configured()) return "";
    const b = btoa(JSON.stringify({u:cfg.url, k:cfg.key})).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
    return location.origin + location.pathname + "#connect=" + b;
  }
  function setupCard(){
    const e = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
    const st = !configured() ? ["y","Not connected"] : online===false ? ["y","Offline"] : online ? ["g","Connected"] : ["","Not checked"];
    const p = Object.keys(pending).length;
    return `<div class="card" id="apiCard"><div class="spread"><h3>Backend</h3><span class="chip ${st[0]}"><span class="dot"></span>${e(st[1])}</span></div>
      <p class="small muted">Your data lives in the Google Drive folder "Coach Data", read and written by your own Apps Script web app. URL and key are stored only on this device.</p>
      <label class="f" for="apiUrl">Web app URL or connect link<input id="apiUrl" placeholder="Paste the connect link or the /exec URL" value="${e(cfg?.url||"")}"></label>
      <label class="f" for="apiKey">Secret key<input id="apiKey" type="password" autocomplete="off" value="${e(cfg?.key||"")}"></label>
      <div class="row"><button class="primary" id="apiSave">Connect</button><button class="ghost" id="apiLink" ${configured()?"":"disabled"}>Copy link for iPhone</button><span id="apiMsg" class="small muted">${p?`${p} change(s) waiting to sync. `:""}${e(lastErr && online===false ? lastErr : "")}</span></div></div>` + pushHtml(e);
  }
  function bindSetup(){
    bindPush();
    const s = document.getElementById("apiSave"); if(!s) return;
    s.onclick = async ()=>{
      let url = document.getElementById("apiUrl").value.trim(), key = document.getElementById("apiKey").value.trim();
      // the whole "Copy link for iPhone" link can be pasted into the URL field (Home Screen apps have their own storage, so opening the link in Safari does not reach them)
      const cm = url.match(/connect=([A-Za-z0-9_\-]+)/);
      if(cm){ try{ const j = JSON.parse(atob(cm[1].replace(/-/g,"+").replace(/_/g,"/"))); if(j.u && j.k){ url = j.u; key = j.k; } }catch(err){} }
      const msg = document.getElementById("apiMsg");
      cfg = {url, key}; LS.set("cfg", cfg); msg.textContent = "Checking…";
      try{ const r = await call("ping"); msg.textContent = `Connected as ${r.user||"you"}. ${r.docs?.length||0} docs found. Reloading…`; setTimeout(()=>location.reload(), 900); }
      catch(e){ msg.textContent = "Not connected: " + (e.message||e); }
    };
    const l = document.getElementById("apiLink");
    if(l) l.onclick = async ()=>{ const ok = await copy(connectLink()); document.getElementById("apiMsg").textContent = ok ? "Link copied. Send it to your iPhone (AirDrop or Notes) and open it in Safari once." : connectLink(); };
  }

  /* ---------- calendar writing (23.10.2026, Week tab): main Google calendar, single events only ---------- */
  const cal = {
    create: ev => call("createEvent", {event: ev}).then(r=>r.event),
    update: (id, at, ev) => call("updateEvent", {id, at, event: ev}).then(r=>r.event),
    remove: (id, at) => call("deleteEvent", {id, at}).then(r=>r.deleted)
  };
  // assistant: one sentence -> calendar proposal; Claude runs on the push worker, the API key never reaches the app
  const assist = (text, events) => pushCall("/assistant", {key: cfg.key, text, now: new Date().toString(), events});
  // Raum Hub tasks (07.12.2026): read only, the worker keeps a 15 minute copy
  const raum = force => pushCall("/raum", {key: cfg.key, force: !!force});

  // finance page (23.12.2026): amounts only after Face ID, see worker/src/finance.js
  const fin = body => pushCall("/fin", {key: cfg.key, ...body});
  window.API = {db, mcp, sample, openCoach, coachUrl, configured, setupCard, bindSetup, call, flushPending, cal, assist, raum, fin,
    push: {subscribe: pushSubscribe, test: ()=>pushTest(), status: ()=>pushStatus(), url: PUSH_URL},
    // results of the agents (trainer review, property scan, weekly report). Always in the worker, whatever the docs backend.
    notices: {list: ()=>pushCall("/data", {key: cfg.key, action: "read", doc: "notices"}).then(r=>(r.doc && r.doc.data && r.doc.data.items) || []),
              seen: id=>pushCall("/data", {key: cfg.key, action: "noticeSeen", id})},
    backend: {get: ()=>dataOnCf() ? "cf" : "gas", set: v=>{ LS.set("dataBackend", v === "cf" ? "cf" : "gas"); }},
    status: ()=>({configured: configured(), online, pending: Object.keys(pending).length, lastErr}), DOCS};
})();
