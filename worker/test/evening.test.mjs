// Evening check (02.12.2026). Usage: node test/evening.test.mjs
// Days copied from the real log.json (Drive mirror, version 564/566, 02.12.2026).
import { eveningCheck, berlinNow, isFootballDay, eveningSlotDue } from "../src/data.js";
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
// Football evenings (14.12.2026): real 13.12. (Sunday, Hero League 19:02 to 21:26, protein 70, no creatine at 21:00)
ok(isFootballDay("2026-12-13", {}), "Sunday 13.12 is a football day");
ok(!isFootballDay("2026-12-14", {}), "Monday 14.12 is not");
ok(isFootballDay("2026-12-16", { profile: { footballDates: ["2026-12-16"] } }), "footballDates counts");
ok(isFootballDay("2026-12-17", { schedule: { days: [{ date: "2026-12-17", commitments: ["Fußball 19:00-21:00"] }] } }), "schedule commitment counts");
ok(isFootballDay("2026-12-18", { log: { overrides: { "2026-12-18": { key: "football" } } } }), "football override counts");
ok(!isFootballDay("2026-12-15", { schedule: { days: [{ date: "2026-12-15", commitments: ["Unterricht 13:00-17:00"] }] } }), "other commitments do not");
const at = (iso, fb) => { const b = berlinNow(new Date(iso)); return eveningSlotDue(b.hour, b.minute, fb); };
ok(at("2026-12-14T20:00:00Z", false), "winter normal day 21:00 acts");
ok(!at("2026-12-14T21:30:00Z", false), "normal day 22:30 run does nothing");
ok(!at("2026-12-13T20:00:00Z", true), "football day 21:00 run does nothing");
ok(at("2026-12-13T21:30:00Z", true), "winter football day 22:30 acts");
ok(!at("2026-12-13T20:30:00Z", true), "winter 20:30 UTC = 21:30 Berlin, nothing");
ok(at("2027-06-06T20:30:00Z", true), "summer football day 20:30 UTC = 22:30 Berlin acts");
ok(at("2027-06-07T19:00:00Z", false), "summer normal day 19:00 UTC = 21:00 acts");
ok(!at("2027-06-07T21:30:00Z", false), "summer 21:30 UTC = 23:30 Berlin, nothing");
r = eveningCheck({ days: { "2026-12-13": { pSum: 70, protein: 70 } } }, "2026-12-13"); ok(r.send && /Protein 70 von 100 g, Kreatin fehlt/.test(r.body), "13.12 would have pushed at 22:30: " + r.body);
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
