/* The coach: rings, one session, one tip. Pure functions. No diagnoses, rules only, every tip says why. */
import { addDays } from "./health.js";
const clamp = (x, a = 0, b = 100) => Math.max(a, Math.min(b, x));
const med = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const line = (x, pts) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = pts[i - 1], [c, d] = pts[i]; return b + (d - b) * (x - a) / (c - a); } return pts[pts.length - 1][1]; };
// bedtime in minutes after 18:00, so 23:50 and 00:20 are neighbours
const bed = t => { const [h, m] = t.split(":").map(Number); return (h * 60 + m - 18 * 60 + 1440) % 1440; };
const clock = m => { m = Math.round(m / 5) * 5; const x = (m + 18 * 60 + 1440) % 1440; return String(x / 60 | 0).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0"); };
export const dur = m => `${m / 60 | 0} h ${String(Math.round(m % 60)).padStart(2, "0")}`;
export const SLEEP_GOAL = 450, MOVE_GOAL = 150, STRENGTH_GOAL = 2;
const back = (days, today, n, f) => { const r = []; for (let i = 1; i <= n; i++) { const x = days[addDays(today, -i)]; const v = x && f(x); if (v != null) r.push(v); } return r; };
const pulseOf = x => x.pulse ?? null;

export function recovery(days, d) {
  const t = days[d] || {}, parts = [];
  if (!t.sleep) return { score: null, parts };
  const base = back(days, d, 21, pulseOf), b = base.length >= 5 ? med(base) : null, p = pulseOf(t);
  if (p != null && b != null) parts.push({ k: "pulse", w: 40, s: line(p - b, [[-2, 100], [0, 85], [3, 60], [6, 30], [10, 0]]), v: p, base: b });
  parts.push({ k: "sleep", w: 30, s: line(t.sleep.min, [[240, 0], [360, 55], [435, 100]]), v: t.sleep.min });
  if (t.sleep.stages) parts.push({ k: "stages", w: 15, s: line((t.sleep.deep + t.sleep.rem) / t.sleep.min, [[.15, 0], [.35, 100]]), v: Math.round(100 * (t.sleep.deep + t.sleep.rem) / t.sleep.min) });
  const beds = back(days, d, 14, x => x.sleep ? bed(x.sleep.start) : null);
  if (beds.length >= 5) parts.push({ k: "rhythm", w: 15, s: line(Math.abs(bed(t.sleep.start) - med(beds)), [[30, 100], [120, 0]]), v: Math.round(bed(t.sleep.start) - med(beds)) });
  const w = parts.reduce((a, x) => a + x.w, 0), score = Math.round(clamp(parts.reduce((a, x) => a + x.w * x.s, 0) / w));
  return { score, parts, learning: b == null, nights: base.length };
}
export const monday = d => { const wd = (new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7; return addDays(d, -wd); };
export function stepGoal(days, d) {
  const a = back(days, d, 14, x => x.steps); if (a.length < 5) return 7000;
  return clamp(Math.round(med(a) * 1.1 / 500) * 500, 5000, 9000);
}
/* strength, short and at home. fig = id in fig/ex3.js, or null when there is no matching figure */
export const EX = {
  A: [["Aufstehen vom Stuhl", null, "reps"], ["Liegestütze auf den Knien", "kneepush", "reps"], ["Brücke", "bridge", "reps"], ["Wadenheben", "calfraise", "reps"], ["Seitstütz auf den Knien", "kneeside", "hold"]],
  B: [["Stufe hochsteigen", "stepup", "reps"], ["Liegestütze auf den Knien", "kneepush", "reps"], ["Rudern mit Band", "bandrow", "reps"], ["Käfer", "deadbug", "reps"], ["Einbeinstand", "balance", "hold"]]
};
const DOSE = [[2, 8, 15], [2, 10, 20], [3, 8, 20], [3, 10, 25], [3, 12, 30]];
export function strengthPlan(sessions) {
  const s = sessions.filter(x => x.kind === "strength" && x.src === "app").sort((a, b) => a.id < b.id ? -1 : 1); let lvl = 0, easy = 0;
  // two sessions in a row that felt easy or right: one step up; one hard session: one step down
  for (const x of s) { if (x.feel === "hard") { lvl = Math.max(0, lvl - 1); easy = 0; } else if (++easy >= 2) { lvl = Math.min(DOSE.length - 1, lvl + 1); easy = 0; } }
  const which = s.length % 2 ? "B" : "A", [sets, reps, hold] = DOSE[lvl];
  return { which, lvl, sets, list: EX[which].map(([name, fig, t]) => ({ name, fig, dose: t === "hold" ? `${sets} × ${hold} s je Seite` : `${sets} × ${reps}` })) };
}
export const blocked = p => (p.answers || []).some(Boolean) && !p.doctor;

export function plan(days, sessions, d, profile, rec) {
  const wk = monday(d), week = sessions.filter(x => x.d >= wk && x.d <= d), today = sessions.filter(x => x.d === d);
  const strength = new Set(week.filter(x => x.kind === "strength").map(x => x.d)).size, min = week.reduce((a, x) => a + x.min, 0);
  const lastS = sessions.filter(x => x.kind === "strength").map(x => x.d).sort().pop(), rest = lastS ? (Date.parse(d) - Date.parse(lastS)) / 864e5 : 99;
  const hardY = sessions.filter(x => x.d === addDays(d, -1)).reduce((a, x) => a + x.min, 0) >= 90;
  const out = { week: { strength, min }, done: today.reduce((a, x) => a + x.min, 0) };
  const say = (kind, title, sub, why) => Object.assign(out, { kind, title, sub, why });
  if (blocked(profile)) return say("walk", "Spaziergang", "20 bis 30 Min, locker", "Du hast bei den Gesundheitsfragen etwas mit Ja beantwortet. Bis dein Arzt zugestimmt hat, bleibt es beim lockeren Gehen.");
  if (out.done >= 20) return say("done", "Für heute geschafft", `${out.done} Min bewegt`, "Mehr braucht es heute nicht. Der Körper wird in der Pause stärker.");
  if (rec.score != null && rec.score < 40) return say("rest", "Ruhetag", "Leichter Spaziergang, wenn du magst", "Deine Erholung ist heute niedrig. Ein ruhiger Tag bringt dich weiter als ein erzwungenes Training.");
  if (strength < STRENGTH_GOAL && rest >= 2 && !hardY) return say("strength", "Kraft zu Hause", "15 bis 20 Min", "Zwei Krafteinheiten pro Woche erhalten Muskeln und Knochen. Diese Woche fehlt noch " + (STRENGTH_GOAL - strength === 1 ? "eine." : "beide."));
  if (min < MOVE_GOAL) return say("bike", "Rad oder zügig gehen", "30 Min, du kannst dabei noch reden", `Ziel sind ${MOVE_GOAL} Min pro Woche. Bisher sind es ${min}.`);
  return say("rest", "Frei", "Dein Wochenziel ist erreicht", "Alles, was jetzt noch kommt, ist ein Bonus.");
}

export function tip(days, sessions, d, profile, rec, pl) {
  const t = days[d] || {}, base = med(back(days, d, 21, pulseOf)), n = back(days, d, 21, pulseOf).length;
  // nights in a row, ending today, with a pulse clearly above normal
  let high = 0; if (n >= 7) for (let i = 0; i < 10; i++) { const p = pulseOf(days[addDays(d, -i)] || {}); if (p != null && p >= base + 5) high++; else break; }
  if (high >= 3) return { k: "pulse", alert: true, t: "Dein Puls ist seit Tagen erhöht", why: `Er liegt seit ${high} Nächten mindestens 5 Schläge über deinem Normalwert von ${Math.round(base)}. Das kann an Stress, Alkohol, Hitze oder einem Infekt liegen. Trainiere locker. Bleibt es so oder fühlst du dich krank, ruf deinen Arzt an.` };
  if (high === 2) return { k: "pulse", t: "Heute ruhig angehen", why: `Dein Nachtpuls war zwei Nächte in Folge höher als sonst (normal ${Math.round(base)}). Oft kündigt sich so ein Infekt an.` };
  const wakes = back(days, addDays(d, 1), 14, x => x.sleep ? bed(x.sleep.end) : null), wake = med(wakes), goal = wake != null ? clock(wake - SLEEP_GOAL - 20) : null;
  const seven = back(days, addDays(d, 1), 7, x => x.sleep ? x.sleep.min : null), mean = seven.length >= 4 ? seven.reduce((a, b) => a + b, 0) / seven.length : null;
  if (t.sleep && t.sleep.min < 360) return { k: "sleep", t: goal ? `Heute um ${goal} ins Bett` : "Heute früher ins Bett", why: `Du hast nur ${dur(t.sleep.min)} geschlafen. Früher ins Bett hilft mehr als länger liegen bleiben.` };
  if (mean != null && mean < 405) return { k: "sleep", t: `Diese Woche um ${goal} ins Bett`, why: `Dein Schnitt der letzten Nächte liegt bei ${dur(mean)}. Mit dieser Zeit kommst du auf etwa 7,5 Stunden.` };
  const beds = back(days, addDays(d, 1), 7, x => x.sleep ? bed(x.sleep.start) : null);
  if (beds.length >= 5 && Math.max(...beds) - Math.min(...beds) > 120) return { k: "sleep", t: "Feste Schlafzeit hilft dir", why: `Deine Einschlafzeit schwankte diese Woche um ${dur(Math.max(...beds) - Math.min(...beds))}. Nimm dir ${clock(med(beds))} als feste Zeit vor, auch am Wochenende.` };
  const st = back(days, d, 7, x => x.steps), g = stepGoal(days, d);
  if (st.length >= 4 && med(st) < 5000) return { k: "move", t: "Geh nach dem Essen 10 Minuten", why: `Du kommst zurzeit auf etwa ${Math.round(med(st) / 100) * 100} Schritte am Tag. Ein kurzer Gang nach dem Essen bringt rund 1000 dazu und hilft dem Blutzucker.` };
  if (pl.kind === "strength") return { k: "train", t: "Heute passt eine Krafteinheit", why: "Du bist erholt genug und die letzte Einheit ist mindestens zwei Tage her. Am besten machst du sie vor dem Abendessen." };
  if (pl.kind === "bike") return { k: "move", t: "Nimm heute das Rad", why: "30 Minuten in ruhigem Tempo stärken Herz und Ausdauer, ohne die Erholung zu stören." };
  if (rec.score == null) return { k: "data", t: "Noch keine Nacht von heute", why: "Öffne kurz Garmin Connect, damit die Uhr überträgt. Danach kommt dein Überblick von selbst." };
  return { k: "ok", t: "Du bist gut unterwegs", why: "Schlaf, Puls und Bewegung passen heute zusammen. Mach einfach so weiter." };
}

export function overview(days, sessions, d, profile) {
  const rec = recovery(days, d), pl = plan(days, sessions, d, profile, rec), t = days[d] || {};
  const hist = []; for (let i = 13; i >= 0; i--) { const k = addDays(d, -i), x = days[k] || {}; hist.push({ d: k, sleep: x.sleep || null, pulse: pulseOf(x), steps: x.steps ?? null, rec: recovery(days, k).score }); }
  return { day: d, rec, sleep: t.sleep || null, steps: { v: t.steps ?? null, goal: stepGoal(days, d), y: (days[addDays(d, -1)] || {}).steps ?? null, approx: !!t.stepsApprox },
    train: { ...pl.week, goalMin: MOVE_GOAL, goalStrength: STRENGTH_GOAL }, plan: pl, strength: strengthPlan(sessions), tip: tip(days, sessions, d, profile, rec, pl), hist,
    sessions: sessions.filter(x => x.d >= addDays(d, -13)).sort((a, b) => (a.d + (a.start || "")) < (b.d + (b.start || "")) ? 1 : -1) };
}
export function pushText(o) {
  const w = o.rec.score == null ? "" : `Erholung ${o.rec.score}. `;
  return { title: o.tip.alert ? "Bitte kurz lesen" : "Guten Morgen", body: `${w}${o.sleep ? "Schlaf " + dur(o.sleep.min) + ". " : ""}${o.tip.t}.` };
}
