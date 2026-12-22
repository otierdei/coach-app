/* Vital: a small health overview for one person (Cloudflare Worker, D1 in the EU). Own storage, nothing shared with the coach app.
   Keys: owner (full), reader (read only, exists only while the owner shares), ingest (upload only, part of the address).
   Owner and reader keys are stored as SHA-256. Raw uploads are never stored, only the day values made from them. */
import { newVapidKeys, sendPush } from "../../worker/src/webpush.js";
import { parseShortcut, parseMuse, isMuse, mergeDay, addDays } from "./health.js";
import { overview, pushText } from "./coach.js";

const enc = new TextEncoder(), MAX = 3e6, KEEP_DAYS = 400;
const hash = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(String(s))))].map(b => b.toString(16).padStart(2, "0")).join("");
const rnd = (n = 24) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => (b % 36).toString(36)).join("");
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const get = async (env, k) => { const r = await env.DB.prepare("SELECT v FROM config WHERE k = ?").bind(k).first(); return r ? JSON.parse(r.v) : null; };
const put = (env, k, v) => env.DB.prepare("INSERT INTO config (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, JSON.stringify(v)).run();
const del = (env, k) => env.DB.prepare("DELETE FROM config WHERE k = ?").bind(k).run();
export function berlin(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: +p.hour, sec: Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) / 1000 };
}
async function load(env, day) {
  const from = addDays(day, -60);
  const [d, s] = await Promise.all([env.DB.prepare("SELECT d, v FROM days WHERE d >= ?").bind(from).all(), env.DB.prepare("SELECT id, d, v FROM sessions WHERE d >= ?").bind(from).all()]);
  const app = s.results.map(r => ({ ...JSON.parse(r.v), id: r.id, d: r.d }));
  return { days: Object.fromEntries(d.results.map(r => [r.d, JSON.parse(r.v)])), sessions: app };
}
async function role(env, key) {
  if (!key) return null; const h = await hash(key);
  if (h === await get(env, "owner")) return "owner";
  if (h === await get(env, "reader")) return "reader";
  return null;
}
async function push(env, msg) {
  const v = await get(env, "vapid"); if (!v) return 0; let ok = 0;
  const { results } = await env.DB.prepare("SELECT id, v FROM subs").all();
  for (const r of results) {
    let a; try { a = await sendPush(JSON.parse(r.v), { ...msg, url: "./", ts: Date.now() }, v, "https://otierdei.github.io/coach-app/"); } catch (e) { a = {}; }
    if (a.ok) ok++; else if (a.gone) await env.DB.prepare("DELETE FROM subs WHERE id = ?").bind(r.id).run();
  }
  return ok;
}
const once = async (env, k, day) => { if ((await get(env, k)) === day) return false; await put(env, k, day); return true; };

async function ingest(env, req, token, now) {
  const want = await get(env, "ingest"); if (!want || token !== want) return json({ error: "Adresse ungültig" }, 401);
  if (+(req.headers.get("Content-Length") || 0) > MAX) return json({ error: "zu groß" }, 413);
  let p; const ct = req.headers.get("Content-Type") || "";
  try {
    if (/form/i.test(ct)) { p = {}; for (const [k, v] of await req.formData()) p[k] = typeof v === "string" ? v : await v.text(); }
    else { const t = await req.text(); if (t.length > MAX) return json({ error: "zu groß" }, 413); p = JSON.parse(t); }
  } catch (e) { return json({ error: "Daten nicht lesbar" }, 400); }
  const src = isMuse(p) ? "muse" : "shortcut", r = src === "muse" ? parseMuse(p) : parseShortcut(p, now), ds = Object.keys(r.days).sort();
  const old = ds.length ? Object.fromEntries((await env.DB.prepare(`SELECT d, v FROM days WHERE d IN (${ds.map(() => "?").join(",")})`).bind(...ds).all()).results.map(x => [x.d, JSON.parse(x.v)])) : {};
  const st = ds.map(d => env.DB.prepare("INSERT INTO days (d, v) VALUES (?, ?) ON CONFLICT(d) DO UPDATE SET v = excluded.v").bind(d, JSON.stringify(mergeDay(old[d], r.days[d], src))));
  for (const s of r.sessions) { const { id, d, ...v } = s; st.push(env.DB.prepare("INSERT INTO sessions (id, d, v) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET v = excluded.v").bind(id, d, JSON.stringify(v))); }
  st.push(env.DB.prepare("DELETE FROM days WHERE d < ?").bind(addDays(now.day, -KEEP_DAYS)));
  await env.DB.batch(st);
  await put(env, "last", { at: new Date().toISOString(), src, days: ds.length });
  // the morning message goes out as soon as last night is here, not at a fixed time
  let sent = 0; const night = r.days[now.day]?.sleep;
  if (night && now.hour >= 5 && now.hour < 12 && await once(env, "morning", now.day)) { const { days, sessions } = await load(env, now.day); sent = await push(env, { ...pushText(overview(days, sessions, now.day, await get(env, "profile") || {})), tag: "morning" }); }
  return json({ ok: true, text: night ? `Schlaf ${night.start} bis ${night.end} ist da` : "Gespeichert, aber noch ohne Schlaf von heute", days: ds.length, sessions: r.sessions.length, sent });
}

async function cron(env, now) {
  const p = await get(env, "profile"); if (!p) return;
  const { days, sessions } = await load(env, now.day);
  if (now.hour === 10) { // nothing for two mornings: one hint, then quiet for three days
    if (days[now.day]?.sleep || days[addDays(now.day, -1)]?.sleep) return;
    const last = await get(env, "nodata"); if (last && last > addDays(now.day, -3)) return;
    await put(env, "nodata", now.day); await push(env, { title: "Vital", body: "Seit zwei Tagen fehlen Daten. Öffne kurz Garmin Connect.", tag: "data" });
  }
  if (now.hour === 19) { const o = overview(days, sessions, now.day, p); if (o.plan.kind === "strength" && await once(env, "evening", now.day)) await push(env, { title: "Kraft zu Hause", body: "15 Minuten, dann ist es geschafft.", tag: "train" }); }
}

const KINDS = ["strength", "bike", "walk", "run", "other"], FEEL = ["easy", "ok", "hard"];
async function api(env, path, b, now, origin) {
  if (path === "setup") {
    if (await get(env, "owner")) return json({ error: "Die App ist schon eingerichtet. Nutze deinen Code." }, 409);
    if (b.consent !== true) return json({ error: "Ohne dein Ja werden keine Daten gespeichert." }, 400);
    const key = rnd(), r = await env.DB.prepare("INSERT OR IGNORE INTO config (k, v) VALUES ('owner', ?)").bind(JSON.stringify(await hash(key))).run();
    if (!r.meta.changes) return json({ error: "Die App ist schon eingerichtet." }, 409);
    await put(env, "ingest", rnd()); await put(env, "vapid", await newVapidKeys());
    await put(env, "profile", { name: String(b.name || "").slice(0, 40), answers: (Array.isArray(b.answers) ? b.answers : []).slice(0, 7).map(Boolean), doctor: false, consentAt: new Date().toISOString() });
    return json({ ok: true, key });
  }
  const who = await role(env, b.key); if (!who) return json({ error: "Code ungültig" }, 401);
  if (path === "state") {
    const { days, sessions } = await load(env, now.day), profile = await get(env, "profile") || {};
    const out = { ok: true, role: who, name: profile.name, last: await get(env, "last"), o: overview(days, sessions, now.day, profile) };
    if (who === "owner") Object.assign(out, { profile, sharing: !!(await get(env, "reader")), ingest: `${origin}/api/ingest/${await get(env, "ingest")}`, vapid: (await get(env, "vapid")).publicKey, subs: (await env.DB.prepare("SELECT COUNT(*) AS n FROM subs").first()).n });
    return json(out);
  }
  if (who !== "owner") return json({ error: "Nur lesen erlaubt" }, 403);
  switch (path) {
    case "log": {
      if (!KINDS.includes(b.kind)) return json({ error: "Art fehlt" }, 400);
      const min = Math.round(Math.max(1, Math.min(600, Number(b.min) || 0))), id = "a" + Date.now();
      await env.DB.prepare("INSERT INTO sessions (id, d, v) VALUES (?, ?, ?)").bind(id, now.day, JSON.stringify({ kind: b.kind, min, src: "app", ...(FEEL.includes(b.feel) ? { feel: b.feel } : {}) })).run(); return json({ ok: true, id });
    }
    case "unlog": await env.DB.prepare("DELETE FROM sessions WHERE id = ? AND id LIKE 'a%'").bind(String(b.id)).run(); return json({ ok: true });
    case "doctor": { const p = await get(env, "profile"); p.doctor = b.on === true; await put(env, "profile", p); return json({ ok: true }); }
    case "answers": { const p = await get(env, "profile"); p.answers = (Array.isArray(b.answers) ? b.answers : []).slice(0, 7).map(Boolean); p.doctor = false; await put(env, "profile", p); return json({ ok: true }); }
    case "share": { if (b.on !== true) { await del(env, "reader"); return json({ ok: true }); } const k = rnd(); await put(env, "reader", await hash(k)); return json({ ok: true, link: `${origin}/#lesen=${k}` }); }
    case "subscribe": { const s = b.subscription; if (!s || !/^https:\/\//.test(s.endpoint || "") || !s.keys) return json({ error: "Abo fehlt" }, 400);
      await env.DB.prepare("INSERT INTO subs (id, v) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET v = excluded.v").bind(await hash(s.endpoint), JSON.stringify({ endpoint: s.endpoint, keys: s.keys })).run();
      return json({ ok: true, sent: await push(env, { title: "Vital", body: "Mitteilungen sind an.", tag: "test" }) }); }
    case "erase": if (b.confirm !== "LÖSCHEN") return json({ error: "Bestätigung fehlt" }, 400);
      await env.DB.batch(["days", "sessions", "subs", "config"].map(t => env.DB.prepare(`DELETE FROM ${t}`))); return json({ ok: true });
  }
  return json({ error: "unbekannt" }, 404);
}
export default {
  async scheduled(ev, env, ctx) { ctx.waitUntil(cron(env, berlin(new Date(ev.scheduledTime)))); },
  async fetch(req, env) {
    const u = new URL(req.url), path = u.pathname.replace(/^\/api\//, "");
    if (!u.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    try {
      const now = env.NOW ? berlin(new Date(env.NOW)) : berlin();
      if (path === "health") return json({ ok: true, app: "vital", ready: !!(await get(env, "owner")) });
      if (req.method !== "POST") return json({ error: "nicht gefunden" }, 404);
      if (path.startsWith("ingest/")) return await ingest(env, req, path.slice(7), now);
      let b; try { b = JSON.parse(await req.text()); } catch (e) { return json({ error: "Anfrage nicht lesbar" }, 400); }
      return await api(env, path, b || {}, now, u.origin);
    } catch (e) { console.error(e && e.stack || e); return json({ error: "Serverfehler" }, 500); }
  }
};
