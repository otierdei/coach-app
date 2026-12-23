/* Coach push worker (Cloudflare Workers + D1, EU jurisdiction).
   Job in phase 1: keep the iPhone's push subscription and send pushes when the app backend
   (Apps Script) or the app asks for one. Apps Script stays the only scheduler.

   Auth: the same secret key the app already uses for Apps Script. The worker never stores the key,
   only its SHA-256. It is set once with POST /setup (first caller wins, later calls must match).

   POST bodies are JSON (sent as text/plain to avoid CORS preflight):
     /setup      {key}                                  -> {ok}
     /subscribe  {key, subscription, device}            -> {ok, subs}
     /push       {key, title, body, tag?, url?, by?}    -> {ok, sent, delivered, removed, results}
     /status     {key}                                  -> {ok, subs:[...], log:[...]}
     /unsubscribe {key, endpoint}                       -> {ok}
     /assistant  {key, text, now, events?}              -> {ok, action, event?, id?, reply}
                 (23.10.2026) turns one spoken sentence into a calendar change proposal with Claude.
                 Needs the secret ANTHROPIC_API_KEY on this worker. The app shows the proposal and only
                 writes to Google Calendar after Oti taps "Add"; the worker never touches the calendar.
     /data       {key, action, ...}                     -> coach docs in D1 (phase 2, 07.11.2026), see data.js.
                 Same request and answer shapes as the Apps Script doPost for readAll, read and write.
     /raum       {key, force?}                          -> {ok, member, tasks, parts, at, cached, stale?}
                 (07.12.2026) Oti's open Raum Hub tasks, read only, through the service binding RAUM (Raum Hub worker,
                 entrypoint RaumFeed). Kept 15 minutes in config "raum_cache"; when Raum Hub fails, the last copy comes
                 back with stale:true. Nothing is written to Raum Hub or to the coach docs.
     /fin        {key, action, ...}                     -> finance page behind Face ID (23.12.2026), see finance.js.
   GET /health -> {ok}   GET /vapid -> {publicKey} */
import { newVapidKeys, sendPush } from "./webpush.js";
import { readAll, readDoc, writeDoc, applyChange, importDocs, newNotices, briefingPushText, eveningCheck, berlinNow, isFootballDay, eveningSlotDue } from "./data.js";
import { finance, writeFinance } from "./finance.js";

const SUBJECT = "https://otierdei.github.io/coach-app/";
const ORIGINS = ["https://otierdei.github.io"];
const MAX_PUSHES_PER_DAY = 60;

const enc = new TextEncoder();
async function sha256hex(s) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(String(s))));
  return [...h].map(b => b.toString(16).padStart(2, "0")).join("");
}
function sameHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function cors(req) {
  const o = req.headers.get("Origin");
  return o && ORIGINS.includes(o) ? { "Access-Control-Allow-Origin": o, "Vary": "Origin" } : {};
}
function json(req, obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", ...cors(req) } });
}
async function cfgGet(env, k) {
  const r = await env.DB.prepare("SELECT v FROM config WHERE k = ?").bind(k).first();
  return r ? r.v : null;
}
async function cfgSet(env, k, v) {
  await env.DB.prepare("INSERT INTO config (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, v).run();
}
async function vapid(env) {
  const raw = await cfgGet(env, "vapid");
  if (raw) return JSON.parse(raw);
  const v = await newVapidKeys();
  // INSERT OR IGNORE: if two first calls race, both end up using the one that was stored
  await env.DB.prepare("INSERT OR IGNORE INTO config (k, v) VALUES ('vapid', ?)").bind(JSON.stringify(v)).run();
  return JSON.parse(await cfgGet(env, "vapid"));
}
async function authed(env, body) {
  const stored = await cfgGet(env, "key_hash");
  if (!stored || !body || !body.key) return false;
  return sameHex(stored, await sha256hex(body.key));
}
async function log(env, kind, title, sent, delivered, removed, detail) {
  await env.DB.prepare("INSERT INTO log (ts, kind, title, sent, delivered, removed, detail) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(new Date().toISOString(), kind, String(title || "").slice(0, 120), sent, delivered, removed, String(detail || "").slice(0, 500)).run();
}

/* ---------- assistant: sentence -> calendar proposal (Claude) ---------- */
const MAX_ASSIST_PER_DAY = 80;
const ASSIST_MODEL = "claude-haiku-5-5";
const ASSIST_TOOL = {
  name: "calendar_change",
  description: "The one calendar change Oti asked for, or action none if the sentence is not a calendar request or is unclear.",
  input_schema: { type: "object", properties: {
    action: { type: "string", enum: ["create", "update", "delete", "none"] },
    id: { type: "string", description: "id of the existing event for update or delete, taken from the event list" },
    title: { type: "string", description: "what the event is, short, in Oti's words, e.g. Zahnarzt, Bandprobe" }, start: { type: "string", description: "local time YYYY-MM-DDTHH:MM, or YYYY-MM-DD for all day" },
    end: { type: "string", description: "local time YYYY-MM-DDTHH:MM, or YYYY-MM-DD (exclusive) for all day" },
    allDay: { type: "boolean" }, location: { type: "string" },
    reply: { type: "string", description: "one short sentence in the language Oti used, saying what will happen or what is missing" }
  }, required: ["action", "reply"] }
};
const ASSIST_CF_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const ASSIST_SCHEMA = { type: "object", properties: {
  action: { type: "string", enum: ["create", "update", "delete", "none"] }, id: { type: "string" }, title: { type: "string", description: "what the event is, short, in Oti's words, e.g. Zahnarzt, Bandprobe" },
  start: { type: "string", description: "local time YYYY-MM-DDTHH:MM, or YYYY-MM-DD for all day" }, end: { type: "string" },
  allDay: { type: "boolean" }, location: { type: "string" }, reply: { type: "string", description: "one short German sentence for Oti" } },
  required: ["action", "title", "start", "reply"] };
// the next 15 days in Berlin time, so the model does not have to do date maths
function dayTable() {
  const f = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", weekday: "long", year: "numeric", month: "2-digit", day: "2-digit" });
  const out = [];
  for (let i = 0; i < 15; i++) { const d = new Date(Date.now() + i * 864e5); const p = Object.fromEntries(f.formatToParts(d).map(x => [x.type, x.value]));
    const tag = i === 0 ? "heute" : i === 1 ? "morgen" : i === 2 ? "übermorgen" : i < 8 ? `diesen und nächsten ${p.weekday}` : `${p.weekday} in einer Woche`;
    out.push(`${tag} (${p.weekday}) = ${p.year}-${p.month}-${p.day}`); }
  return out.join("\n");
}
// "nächsten Mittwoch", "am Freitag": the next such day after today (today itself only with "heute")
function weekdayHints(text) {
  const names = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" });
  const wd = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const p0 = Object.fromEntries(f.formatToParts(new Date()).map(x => [x.type, x.value])), today = wd[p0.weekday];
  const out = [], t = text.toLowerCase();
  names.forEach((n, i) => { const m = t.match(new RegExp("((?:über)?nächste[nm]?|kommende[nm]?|diese[nm]?|am)?\\s*" + n)); if (!m) return;
    let add = (i - today + 7) % 7 || 7; if (/über/.test(m[1] || "")) add += 7;
    const d = new Date(Date.now() + add * 864e5), p = Object.fromEntries(f.formatToParts(d).map(x => [x.type, x.value]));
    out.push(`"${m[0].trim()}" = ${p.year}-${p.month}-${p.day}`); });
  return out.length ? "\nIn this sentence: " + out.join("; ") + ". Use exactly these dates." : "";
}
async function doAssist(env, body) {
  if (!env.AI && !env.ANTHROPIC_API_KEY) return { ok: false, error: "assistant not set up", code: "no_api_key" };
  const text = String(body.text || "").trim().slice(0, 600);
  if (!text) return { ok: false, error: "empty" };
  const day = new Date().toISOString().slice(0, 10);
  const used = await env.DB.prepare("SELECT COUNT(*) AS n FROM log WHERE kind = 'assist' AND ts >= ?").bind(day).first();
  if (used && used.n >= MAX_ASSIST_PER_DAY) return { ok: false, error: "daily assistant limit reached" };
  const events = (Array.isArray(body.events) ? body.events : []).slice(0, 80).map(e => ({ id: String(e.id || "").slice(0, 200), title: String(e.title || "").slice(0, 120), start: String(e.start || "").slice(0, 25), end: String(e.end || "").slice(0, 25), recurring: !!e.recurring }));
  const sys = "You turn one sentence from Oti into exactly one change to his Google calendar. Time zone Europe/Berlin. " +
    "Now: " + String(body.now || new Date().toISOString()).slice(0, 40) + ".\nDates:\n" + dayTable() + "\nDefault length 60 minutes if no end is given. " +
    "Use the date table for relative dates (morgen, übermorgen, nächsten Freitag). For update or delete use only an id from the event list and never a recurring event. " +
    "title is the event name only (Zahnarzt, Bandprobe), never empty for create; location only if he names a place. start and end as local time YYYY-MM-DDTHH:MM without offset. " +
    "reply: one short German sentence. If something essential is missing or ambiguous, use action none and ask for it in reply. Never invent attendees. Answer only with JSON.";
  const user = "Events this and next week:\n" + JSON.stringify(events) + "\n\nSentence: " + text + weekdayHints(text);
  let out = null, err = null;
  if (env.AI) {
    try {
      const r = await env.AI.run(ASSIST_CF_MODEL, { messages: [{ role: "system", content: sys }, { role: "user", content: user }], max_tokens: 300, temperature: 0.1,
        response_format: { type: "json_schema", json_schema: ASSIST_SCHEMA } });
      const raw = r && r.response;
      out = typeof raw === "string" ? JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) : raw;
    } catch (e) { err = String(e && e.message || e).slice(0, 200); }
  }
  if (!out && env.ANTHROPIC_API_KEY) {
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST",
      headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: ASSIST_MODEL, max_tokens: 400, system: sys, tools: [ASSIST_TOOL], tool_choice: { type: "tool", name: "calendar_change" },
        messages: [{ role: "user", content: user }] }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) err = (j && j.error && j.error.message) || String(r.status);
    else { const use = (j.content || []).find(c => c.type === "tool_use"); if (use) out = use.input; }
  }
  if (!out) { await log(env, "assist", "error", 0, 0, 0, err || "no answer"); return { ok: false, error: "assistant error" }; }
  if (!["create", "update", "delete", "none"].includes(out.action)) out.action = "none";
  // only ids that were really in the list
  if ((out.action === "update" || out.action === "delete") && !events.some(e => e.id === out.id && !e.recurring)) {
    const rec = events.some(e => e.id === out.id && e.recurring);
    out.action = "none"; out.reply = rec ? "Das ist ein Serientermin. Den änderst du bitte direkt in Google Kalender." : "Welchen Termin meinst du genau?"; }
  if (/ganzt[äa]gig|den ganzen tag|all day/i.test(text)) out.allDay = true;
  if (out.action === "create" || out.action === "update") out.reply = "Bitte prüfen und dann speichern.";
  await log(env, "assist", out.action, 0, 0, 0, text.slice(0, 200));
  const clean = v => { const m = String(v || "").match(/^(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2})?/); return m ? m[1] + (m[2] || "") : ""; };
  const ev = out.action === "create" || out.action === "update" ? { title: String(out.title || ""), start: out.allDay ? clean(out.start).slice(0, 10) : clean(out.start), end: out.allDay ? (clean(out.end) || clean(out.start)).slice(0, 10) : clean(out.end), allDay: !!out.allDay, location: String(out.location || "") } : undefined;
  return { ok: true, action: out.action, id: out.id || null, event: ev, reply: String(out.reply || "").slice(0, 300) };
}

async function doPush(env, body) {
  const day = new Date().toISOString().slice(0, 10);
  const today = await env.DB.prepare("SELECT COUNT(*) AS n FROM log WHERE kind = 'push' AND ts >= ?").bind(day).first();
  if (today && today.n >= MAX_PUSHES_PER_DAY) return { ok: false, error: "daily push limit reached" };
  const title = String(body.title || "Coach").slice(0, 80);
  const text = String(body.body || "").slice(0, 600);
  const payload = { title, body: text, tag: body.tag ? String(body.tag).slice(0, 40) : undefined, url: body.url ? String(body.url).slice(0, 300) : undefined, ts: Date.now() };
  const v = await vapid(env);
  const { results: subs } = await env.DB.prepare("SELECT id, endpoint, p256dh, auth, device FROM subs").all();
  const results = [];
  let delivered = 0, removed = 0;
  for (const s of subs) {
    let r;
    try { r = await sendPush({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, v, SUBJECT); }
    catch (e) { r = { ok: false, status: 0, gone: false, text: String(e && e.message || e) }; }
    const now = new Date().toISOString();
    if (r.gone) {
      await env.DB.prepare("DELETE FROM subs WHERE id = ?").bind(s.id).run(); removed++;
    } else if (r.ok) {
      await env.DB.prepare("UPDATE subs SET last_ok = ?, last_status = ?, fails = 0 WHERE id = ?").bind(now, r.status, s.id).run(); delivered++;
    } else {
      await env.DB.prepare("UPDATE subs SET last_status = ?, fails = fails + 1 WHERE id = ?").bind(r.status, s.id).run();
    }
    results.push({ device: s.device, status: r.status, ok: r.ok, gone: r.gone, error: r.ok ? undefined : r.text });
  }
  const detail = results.map(x => `${x.device}:${x.status}`).join(" ") || "no subscriptions";
  await log(env, "push", title, subs.length, delivered, removed, (body.by ? body.by + " " : "") + detail);
  return { ok: delivered > 0, sent: subs.length, delivered, removed, results };
}

/* 21:00 Berlin (22:30 on football days, 14.12.2026): one push if protein or creatine is missing today. The crons
   fire at 19:00, 20:00, 20:30 and 21:30 UTC; only the run that lands on the slot of the day acts.
   force: true (from /data action eveningCheck) skips the hour test; dry: true only reports. */
async function runEveningCheck(env, { force = false, dry = false, now = new Date() } = {}) {
  const { day, hour, minute } = berlinNow(now);
  // cheap hour test first, so the runs outside 21:00 to 22:59 Berlin never read D1
  if (!force && hour !== 21 && hour !== 22) return { ok: true, skipped: "hour " + hour };
  // only when the app really keeps its data here, otherwise the D1 log is stale and the push would be wrong
  if ((await cfgGet(env, "data_live")) !== "1") return { ok: true, skipped: "data not live on cloudflare" };
  if (!dry && (await cfgGet(env, "evening_check")) === day) return { ok: true, skipped: "already checked " + day };
  const doc = await readDoc(env, "log");
  const [prof, sched] = await Promise.all([readDoc(env, "profile"), readDoc(env, "schedule")]);
  const football = isFootballDay(day, { profile: prof && prof.data, schedule: sched && sched.data, log: doc && doc.data });
  if (!force && !eveningSlotDue(hour, minute, football)) return { ok: true, skipped: `${hour}:${String(minute).padStart(2, "0")} not the slot (football ${football})` };
  const c = eveningCheck(doc && doc.data, day);
  if (dry) return { ok: true, day, dry: true, football, ...c };
  await cfgSet(env, "evening_check", day);
  if (!c.send) { await log(env, "evening", "all logged", 0, 0, 0, day + " protein " + c.protein); return { ok: true, day, ...c }; }
  const p = await doPush(env, { title: c.title, body: c.body, tag: "evening", url: "./", by: "evening " + day });
  return { ok: true, day, ...c, delivered: p.delivered || 0 };
}

async function doData(env, b) {
  switch (b.action) {
    case "ping": return { ok: true, app: "coach-data" };
    // the wish; the Apps Script minute trigger carries it out (import under lock, then setLive)
    case "setTarget": await cfgSet(env, "data_target", b.target === "cf" ? "cf" : "drive"); return { ok: true, dataTarget: b.target === "cf" ? "cf" : "drive" };
    case "setLive": await cfgSet(env, "data_live", b.live === true ? "1" : "0"); return { ok: true, dataLive: b.live === true };
    case "readAll": return { ok: true, docs: await readAll(env) };
    case "read": return { ok: true, doc: await readDoc(env, b.doc) };
    case "write": return await writeDoc(env, b.doc, b.data, b.baseVersion);
    case "import": return { ok: true, result: await importDocs(env, b.docs, b.force === true) };
    case "eveningCheck": return await runEveningCheck(env, { force: true, dry: b.dry !== false });
    case "noticeSeen": {
      const r = await applyChange(env, { doc: "notices", mode: "patch", by: "app", data: { items: [{ id: String(b.id), seenAt: new Date().toISOString() }] } });
      return { ok: true, version: r.version };
    }
    case "inbox": {
      if (b.doc === "finance") {
        const { ended, ...r } = await writeFinance(env, b);
        if (ended) await doPush(env, { title: "Finanzen", body: "Die Kurse sind aktualisiert.", tag: "finance", url: "./", by: "finance" }).catch(() => {});
        return { ...r, pushes: [] };
      }
      const r = await applyChange(env, { file: b.file, doc: b.doc, mode: b.mode, data: b.data, by: b.by });
      const pushes = [];
      if (!r.duplicate && r.doc === "notices") {
        for (const n of newNotices(r.before, r.after).slice(0, 3)) {
          const p = await doPush(env, { title: String(n.title || "Neues Ergebnis"), body: String(n.summary || ""), tag: "notice", url: "./?notice=" + encodeURIComponent(n.id), by: "notice " + n.id });
          pushes.push({ id: n.id, delivered: p.delivered || 0 });
        }
      }
      // one push per new briefing (date + time), like pushBriefing_ in Code.gs, once Apps Script forwards the inbox here
      if (!r.duplicate && r.doc === "briefing" && b.pushBriefing === true && r.after) {
        const tag = String(r.after.date || "") + " " + String(r.after.time || "");
        if ((await cfgGet(env, "last_brief_push")) !== tag) {
          await cfgSet(env, "last_brief_push", tag);
          const p = await doPush(env, { title: r.after.title || "Morning briefing", body: briefingPushText(r.after), tag: "briefing", url: "./", by: "briefing" });
          pushes.push({ id: "briefing", delivered: p.delivered || 0 });
        }
      }
      return { ok: true, doc: r.doc, version: r.version, duplicate: !!r.duplicate, pushes };
    }
    default: return { error: "unknown action" };
  }
}

/* ---------- Raum Hub tasks, read only (07.12.2026) ---------- */
export const RAUM_TTL_MS = 15 * 60 * 1000;
export async function raumTasks(env, { force = false, now = Date.now() } = {}) {
  const raw = await cfgGet(env, "raum_cache");
  let cache = null; try { cache = raw ? JSON.parse(raw) : null; } catch (e) { cache = null; }
  if (cache && !force && now - Date.parse(cache.at) < RAUM_TTL_MS) return { ...cache, cached: true };
  if (!env.RAUM || typeof env.RAUM.openTasks !== "function") return cache ? { ...cache, cached: true, stale: true, error: "no binding" } : { ok: false, error: "no binding" };
  try {
    const r = await env.RAUM.openTasks(String(env.RAUM_MEMBER || "oti"));
    if (!r || !r.ok) throw new Error((r && (r.message || r.error)) || "no answer");
    const rec = { ok: true, member: r.member, tasks: Array.isArray(r.tasks) ? r.tasks : [], parts: Number(r.parts) || 0, at: new Date(now).toISOString() };
    await cfgSet(env, "raum_cache", JSON.stringify(rec));
    return { ...rec, cached: false };
  } catch (e) {
    const msg = String(e && e.message || e).slice(0, 200);
    return cache ? { ...cache, cached: true, stale: true, error: msg } : { ok: false, error: msg };
  }
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runEveningCheck(env).catch(e => log(env, "evening", "error", 0, 0, 0, String(e && e.message || e))));
  },
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...cors(req), "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" } });
    }
    try {
      if (req.method === "GET" && url.pathname === "/health") {
        const set = !!(await cfgGet(env, "key_hash"));
        // dataLive: the one switch for all devices (07.11.2026). true = the app reads and writes its docs here.
        return json(req, { ok: true, app: "coach-push", keySet: set, dataLive: (await cfgGet(env, "data_live")) === "1", dataTarget: (await cfgGet(env, "data_target")) || "drive" });
      }
      if (req.method === "GET" && url.pathname === "/vapid") return json(req, { publicKey: (await vapid(env)).publicKey });
      if (req.method !== "POST") return json(req, { error: "not found" }, 404);

      let body;
      try { body = JSON.parse(await req.text()); } catch (e) { return json(req, { error: "bad json" }, 400); }

      if (url.pathname === "/setup") {
        if (!body.key || String(body.key).length < 24) return json(req, { error: "key too short" }, 400);
        const h = await sha256hex(body.key);
        const stored = await cfgGet(env, "key_hash");
        if (!stored) {
          await env.DB.prepare("INSERT OR IGNORE INTO config (k, v) VALUES ('key_hash', ?)").bind(h).run();
          const now = await cfgGet(env, "key_hash");
          if (!sameHex(now, h)) return json(req, { error: "already set with another key", code: "key_mismatch" }, 403);
          await log(env, "setup", "key set", 0, 0, 0, "");
          return json(req, { ok: true, first: true });
        }
        return sameHex(stored, h) ? json(req, { ok: true, first: false }) : json(req, { error: "already set with another key", code: "key_mismatch" }, 403);
      }

      if (!(await authed(env, body))) return json(req, { error: "bad key", code: "needs_reauth" }, 401);

      if (url.pathname === "/subscribe") {
        const s = body.subscription;
        if (!s || !s.endpoint || !s.keys || !s.keys.p256dh || !s.keys.auth) return json(req, { error: "bad subscription" }, 400);
        if (!/^https:\/\//.test(s.endpoint)) return json(req, { error: "bad endpoint" }, 400);
        const id = await sha256hex(s.endpoint);
        const now = new Date().toISOString();
        await env.DB.prepare(`INSERT INTO subs (id, endpoint, p256dh, auth, device, created, seen, fails) VALUES (?, ?, ?, ?, ?, ?, ?, 0)
          ON CONFLICT(id) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device, seen = excluded.seen`)
          .bind(id, s.endpoint, s.keys.p256dh, s.keys.auth, String(body.device || "device").slice(0, 60), now, now).run();
        if (body.replaces && body.replaces !== s.endpoint) {
          await env.DB.prepare("DELETE FROM subs WHERE id = ?").bind(await sha256hex(body.replaces)).run();
        }
        const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM subs").first();
        return json(req, { ok: true, subs: n.n });
      }
      if (url.pathname === "/unsubscribe") {
        await env.DB.prepare("DELETE FROM subs WHERE id = ?").bind(await sha256hex(body.endpoint || "")).run();
        return json(req, { ok: true });
      }
      if (url.pathname === "/push") return json(req, await doPush(env, body));
      if (url.pathname === "/data") return json(req, await doData(env, body));
      if (url.pathname === "/fin") {
        const r = await finance(env, body);
        // tells Oti at once if anyone else should ever set it up with his key
        if (r.registered) await doPush(env, { title: "Finanzen", body: "Face ID wurde gerade eingerichtet. Warst du das nicht, sag es HQ.", tag: "finance", url: "./", by: "finance" }).catch(() => {});
        return json(req, r);
      }
      if (url.pathname === "/assistant") return json(req, await doAssist(env, body));
      if (url.pathname === "/raum") return json(req, await raumTasks(env, { force: body.force === true }));
      if (url.pathname === "/status") {
        const { results: subs } = await env.DB.prepare("SELECT device, created, seen, last_ok, last_status, fails, substr(endpoint, 1, 40) AS host FROM subs").all();
        const { results: lg } = await env.DB.prepare("SELECT ts, kind, title, sent, delivered, removed, detail FROM log ORDER BY id DESC LIMIT 20").all();
        return json(req, { ok: true, subs, log: lg });
      }
      return json(req, { error: "not found" }, 404);
    } catch (e) {
      return json(req, { error: String(e && e.message || e) }, 500);
    }
  },
};
