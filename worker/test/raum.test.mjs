// Raum Hub tasks through the service binding (07.12.2026). Usage: node test/raum.test.mjs
import { raumTasks, RAUM_TTL_MS } from "../src/index.js";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
function env(feed) {
  const cfg = new Map(), calls = [];
  const DB = { prepare(sql) { const st = { args: [], bind(...a) { st.args = a; return st; },
    async first() { return /SELECT v FROM config/.test(sql) && cfg.has(st.args[0]) ? { v: cfg.get(st.args[0]) } : null; },
    async run() { if (/INSERT INTO config/.test(sql)) cfg.set(st.args[0], st.args[1]); return { meta: { changes: 1 } }; } }; return st; } };
  return { DB, cfg, calls, RAUM: feed === undefined ? undefined : { async openTasks(id) { calls.push(id); return typeof feed === "function" ? feed(id) : feed; } } };
}
const answer = { ok: true, member: { id: "oti", name: "Oti" }, tasks: [{ id: "t1", title: "Click Tracks", due: "2026-12-10", status: "open", prio: "high", link: { type: "song", name: "Zentrum" }, subs: 0, subsDone: 0 }], parts: 3 };
const t0 = Date.parse("2026-12-07T10:00:00Z");

let e = env(answer);
let r = await raumTasks(e, { now: t0 });
ok(r.ok && r.tasks.length === 1 && r.parts === 3 && r.cached === false, "first call asks Raum Hub");
ok(e.calls[0] === "oti", "default member oti");
r = await raumTasks(e, { now: t0 + 60000 });
ok(r.cached === true && e.calls.length === 1, "second call within 15 min comes from the cache");
r = await raumTasks(e, { now: t0 + RAUM_TTL_MS + 1 });
ok(r.cached === false && e.calls.length === 2, "after 15 min asks again");
r = await raumTasks(e, { now: t0 + RAUM_TTL_MS + 2, force: true });
ok(e.calls.length === 3, "force skips the cache");

let broken = false;
e = env(() => { if (broken) throw new Error("raumhub down"); return answer; });
await raumTasks(e, { now: t0 }); broken = true;
r = await raumTasks(e, { now: t0 + RAUM_TTL_MS + 5 });
ok(r.ok && r.stale === true && r.tasks.length === 1 && /down/.test(r.error), "Raum Hub down: last copy with stale");

e = env({ ok: false, error: "member", message: "Mitglied nicht gefunden." });
r = await raumTasks(e, { now: t0 });
ok(r.ok === false && /Mitglied/.test(r.error) && !e.cfg.has("raum_cache"), "unknown member: error, nothing cached");

e = env(undefined);
r = await raumTasks(e, { now: t0 });
ok(r.ok === false && r.error === "no binding", "no binding: clear error");

e = env(answer); e.RAUM_MEMBER = "x7";
await raumTasks(e, { now: t0 }); ok(e.calls[0] === "x7", "RAUM_MEMBER overrides the member id");

console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
