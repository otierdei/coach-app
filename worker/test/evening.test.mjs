// Evening check (02.12.2026). Usage: node test/evening.test.mjs
// Days copied from the real log.json (Drive mirror, version 564/566, 02.12.2026).
import { eveningCheck, berlinNow } from "../src/data.js";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
const log = { days: {
  "2026-11-26": { crea: true, pe: [{ id: "adj:0>120", g: 120 }], pSum: 120, protein: 120 },
  "2026-11-27": { pe: [{ id: "mwyz2b19y8oy7", g: 40 }, { id: "adj:40>140", g: 100 }], pSum: 140, protein: 140 },
  "2026-11-30": { pSum: 140, protein: 140, crea: true },
  "2026-12-01": { protein: 120, crea: true, pe: [{ id: "base", g: 120 }], pSum: 120, j: { stress: true } },
  "2026-12-02": { sleepH: null, feel: 2, bDone: "2026-12-02" },
  "2026-11-05": { pSum: 80, protein: 80 },
} };
let r = eveningCheck(log, "2026-11-30"); ok(!r.send, "30.11 complete, no push");
r = eveningCheck(log, "2026-12-01"); ok(!r.send, "01.12 complete, no push");
r = eveningCheck(log, "2026-11-27"); ok(r.send && r.body === "Kreatin fehlt. Kurz eintragen, falls schon erledigt.", "27.11 creatine only: " + r.body);
r = eveningCheck(log, "2026-12-02"); ok(r.send && /Noch kein Protein eingetragen, Kreatin fehlt/.test(r.body), "02.12 nothing yet: " + r.body);
r = eveningCheck(log, "2026-11-05"); ok(r.send && /Protein 80 von 100 g, Kreatin fehlt/.test(r.body), "05.11 low protein: " + r.body);
r = eveningCheck(log, "2026-12-24"); ok(r.send, "missing day pushes");
r = eveningCheck(null, "2026-12-02"); ok(r.send, "no log doc does not crash");
r = eveningCheck({ days: { d: { protein: 100, crea: true } } }, "d"); ok(!r.send, "exactly 100 g is enough");
// Berlin hour 21 in winter (UTC+1) and summer (UTC+2)
ok(berlinNow(new Date("2026-12-02T20:00:00Z")).hour === 21, "winter 20:00 UTC = 21 Berlin");
ok(berlinNow(new Date("2026-12-02T19:00:00Z")).hour === 20, "winter 19:00 UTC = 20 Berlin, skipped");
ok(berlinNow(new Date("2027-06-02T19:00:00Z")).hour === 21, "summer 19:00 UTC = 21 Berlin");
ok(berlinNow(new Date("2027-06-02T20:00:00Z")).hour === 22, "summer 20:00 UTC = 22 Berlin, skipped");
ok(berlinNow(new Date("2026-12-31T23:30:00Z")).day === "2027-01-01", "Berlin date after UTC midnight");
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
