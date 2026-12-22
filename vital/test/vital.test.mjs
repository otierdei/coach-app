import test from "node:test"; import assert from "node:assert/strict";
import { parseShortcut, parseMuse, mergeDay, sec, dayOf, hhmm, addDays } from "../src/health.js";
import { overview, recovery, plan, strengthPlan, stepGoal, blocked } from "../src/coach.js";
const now = (d, h) => ({ day: d, hour: h, sec: Date.parse(d + "T00:00:00Z") / 1000 + h * 3600 });
const mk = (n, f, end = "2026-12-22") => { const o = {}; for (let i = 0; i < n; i++) o[addDays(end, -i)] = { sleep: { start: "23:00", end: "06:50", min: 455, deep: 80, rem: 95, light: 280, awake: 15, stages: true }, pulse: 54, steps: 7000, ...f(i) }; return o; };
const P = { answers: [] }, D = "2026-12-22";
test("dates: ISO, German numeric, German words", () => { for (const s of ["2026-12-22 07:10:00", "22.12.2026, 07:10:00", "22. Dez. 2026 um 07:10"]) { assert.equal(dayOf(sec(s)), D); assert.equal(hhmm(sec(s)), "07:10"); } });
test("shortcut: overlapping stages never count twice, in bed is ignored", () => {
  const r = parseShortcut({ slp: "In Bed\r\nCore\r\nDeep\r\nDeep\r\nREM\r\nAwake", slp_t: "2026-12-21 23:00:00\r\n2026-12-21 23:10:00\r\n2026-12-22 01:10:00\r\n2026-12-22 01:10:00\r\n2026-12-22 02:10:00\r\n2026-12-22 03:10:00", slp_e: "2026-12-22 06:00:00\r\n2026-12-22 01:10:00\r\n2026-12-22 02:10:00\r\n2026-12-22 02:10:00\r\n2026-12-22 03:10:00\r\n2026-12-22 03:20:00" }, now(D, 8));
  assert.deepEqual(r.days[D].sleep, { start: "23:10", end: "03:10", min: 240, deep: 60, rem: 60, light: 120, awake: 10, stages: true }); });
test("steps: by date, or the last day when there is no date", () => {
  assert.equal(parseShortcut({ steps: "685\n4079", steps_t: "2026-12-22 00:00:00\n2026-12-21 00:00:00" }, now(D, 9)).days["2026-12-21"].steps, 4079);
  assert.equal(parseShortcut({ steps: "685\n0" }, now(D, 9)).days["2026-12-21"].stepsApprox, true); });
test("muse: sleep, training and empty file as in Oti's real files", () => {
  const r = parseMuse({ datum: "2026-12-12", schlaf: { einschlafen: "2026-12-12 01:14", aufwachen: "2026-12-12 08:28", gesamtdauer_minuten: 388.7, phasen_minuten: { tief: 74, kern: 216.8, rem: 98, wach: 30.9 } }, trainings: [{ art: "traditionalStrengthTraining", start: "2026-12-11 14:12", ende: "2026-12-11 14:47", dauer_minuten: 34.3 }] });
  assert.equal(r.days["2026-12-12"].sleep.min, 389); assert.equal(r.sessions[0].kind, "strength");
  assert.deepEqual(parseMuse({ datum: D, schlaf: null, trainings: null }), { days: {}, sessions: [] });
  assert.equal(parseMuse({ date: D, workouts: [{ type: "cycling", start: D + " 13:59", end: D + " 14:03", duration_minutes: 3.9 }] }).sessions.length, 0); });
test("merge: shortcut wins, a cut off night does not replace a full one, steps only grow", () => {
  const full = { sleep: { min: 450 }, sleepSrc: "shortcut", steps: 5000 };
  assert.equal(mergeDay(full, { sleep: { min: 440 } }, "muse").sleep.min, 450); assert.equal(mergeDay(full, { sleep: { min: 130 } }, "shortcut").sleep.min, 450);
  assert.equal(mergeDay(full, { steps: 10 }, "shortcut").steps, 5000); assert.equal(mergeDay({ sleep: { min: 400 }, sleepSrc: "muse" }, { sleep: { min: 420 } }, "shortcut").sleepSrc, "shortcut"); });
test("recovery: normal night high, short night with high pulse low, learning without a baseline", () => {
  assert.ok(recovery(mk(20, () => ({})), D).score >= 85);
  assert.ok(recovery(mk(20, i => i ? {} : { pulse: 63, sleep: { start: "02:00", end: "06:30", min: 260, deep: 30, rem: 25, light: 205, awake: 10, stages: true } }), D).score < 40);
  const r = recovery(mk(2, () => ({})), D); assert.ok(r.learning && r.score > 0); assert.equal(recovery({}, D).score, null); });
test("pulse high for three nights raises the alert with the doctor", () => { const o = overview(mk(20, i => i < 3 ? { pulse: 61 } : {}), [], D, P); assert.ok(o.tip.alert); assert.match(o.tip.why, /Arzt/); });
test("plan: a yes in the health questions blocks strength until the doctor agrees", () => {
  const d = mk(20, () => ({})), r = recovery(d, D); assert.ok(blocked({ answers: [false, true] }));
  assert.equal(plan(d, [], D, { answers: [true] }, r).kind, "walk"); assert.equal(plan(d, [], D, { answers: [true], doctor: true }, r).kind, "strength");
  assert.equal(plan(d, [{ id: "a1", d: "2026-12-21", kind: "strength", min: 15, src: "app" }], D, P, r).kind, "bike");
  assert.equal(plan(d, [], D, P, { score: 30 }).kind, "rest"); });
test("strength: two good sessions step up, a hard one steps down, A and B alternate", () => {
  const s = f => f.map((x, i) => ({ id: "a" + (1000 + i), kind: "strength", src: "app", feel: x }));
  assert.equal(strengthPlan([]).which, "A"); assert.equal(strengthPlan(s(["ok"])).which, "B"); assert.equal(strengthPlan(s(["ok", "easy"])).lvl, 1); assert.equal(strengthPlan(s(["ok", "ok", "hard"])).lvl, 0); });
test("step goal stays between 5000 and 9000", () => { assert.equal(stepGoal(mk(20, () => ({ steps: 2000 })), D), 5000); assert.equal(stepGoal(mk(20, () => ({ steps: 20000 })), D), 9000); assert.equal(stepGoal({}, D), 7000); });
test("no dashes in visible text", async () => { const fs = await import("node:fs"); for (const f of ["src/coach.js", "src/index.js", "app/app.js"]) assert.doesNotMatch(fs.readFileSync(new URL("../" + f, import.meta.url), "utf8").replace(/"–"/g, ""), /[–—]/); });

test("German iPhone: stage names, dates in words, thousands dot in steps, resting pulse left out", () => {
  const r = parseShortcut({ slp: "Im Bett\nKern\nTief\nREM\nWach\nKern", slp_t: "21. Dez. 2026 um 23:00\n21. Dez. 2026 um 23:10\n22. Dez. 2026 um 01:10\n22. Dez. 2026 um 02:10\n22. Dez. 2026 um 03:10\n22. Dez. 2026 um 03:20", slp_e: "22. Dez. 2026 um 06:00\n22. Dez. 2026 um 01:10\n22. Dez. 2026 um 02:10\n22. Dez. 2026 um 03:10\n22. Dez. 2026 um 03:20\n22. Dez. 2026 um 06:00",
    hr: Array(12).fill("52 Schläge/min").join("\n"), hr_t: Array(12).fill("22. Dez. 2026 um 02:00").join("\n"), steps: "8.411\n1.250 Schritte", steps_t: "21. Dez. 2026 um 00:00\n22. Dez. 2026 um 00:00" }, now(D, 9));
  assert.deepEqual(r.days[D].sleep, { start: "23:10", end: "06:00", min: 400, deep: 60, rem: 60, light: 280, awake: 10, stages: true });
  assert.equal(r.days[D].pulse, 52); assert.equal(r.days["2026-12-21"].steps, 8411); assert.equal(r.days[D].steps, 1250); });
