/* Finance page behind Face ID (Oti, 23.12.2026). The app key alone never returns an amount.
     status   -> {enrolled, hasData}
     options  -> a single use challenge: kind "reg" as long as no passkey exists, otherwise "get"
     register -> stores the public key of the first passkey (first one wins; reset only by the GitHub workflow
                 "Reset finance Face ID", which also deletes the amounts)
     open     -> checks the signed Face ID answer (user verification required) and returns the amounts once, no session
     refresh  -> starts the price run of Claude (a scheduled task), at most once an hour and 4 times a day; no amounts
   HQ writes through the normal inbox (doc "finance"); that way answers with a version number, never with data. */
export const FIN_ORIGIN = "https://otierdei.github.io";
export const FIN_RP = "otierdei.github.io";
const CHAL_MS = 5 * 60 * 1000;
const enc = new TextEncoder();
const isObj = x => x && typeof x === "object" && !Array.isArray(x);
export const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export function unb64u(s) {
  if (typeof s !== "string" || s.length > 8000 || !/^[A-Za-z0-9_-]+$/.test(s)) throw new Error("bad encoding");
  return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
}
const sha = async b => new Uint8Array(await crypto.subtle.digest("SHA-256", b));
const eq = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };
const no = (error, code) => ({ ok: false, error, code });

const cred = env => env.DB.prepare("SELECT id, spki, counter FROM fin_cred WHERE slot = 1").first();
const row = env => env.DB.prepare("SELECT version, updated_at, data FROM fin_data WHERE id = 1").first();

async function newChallenge(env, kind, now) {
  const c = b64u(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare("DELETE FROM fin_chal WHERE exp < ?").bind(now).run();
  await env.DB.prepare("INSERT INTO fin_chal (c, kind, exp) VALUES (?, ?, ?)").bind(c, kind, now + CHAL_MS).run();
  return c;
}
// type, origin and challenge of the browser's answer; the challenge is used up here, also when a later check fails
async function checkClient(env, raw, kind, now) {
  const j = JSON.parse(new TextDecoder().decode(raw));
  if (j.type !== (kind === "reg" ? "webauthn.create" : "webauthn.get")) return false;
  if (j.origin !== FIN_ORIGIN || j.crossOrigin === true) return false;
  return !!(await env.DB.prepare("DELETE FROM fin_chal WHERE c = ? AND kind = ? AND exp >= ? RETURNING c").bind(String(j.challenge), kind, now).first());
}
// right site, person present (bit 0) and verified by Face ID or device code (bit 2)
async function checkAuth(a) {
  return a.length >= 37 && eq(a.slice(0, 32), await sha(enc.encode(FIN_RP))) && (a[32] & 5) === 5;
}
const counterOf = a => new DataView(a.buffer, a.byteOffset).getUint32(33);
const importKey = spki => crypto.subtle.importKey("spki", spki, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
// WebAuthn signs with ASN.1 (SEQUENCE of two INTEGER), WebCrypto wants r and s with 32 bytes each
export function derToRaw(d) {
  const out = new Uint8Array(64); let p = 2;
  if (d[0] !== 0x30 || d[1] !== d.length - 2) throw new Error("bad signature");
  for (let k = 0; k < 2; k++) {
    if (d[p] !== 2) throw new Error("bad signature");
    let v = d.slice(p + 2, p + 2 + d[p + 1]); p += 2 + d[p + 1];
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    if (!v.length || v.length > 32) throw new Error("bad signature");
    out.set(v, 32 * (k + 1) - v.length);
  }
  if (p !== d.length) throw new Error("bad signature");
  return out;
}

/* Price run on demand. The token can only start this one task, it lives only as a worker secret (FIN_ROUTINE_TOKEN).
   Starting has no idempotency key, so the row is written first, in one statement: a double tap finds it and stops. */
const FIRE = "https://api.anthropic.com/v1/claude_code/routines/trig_01PAhQ9Fe38gFTUNpFhKNgUu/fire";
const HOUR = 3600 * 1000, PER_DAY = 4;
async function runState(env, now) {
  const last = await env.DB.prepare("SELECT at, done FROM fin_run ORDER BY at DESC LIMIT 1").first();
  const day = (await env.DB.prepare("SELECT COUNT(*) AS n FROM fin_run WHERE at > ?").bind(now - 24 * HOUR).first()).n;
  const fresh = !!last && last.at > now - HOUR;
  return { on: !!env.FIN_ROUTINE_TOKEN, running: fresh && !last.done, failed: !!last && !last.done && !fresh && last.at > now - 24 * HOUR,
    doneAt: last && last.done ? last.done : null, wait: fresh ? Math.ceil((last.at + HOUR - now) / 60000) : 0, full: day >= PER_DAY };
}
async function refresh(env, now, call) {
  if (!env.FIN_ROUTINE_TOKEN) return no("not set up", "off");
  const ins = await env.DB.prepare(`INSERT OR IGNORE INTO fin_run (at) SELECT ?1 WHERE NOT EXISTS (SELECT 1 FROM fin_run WHERE at > ?2)
    AND (SELECT COUNT(*) FROM fin_run WHERE at > ?3) < ?4`).bind(now, now - HOUR, now - 24 * HOUR, PER_DAY).run();
  if (ins.meta.changes !== 1) return { ok: true, started: false, run: await runState(env, now) };
  let r;
  try {
    r = await call(FIRE, { method: "POST", headers: { Authorization: "Bearer " + env.FIN_ROUTINE_TOKEN, "anthropic-version": "2026-10-21", "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Gestartet mit dem Knopf in der Coach App." }), signal: AbortSignal.timeout(20000) });
  } catch (e) { return no("no clear answer", "unclear"); }      // it may have started: the row stays, no second start
  if (!r.ok) {
    await env.DB.prepare("DELETE FROM fin_run WHERE at = ?").bind(now).run();
    return no("start refused", "start" + r.status);
  }
  return { ok: true, started: true, run: await runState(env, now) };
}

export async function finance(env, b, now = Date.now(), call = (u, o) => fetch(u, o)) {
  const c = await cred(env);
  switch (b.action) {
    case "status": return { ok: true, enrolled: !!c, hasData: !!(await row(env)), run: await runState(env, now) };
    case "refresh": return await refresh(env, now, call);
    case "options": {
      const kind = c ? "get" : "reg";
      return { ok: true, kind, rpId: FIN_RP, challenge: await newChallenge(env, kind, now), id: c ? c.id : undefined };
    }
    case "register": {
      if (c) return no("already set up", "enrolled");
      const a = unb64u(b.auth), spki = unb64u(b.spki), id = String(b.id);
      if (!(await checkClient(env, unb64u(b.client), "reg", now))) return no("challenge", "retry");
      if (!(await checkAuth(a)) || !(a[32] & 64)) return no("not verified", "verify");
      const len = new DataView(a.buffer, a.byteOffset).getUint16(53);
      if (!eq(a.slice(55, 55 + len), unb64u(id))) return no("wrong id", "verify");
      await importKey(spki);
      const r = await env.DB.prepare("INSERT OR IGNORE INTO fin_cred (slot, id, spki, counter, created) VALUES (1, ?, ?, ?, ?)")
        .bind(id, b.spki, counterOf(a), new Date(now).toISOString()).run();
      return r.meta.changes === 1 ? { ok: true, registered: true } : no("already set up", "enrolled");
    }
    case "open": {
      if (!c) return no("not set up", "setup");
      const a = unb64u(b.auth), client = unb64u(b.client), sig = derToRaw(unb64u(b.sig));
      if (b.id !== c.id) return no("unknown passkey", "verify");
      if (!(await checkClient(env, client, "get", now))) return no("challenge", "retry");
      if (!(await checkAuth(a))) return no("not verified", "verify");
      const msg = new Uint8Array(a.length + 32); msg.set(a); msg.set(await sha(client), a.length);
      if (!(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, await importKey(unb64u(c.spki)), sig, msg))) return no("signature", "verify");
      const n = counterOf(a);   // iCloud passkeys always send 0; a device that counts must count up
      if ((n || c.counter) && n <= c.counter) return no("counter", "verify");
      if (n) await env.DB.prepare("UPDATE fin_cred SET counter = ? WHERE slot = 1").bind(n).run();
      const r = await row(env);
      return { ok: true, updatedAt: r ? r.updated_at : null, data: r ? JSON.parse(r.data) : null };
    }
    default: return no("unknown action", "unknown");
  }
}

/* Inbox file with doc "finance": data replaces the last state. The history (one point per date) is kept by the worker,
   so a run never has to read old amounts. Test numbers never mix with real ones. */
// plan, ways to buy, offers and criteria change rarely: they stay until a file brings new ones
const CARRY = ["plan", "ziele", "zufluss", "wege", "angebote", "angebote_stand", "kriterien"];
export async function writeFinance(env, ch) {
  let d = ch.data;
  if (ch.mode === "merge") {      // only these sections, amounts and history stay as they are
    if (!isObj(d) || !Object.keys(d).length || Object.keys(d).some(k => !CARRY.includes(k))) throw new Error("finance merge takes only " + CARRY.join(", "));
    const r = await row(env); if (!r) throw new Error("finance has no data yet");
    const { hist, ...rest } = JSON.parse(r.data); d = { ...rest, ...d };
  }
  if (!isObj(d) || !/^\d{4}-\d{2}-\d{2}$/.test(d.stand || "")) throw new Error("finance needs data.stand");
  for (const k of ["netto", "sicher", "kern", "spek"]) if (typeof d[k] !== "number" || !isFinite(d[k])) throw new Error("finance needs the number " + k);
  if (Math.abs(d.sicher + d.kern + d.spek - d.netto) > 2) throw new Error("finance parts do not add up to netto");
  if (ch.file) {
    const done = await env.DB.prepare("SELECT version FROM applied WHERE file = ?").bind(String(ch.file)).first();
    if (done) return { ok: true, doc: "finance", version: done.version, duplicate: true };
  }
  const cur = await row(env), old = cur ? JSON.parse(cur.data) : null;
  const keep = old && !!old.test === !!d.test && Array.isArray(old.hist) ? old.hist : [];
  const carried = old && !!old.test === !!d.test ? Object.fromEntries(CARRY.filter(k => old[k] !== undefined).map(k => [k, old[k]])) : {};
  const hist = [...keep.filter(h => h.d !== d.stand), { d: d.stand, netto: d.netto, sicher: d.sicher, spek: d.spek }].sort((a, b) => a.d < b.d ? -1 : 1).slice(-160);
  const version = (cur ? cur.version : 0) + 1, at = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO fin_data (id, version, updated_at, data) VALUES (1, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET version = excluded.version, updated_at = excluded.updated_at, data = excluded.data`).bind(version, at, JSON.stringify({ ...carried, ...d, hist })).run();
  if (ch.file) await env.DB.prepare("INSERT OR IGNORE INTO applied (file, doc, version, ts) VALUES (?, 'finance', ?, ?)").bind(String(ch.file), version, at).run();
  // a price file ends an open run; index.js then tells Oti (without amounts)
  const ended = ch.by === "kurse" ? (await env.DB.prepare("UPDATE fin_run SET done = ? WHERE done IS NULL AND at > ?").bind(Date.now(), Date.now() - 3 * HOUR).run()).meta.changes > 0 : false;
  return { ok: true, doc: "finance", version, duplicate: false, ended };
}
