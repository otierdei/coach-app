/* Turns one upload into day records. Pure functions, no storage.
   Two formats: the iPhone shortcut "Health to Drive" (lists as lines: slp, slp_t, slp_e, hr, hr_t, rhr, rhr_t, steps, steps_t, kcal)
   and the daily Muse files (muse-health-..., muse-workouts-...). Times are naive local times. */
const pad = n => (n < 10 ? "0" : "") + n;
export const lines = v => (Array.isArray(v) ? v.map(String) : String(v ?? "").split(/\r?\n/)).map(x => x.trim());
export const num = v => { const m = String(v ?? "").replace(",", ".").match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
const MON = { jan: 1, feb: 2, mar: 3, "mär": 3, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, dez: 12, dec: 12 };
/* local time string -> seconds. ISO first (fast path), then German "22.12.2026, 07:10" and "22. Dez. 2026 um 07:10". */
export function sec(s) {
  if (!s) return null;
  if (s.charCodeAt(4) === 45 && s.length >= 10) {
    const n = (i, l) => { let r = 0; for (let k = i; k < i + l; k++) { const c = s.charCodeAt(k) - 48; if (!(c >= 0 && c <= 9)) return 0; r = r * 10 + c; } return r; };
    return Date.UTC(n(0, 4), n(5, 2) - 1, n(8, 2), n(11, 2), n(14, 2), n(17, 2)) / 1000;
  }
  let m = s.match(/(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{2,4})/), y, mo, d;
  if (m) { d = +m[1]; mo = +m[2]; y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; }
  else if ((m = s.match(/(\d{1,2})\.?\s+([A-Za-zÄÖÜäöü]+)\.?\s+(\d{4})/)) && MON[m[2].slice(0, 3).toLowerCase()]) { d = +m[1]; mo = MON[m[2].slice(0, 3).toLowerCase()]; y = +m[3]; }
  else return null;
  const t = s.slice(s.indexOf(m[0]) + m[0].length).match(/(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?/) || [0, 0, 0, 0];
  return Date.UTC(y, mo - 1, d, +t[1], +t[2], +(t[3] || 0)) / 1000;
}
export const dayOf = t => { const d = new Date(t * 1000); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); };
export const hhmm = t => { const d = new Date(t * 1000); return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()); };
export const addDays = (d, n) => dayOf(Date.parse(d + "T00:00:00Z") / 1000 + n * 86400);
const stage = s => /deep|tief/i.test(s) ? "deep" : /rem/i.test(s) ? "rem" : /wach|awake/i.test(s) ? "awake" : /bett|bed/i.test(s) ? null : /core|kern|leicht|light|asleep|schlaf|schläf/i.test(s) ? "light" : null;
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
const day = (o, d) => o[d] || (o[d] = {});

export function parseShortcut(p, now) { // now = {day, sec} local
  const out = {}, q = {};
  for (const k in p) q[k.trim().toLowerCase()] = p[k];
  // sleep: stages, clustered into nights (gaps up to 3 h), one night per wake up day
  const v = lines(q.slp), s = lines(q.slp_t), e = lines(q.slp_e), seen = new Set(); let sl = [];
  for (let i = 0; i < s.length; i++) {
    const st = stage(v[i] || ""), a = sec(s[i]), b = sec(e[i]); if (!st || a == null || b == null || b < a || b - a > 14 * 3600) continue;
    const key = a + "|" + b + "|" + st; if (seen.has(key)) continue; seen.add(key); sl.push({ st, a, b });
  }
  sl.sort((x, y) => x.a - y.a || x.b - y.b);
  // times without seconds end up to a minute early ("01:10" for 01:10:59): close gaps of one minute to the next stage
  for (let i = 0; i + 1 < sl.length; i++) { const gap = sl[i + 1].a - sl[i].b; if (gap > 0 && gap <= 60) sl[i].b = sl[i + 1].a; }
  const nights = {}; let c = null; const cl = [];
  for (const x of sl) { if (c && x.a - c.b <= 3 * 3600) { c.b = Math.max(c.b, x.b); c.x.push(x); } else { c = { a: x.a, b: x.b, x: [x] }; cl.push(c); } }
  for (const g of cl) {
    const asleep = g.x.filter(x => x.st !== "awake"); if (!asleep.length) continue;
    const z = { deep: 0, rem: 0, light: 0, awake: 0 };
    // walk along the time line so overlapping sources never count twice
    let t = 0; for (const x of g.x) { const from = Math.max(x.a, t), len = x.b - from; if (len > 0) { z[x.st] += len; t = x.b; } }
    const mins = Object.fromEntries(Object.entries(z).map(([k, n]) => [k, Math.round(n / 60)])), total = mins.deep + mins.rem + mins.light;
    const from = asleep[0].a, to = Math.max(...asleep.map(x => x.b)); if (total < 120) continue;
    const d = dayOf(to); if (!nights[d] || nights[d].min < total) nights[d] = { from, to, min: total, ...mins };
  }
  // heart rate during each night: mean of the five lowest readings
  const hv = lines(q.hr), ht = lines(q.hr_t), hr = [];
  for (let i = 0; i < ht.length; i++) { const x = num(hv[i]), t = sec(ht[i]); if (x >= 30 && x <= 230 && t != null) hr.push([t, x]); }
  for (const [d, n] of Object.entries(nights)) {
    const o = day(out, d); o.sleep = { start: hhmm(n.from), end: hhmm(n.to), min: n.min, deep: n.deep, rem: n.rem, light: n.light, awake: n.awake, stages: n.deep + n.rem > 0 };
    const low = hr.filter(x => x[0] >= n.from && x[0] <= n.to).map(x => x[1]).sort((a, b) => a - b);
    if (low.length >= 10) o.pulse = Math.round(avg(low.slice(0, 5)) * 10) / 10;
  }
  const rv = lines(q.rhr), rt = lines(q.rhr_t);
  rt.forEach((t, i) => { const x = num(rv[i]), a = sec(t); if (x >= 30 && x <= 120 && a != null) day(out, dayOf(a)).rhr = Math.round(x); });
  // steps and energy: with dates one value per day; without dates the sum only fits "the last day"
  for (const f of ["steps", "kcal"]) {
    const a = lines(q[f]).map(x => num(/^\d{1,3}(\.\d{3})+(\D|$)/.test(x) ? x.replace(/\./g, "") : x)), t = lines(q[f + "_t"]); if (!a.some(x => x != null)) continue;
    if (t.some(Boolean)) { const sum = {}; t.forEach((x, i) => { const y = sec(x); if (y != null && a[i] != null) sum[dayOf(y)] = (sum[dayOf(y)] || 0) + a[i]; });
      for (const d in sum) day(out, d)[f] = Math.round(sum[d]); }
    else { const n = Math.round(a.reduce((x, y) => x + (y || 0), 0)), d = now.sec % 86400 < 12 * 3600 ? addDays(now.day, -1) : now.day; if (n > 0) { day(out, d)[f] = n; day(out, d)[f + "Approx"] = true; } }
  }
  // steps of the first day in a list are often cut off by the search window: drop days in the future only
  for (const d in out) if (d > now.day) delete out[d];
  return { days: out, sessions: [] };
}

const KIND = { walking: "walk", hiking: "walk", cycling: "bike", running: "run", traditionalstrengthtraining: "strength", functionalstrengthtraining: "strength", strength: "strength", corestrengthtraining: "strength" };
function session(w) {
  const a = sec(w.start), b = sec(w.ende || w.end); if (a == null) return null;
  const min = Math.round(num(w.dauer_minuten ?? w.duration_minutes) ?? (b ? (b - a) / 60 : 0)); if (min < 8) return null;
  return { id: "m" + a, d: dayOf(a), start: hhmm(a), min, kind: KIND[String(w.art || w.type || "").toLowerCase()] || "other", src: "muse" };
}
export function parseMuse(j) {
  const days = {}, sessions = [...(j.trainings || []), ...(j.workouts || [])].map(session).filter(Boolean);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(j.datum || "") ? j.datum : null, s = j.schlaf;
  if (d && s && s.gesamtdauer_minuten >= 120) {
    const p = s.phasen_minuten || {}, r = x => Math.round(num(x) || 0), a = sec(s.einschlafen), b = sec(s.aufwachen);
    if (a != null && b != null) day(days, dayOf(b)).sleep = { start: hhmm(a), end: hhmm(b), min: r(s.gesamtdauer_minuten), deep: r(p.tief), rem: r(p.rem), light: r(p.kern), awake: r(p.wach), stages: r(p.tief) + r(p.rem) > 0 };
  }
  return { days, sessions }; // Muse steps carry no clear day, so they are not used
}
export const isMuse = j => !!j && ("datum" in j || Array.isArray(j.workouts));

/* The shortcut always wins. Muse only fills what is missing. */
export function mergeDay(old = {}, neu = {}, src) {
  const o = { ...old };
  for (const k in neu) {
    if (src === "muse" && o[k] != null) continue;
    if (k === "sleep" && o.sleep && o.sleepSrc !== "muse" && neu.sleep.min < o.sleep.min * .8) continue; // a cut off window must not shorten a full night
    if ((k === "steps" || k === "kcal") && o[k] != null && neu[k] < o[k] && !o[k + "Approx"]) continue;
    o[k] = neu[k]; if (k === "sleep") o.sleepSrc = src; if ((k === "steps" || k === "kcal") && !neu[k + "Approx"]) delete o[k + "Approx"];
  }
  return o;
}
