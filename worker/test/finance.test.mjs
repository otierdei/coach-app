// Finance page behind Face ID (23.12.2026), against a real SQLite with the real migrations. Usage: node test/finance.test.mjs
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import worker from "../src/index.js";
import { finance, FIN_ORIGIN, FIN_RP, b64u } from "../src/finance.js";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
const KEY = "test-key-test-key-test-key-123456", enc = new TextEncoder();
const db = new DatabaseSync(":memory:"), dir = new URL("../migrations/", import.meta.url);
for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
const DB = { prepare(sql) { const s = db.prepare(sql); let a = []; const st = { bind(...x) { a = x; return st; },
  async first() { return s.get(...a) ?? null; }, async all() { return { results: s.all(...a) }; }, async run() { return { meta: { changes: Number(s.run(...a).changes) } }; } }; return st; } };
const post = async (path, body) => { const r = await worker.fetch(new Request("https://w" + path, { method: "POST", headers: { Origin: FIN_ORIGIN }, body: JSON.stringify({ key: KEY, ...body }) }), { DB }); return { status: r.status, ...(await r.json()) }; };
const fin = body => post("/fin", body);
const hasAmount = r => /\b(1000|600|300|100)\b/.test(JSON.stringify(r));

// a software passkey that behaves like the iPhone
const sha = async b => new Uint8Array(await crypto.subtle.digest("SHA-256", b));
const newKeyPair = () => crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const kp = await newKeyPair(), other = await newKeyPair(), credId = crypto.getRandomValues(new Uint8Array(20));
const client = (type, challenge, o = {}) => enc.encode(JSON.stringify({ type, challenge, origin: FIN_ORIGIN, crossOrigin: false, ...o }));
async function authData(flags, counter = 0, extra = new Uint8Array(0), rp = FIN_RP) {
  const a = new Uint8Array(37 + extra.length); a.set(await sha(enc.encode(rp))); a[32] = flags; new DataView(a.buffer).setUint32(33, counter); a.set(extra, 37); return a;
}
const der = raw => { const int = v => { let i = 0; while (i < 31 && v[i] === 0) i++; v = v.slice(i); return v[0] & 128 ? [2, v.length + 1, 0, ...v] : [2, v.length, ...v]; };
  const b = [...int(raw.slice(0, 32)), ...int(raw.slice(32))]; return new Uint8Array([0x30, b.length, ...b]); };
async function regBody(ch, { flags = 0x45, o, type = "webauthn.create" } = {}) {
  const extra = new Uint8Array(18 + credId.length); new DataView(extra.buffer).setUint16(16, credId.length); extra.set(credId, 18);
  return { action: "register", id: b64u(credId), client: b64u(client(type, ch, o)), auth: b64u(await authData(flags, 0, extra)), spki: b64u(await crypto.subtle.exportKey("spki", kp.publicKey)) };
}
async function openBody(ch, { flags = 5, o, k = kp, rp, counter = 0 } = {}) {
  const c = client("webauthn.get", ch, o), a = await authData(flags, counter, undefined, rp), h = await sha(c), m = new Uint8Array(a.length + 32); m.set(a); m.set(h, a.length);
  return { action: "open", id: b64u(credId), client: b64u(c), auth: b64u(a), sig: b64u(der(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k.privateKey, m)))) };
}
const opt = async () => (await fin({ action: "options" })).challenge;
const write = (file, data, extra) => post("/data", { action: "inbox", file, doc: "finance", mode: "set", data: { stand: "2026-12-23", netto: 1000, sicher: 600, kern: 300, spek: 100, ...data }, ...extra });

await post("/setup", {});
ok((await fin({ action: "status", key: "x".repeat(32) })).status === 401, "wrong key: 401");
let r = await write("f1", { test: true });
ok(r.ok && r.version === 1 && !hasAmount({ ...r, version: 0 }), "inbox writes, answer without amounts");
ok((await write("f1", { test: true })).duplicate === true, "same file applied once");
ok((await write("f2", { netto: 5000 })).status === 500, "parts must add up");

// the key alone gets nothing
for (const [p, b] of [["/data", { action: "read", doc: "finance" }], ["/data", { action: "readAll" }], ["/data", { action: "write", doc: "finance", data: {}, baseVersion: 1 }], ["/status", {}], ["/fin", { action: "status" }], ["/fin", { action: "options" }]])
  ok(!hasAmount(await post(p, b)), "no amount from " + p + " " + (b.action || ""));
ok((await fin({ action: "open", id: "a", client: "a", auth: "a", sig: "a" })).code === "setup", "open before setup refused");

// setup
ok((await fin(await regBody(await opt(), { flags: 0x41 }))).code === "verify", "setup without Face ID refused");
ok((await fin(await regBody(await opt(), { o: { origin: "https://evil.example" } }))).code === "retry", "setup from another site refused");
ok((await fin(await regBody("AAAA"))).code === "retry", "invented challenge refused");
ok((await fin(await regBody(await opt()))).registered === true, "setup works");
ok((await fin(await regBody(await opt()))).code === "enrolled", "second setup refused");

// open; repeated because DER signatures vary in length
let good = 0; for (let i = 0; i < 60; i++) { const x = await fin(await openBody(await opt())); if (x.ok && x.data.netto === 1000 && x.data.test === true) good++; }
ok(good === 60, "Face ID opens, 60 of 60, got " + good);
const once = await openBody(await opt()); await fin(once); r = await fin(once);
ok(r.code === "retry" && !hasAmount(r), "replay refused");
for (const [m, o] of [["other key", { k: other }], ["no Face ID", { flags: 1 }], ["other site hash", { rp: "evil.example" }], ["other origin", { o: { origin: "https://evil.example" } }], ["embedded page", { o: { crossOrigin: true } }], ["wrong type", { o: { type: "webauthn.create" } }]]) {
  r = await fin(await openBody(await opt(), o)); ok(r.ok === false && !hasAmount(r), m + " refused");
}
const ch = await opt(); db.exec("UPDATE fin_chal SET exp = 1"); ok((await fin(await openBody(ch))).code === "retry", "expired challenge refused");
ok((await fin(await openBody(await opt(), { counter: 5 }))).ok, "counter up"); ok((await fin(await openBody(await opt(), { counter: 5 }))).code === "verify", "counter not up: refused"); db.exec("UPDATE fin_cred SET counter = 0");

// history: test numbers never mix with real ones, one point per date
await write("f3", { netto: 1100, sicher: 700 }); await write("f4", { netto: 1200, sicher: 800 }); await write("f5", { stand: "2027-01-02" });
r = await fin(await openBody(await opt()));
ok(r.data.hist.length === 2 && r.data.hist[0].netto === 1200 && !r.data.test, "history: one point per date, no test numbers");

// plan and offers stay when only prices come; merge changes one section and nothing else
await write("g1", { stand: "2027-01-09", plan: [{ t: "A" }], angebote: [{ ort: "X" }] }); await write("g2", { stand: "2027-01-16", netto: 1010, sicher: 610 });
r = await fin(await openBody(await opt())); ok(r.data.plan[0].t === "A" && r.data.angebote[0].ort === "X" && r.data.netto === 1010, "sections stay with a price update");
const mg = data => post("/data", { action: "inbox", file: "m" + JSON.stringify(data), doc: "finance", mode: "merge", data });
ok((await mg({ angebote: [{ ort: "Y" }] })).ok, "merge accepted");
r = await fin(await openBody(await opt())); ok(r.data.angebote[0].ort === "Y" && r.data.plan[0].t === "A" && r.data.netto === 1010 && r.data.hist.length === 4, "merge keeps amounts, plan and history");
ok((await mg({ netto: 5 })).status === 500, "merge cannot touch amounts");
await write("g3", { stand: "2027-01-17", test: true }); r = await fin(await openBody(await opt())); ok(!r.data.plan, "real plan never shown with test numbers");
// "Update prices": one start per hour, four a day, never two at once, no amounts
{
  const T = Date.now(), H = 3600e3, calls = []; let answer = 200;
  const env = { DB, FIN_ROUTINE_TOKEN: "sk-ant-oat01-test" }, call = async (u, o) => { calls.push([u, o]); if (answer === "net") throw new Error("x"); return new Response("{}", { status: answer }); };
  const go = (t, e = env) => finance(e, { action: "refresh" }, t, call), st = async t => (await finance(env, { action: "status" }, t)).run;
  ok((await go(T, { DB })).code === "off" && !calls.length, "no token: nothing starts");
  ok((await finance({ DB }, { action: "status" }, T)).run.on === false, "no token: button hidden");
  answer = 401; ok((await go(T)).code === "start401" && !(await st(T)).running, "refused start is not counted"); calls.length = 0; answer = 200;
  const two = await Promise.all([go(T), go(T), go(T + 5)]);
  ok(calls.length === 1 && two.filter(x => x.started).length === 1, "three taps, one start"); ok(!hasAmount(two), "no amounts");
  ok(/\/trig_[A-Za-z0-9]+\/fire$/.test(calls[0][0]) && calls[0][1].headers.Authorization === "Bearer sk-ant-oat01-test" && calls[0][1].headers["anthropic-version"], "right call");
  ok(!JSON.stringify([two, await st(T)]).includes("oat01"), "token never sent to the app"); ok((await st(T + 60e3)).running, "running");
  await write("h0", { stand: "2027-01-18" }); ok((await st(T + 60e3)).running, "another file does not end the run");
  await write("h1", { stand: "2027-01-19" }, { by: "kurse" }); let s = await st(T + 60e3); ok(!s.running && s.doneAt && s.wait === 59, "price file ends the run");
  ok((await go(T + 60e3)).started === false && calls.length === 1, "again within the hour: no start");
  for (const h of [1.1, 2.2, 3.3]) await go(T + h * H); ok(calls.length === 4, "after an hour it starts again");
  s = await go(T + 5 * H); ok(!s.started && s.run.full && s.run.failed && calls.length === 4, "fifth start in 24 hours refused, missing result shown");
  answer = "net"; ok((await go(T + 40 * H)).code === "unclear" && (await go(T + 40 * H + 9)).started === false && calls.length === 5, "unclear answer: no second start");
}
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
