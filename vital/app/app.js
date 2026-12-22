"use strict";
const $ = q => document.querySelector(q), M = $("#m"), S = $("#s"), B = $("#b");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }, del: k => { try { localStorage.removeItem(k); } catch (e) {} } };
let key = ls.get("vital.key"), D = null;
const api = async (p, b = {}) => { const r = await fetch("/api/" + p, { method: "POST", body: JSON.stringify({ key, ...b }) }), j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || "Das hat nicht geklappt"), { status: r.status }); return j; };
const dur = m => `${m / 60 | 0}:${String(Math.round(m % 60)).padStart(2, "0")}`, nf = n => Number(n).toLocaleString("de-DE");
const WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"], wd = d => WD[new Date(d + "T00:00:00Z").getUTCDay()];
const ring = (p, t, u) => { const c = 2 * Math.PI * 42; return `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" stroke-opacity="var(--track)" stroke-width="11"/>${p > 0 ? `<circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" stroke-width="11" stroke-linecap="round" transform="rotate(-90 50 50)" stroke-dasharray="${Math.min(1, p) * c} ${c}"/>` : ""}<text x="50" y="${u ? 54 : 58}" text-anchor="middle" font-size="${String(t).length > 5 ? 18 : 23}">${esc(t)}</text>${u ? `<text x="50" y="68" text-anchor="middle" font-size="10" style="font-weight:500;fill:var(--mut);letter-spacing:0">${esc(u)}</text>` : ""}</svg>`; };
const KIND = { strength: "Kraft", bike: "Rad", walk: "Gehen", run: "Laufen", other: "Training" };
const word = s => s >= 67 ? "Gut erholt" : s >= 40 ? "Mittel" : "Niedrig";

function home() {
  const o = D.o, st = o.steps, own = D.role === "owner", yest = st.v == null && st.y != null;
  const R = [["rec", "Erholung", ring((o.rec.score || 0) / 100, o.rec.score ?? "–", "")], ["sleep", "Schlaf", ring(o.sleep ? o.sleep.min / 450 : 0, o.sleep ? dur(o.sleep.min) : "–", o.sleep ? "Std" : "")],
    ["move", "Schritte", ring(((yest ? st.y : st.v) || 0) / st.goal, yest ? nf(st.y) : st.v == null ? "–" : nf(st.v), yest ? "gestern" : "")], ["train", "Training", ring(o.train.min / o.train.goalMin, o.train.min, "Min / Woche")]];
  const old = D.last ? Math.round((Date.now() - Date.parse(D.last.at)) / 36e5) : null;
  M.innerHTML = `<header><h1>${own ? "Heute" : esc(D.name || "Vital")}</h1>${own ? `<button class="ic" id="set" aria-label="Einstellungen"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg></button>` : ""}</header>
  <div class="grid">${R.map(([k, n, g]) => `<button class="ring" style="--c:var(--${k})" data-v="${k}" aria-label="${n} öffnen">${g}<b>${n}</b></button>`).join("")}</div>
  <button class="card${o.tip.alert ? " alert" : ""}" data-v="tip"><span>Tipp des Tages</span><b>${esc(o.tip.t)}</b></button>
  <button class="card row" data-v="train"><div><span>${esc(o.plan.sub)}</span><b>${esc(o.plan.title)}</b></div>${o.plan.kind === "strength" ? `<i class="go"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></i>` : ""}</button>
  <p class="foot">${old == null ? "Noch keine Daten angekommen" : old < 1 ? "Gerade aktualisiert" : old < 24 ? `Vor ${old} Std aktualisiert` : `Vor ${Math.floor(old / 24)} ${old < 48 ? "Tag" : "Tagen"} aktualisiert`}</p>`;
  M.querySelectorAll("[data-v]").forEach(b => b.onclick = () => V[b.dataset.v]()); if (own) $("#set").onclick = settings;
}
let fig = null; const stop = () => { if (fig) { try { fig.dispose(); } catch (e) {} fig = null; } };
function sheet(h) { stop(); B.innerHTML = h; if (!S.open) S.showModal(); S.scrollTop = 0; }
$("#x").onclick = () => S.close(); S.onclose = stop; S.onclick = e => { if (e.target === S) S.close(); };
function bars(f, color, fmt, goal) {
  const h = D.o.hist, v = h.map(f), max = Math.max(goal || 0, ...v.map(x => x || 0)) * 1.08; if (v.filter(x => x != null).length < 2) return `<p class="sub">Der Verlauf erscheint ab zwei Tagen.</p>`;
  return `<svg class="chart" viewBox="0 0 336 150" role="img" aria-label="Verlauf der letzten 14 Tage, ${esc(h.map((x, i) => v[i] == null ? "" : `${wd(x.d)} ${fmt(v[i])}`).filter(Boolean).join(", "))}">${v.map((x, i) => (x == null ? "" : `<rect x="${i * 24 + 5}" y="${125 - 115 * x / max}" width="14" height="${115 * x / max}" rx="5" fill="var(--${color})" opacity="${i === 13 ? 1 : .55}"/>`) + (i % 2 ? `<text x="${i * 24 + 12}" y="144" text-anchor="middle">${wd(h[i].d)}</text>` : "")).join("")}${goal ? `<path d="M0 ${125 - 115 * goal / max}H336" stroke="var(--mut)" stroke-dasharray="3 5"/>` : ""}</svg>`;
}
const PH = [["deep", "Tief", 1], ["rem", "REM", .72], ["light", "Leicht", .4], ["awake", "Wach", .16]];
const phases = s => !s.stages ? `<p class="sub">Die Uhr hat keine Phasen geliefert.</p>` : `<div class="phase" aria-hidden="true">${PH.map(([k, , o]) => `<i style="flex:${Math.max(1, s[k])};background:var(--sleep);opacity:${o}"></i>`).join("")}</div><div class="list">${PH.map(([k, n, o]) => `<div class="li"><span><i class="dot" style="background:var(--sleep);opacity:${o}"></i>${n}</span><span>${dur(s[k])}</span></div>`).join("")}</div>`;
const V = {
  tip() { const t = D.o.tip; sheet(`<h2>${esc(t.t)}</h2><p>${esc(t.why)}</p><p class="sub">Die Tipps folgen festen Regeln aus deinen Werten. Sie ersetzen keinen Arzt.</p>`); },
  rec() { const r = D.o.rec, N = { pulse: ["Nachtpuls", x => `${nf(x.v)}, normal ${Math.round(x.base)}`], sleep: ["Schlafdauer", x => dur(x.v) + " Std"], stages: ["Tief und REM", x => x.v + " %"], rhythm: ["Schlafzeit", x => Math.abs(x.v) <= 30 ? "wie immer" : `${dur(Math.abs(x.v))} Std ${x.v > 0 ? "später" : "früher"}`] };
    sheet(`<h2>Erholung</h2>${r.score == null ? `<p>Es fehlt noch die letzte Nacht. Öffne kurz Garmin Connect.</p>` : `<div class="big" style="--c:var(--rec)">${r.score}</div><p class="sub">${word(r.score)}</p><h3>Daraus entsteht der Wert</h3><div class="list">${r.parts.map(x => `<div class="li"><span>${N[x.k][0]}</span><span>${N[x.k][1](x)}</span></div>`).join("")}</div>${D.o.sleep ? `<h3>Schlafphasen</h3>${phases(D.o.sleep)}` : ""}`}${r.learning ? `<p class="sub" style="margin-top:14px">Die App lernt noch deinen Normalpuls (${r.nights} von 5 Nächten). Bis dahin zählt nur dein Schlaf.</p>` : ""}<h3>14 Tage</h3>${bars(x => x.rec, "rec", x => x)}`); },
  sleep() { const s = D.o.sleep; sheet(`<h2>Schlaf</h2>${s ? `<div class="big" style="--c:var(--sleep)">${dur(s.min)}</div><p class="sub">${s.start} bis ${s.end} Uhr</p>${phases(s)}` : `<p>Die letzte Nacht ist noch nicht angekommen.</p>`}<h3>14 Nächte, Ziel 7:30</h3>${bars(x => x.sleep && x.sleep.min, "sleep", dur, 450)}`); },
  move() { const s = D.o.steps; sheet(`<h2>Schritte</h2><div class="big" style="--c:var(--move)">${s.v == null ? "–" : nf(s.v)}</div><p class="sub">Ziel heute ${nf(s.goal)}${s.y != null ? `, gestern ${nf(s.y)}` : ""}</p><h3>14 Tage</h3>${bars(x => x.steps, "move", nf, s.goal)}<p class="sub" style="margin-top:14px">Das Ziel liegt immer etwas über deinem Durchschnitt, höchstens bei 9.000.</p>`); },
  train() { const o = D.o, p = o.plan, own = D.role === "owner"; sheet(`<h2>${esc(p.title)}</h2><p>${esc(p.why)}</p>${p.kind === "strength" && own ? `<button class="btn" id="go">Training starten</button>` : ""}
    <h3>Diese Woche</h3><div class="list"><div class="li"><span>Bewegung</span><span>${o.train.min} von ${o.train.goalMin} Min</span></div><div class="li"><span>Kraft</span><span>${o.train.strength} von ${o.train.goalStrength}</span></div></div>
    ${own ? `<button class="btn two" id="add">Bewegung eintragen</button>` : ""}${o.sessions.length ? `<h3>Zuletzt</h3><div class="list">${o.sessions.slice(0, 8).map(x => `<div class="li"><span>${wd(x.d)}, ${KIND[x.kind] || "Training"}</span><span>${x.min} Min${own && x.src === "app" && x.d === o.day ? ` <button data-un="${esc(x.id)}" class="tick" style="min-height:44px;padding-left:10px">Löschen</button>` : ""}</span></div>`).join("")}</div>` : ""}`);
    if ($("#go")) $("#go").onclick = workout; if ($("#add")) $("#add").onclick = () => logForm("bike", 30); B.querySelectorAll("[data-un]").forEach(b => b.onclick = async () => { await api("unlog", { id: b.dataset.un }).catch(oops); await load(); V.train(); }); }
};
const oops = e => { let p = B.querySelector(".err"); if (!p) { p = document.createElement("p"); p.className = "err"; p.setAttribute("role", "alert"); (S.open ? B : M).append(p); } p.textContent = e.message; };
function logForm(kind, min) {
  let k = kind, m = min, f = "ok"; const str = kind === "strength", grp = (l, c, on) => l.map(([v, n]) => `<button type="button" data-${on}="${v}" aria-pressed="${v === c}">${n}</button>`).join("");
  const draw = () => { sheet(`<h2>${str ? "Wie war es?" : "Was hast du gemacht?"}</h2>${str ? "" : `<div class="pick">${grp([["bike", "Rad"], ["walk", "Gehen"], ["run", "Laufen"]], k, "k")}</div>`}<h3>Minuten</h3><div class="pick">${grp((str ? [10, 15, 20] : [20, 30, 45, 60, 90, 120]).map(x => [x, x]), m, "m")}</div>${str ? `<h3>Anstrengung</h3><div class="pick">${grp([["easy", "Leicht"], ["ok", "Passt"], ["hard", "Zu schwer"]], f, "f")}</div>` : ""}<button class="btn" id="save">Speichern</button>`);
    B.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { k = b.dataset.k; draw(); }); B.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { m = +b.dataset.m; draw(); }); B.querySelectorAll("[data-f]").forEach(b => b.onclick = () => { f = b.dataset.f; draw(); });
    $("#save").onclick = async e => { e.target.disabled = true; try { await api("log", { kind: k, min: m, ...(str ? { feel: f } : {}) }); await load(); S.close(); } catch (x) { e.target.disabled = false; oops(x); } }; };
  draw();
}
const CUE = { "Aufstehen vom Stuhl": "Vorn auf den Stuhl setzen, Füße hüftbreit. Ohne Schwung aufstehen, langsam wieder setzen.", "Liegestütze auf den Knien": "Körper von Knie bis Kopf gerade. Zu schwer? Hände auf die Tischkante.", "Brücke": "Rückenlage, Füße aufgestellt. Becken heben, oben kurz halten.", "Wadenheben": "An der Wand abstützen. Hoch auf die Zehen, langsam senken.", "Seitstütz auf den Knien": "Ellbogen unter der Schulter, Hüfte gerade nach vorn schieben. Weiteratmen.", "Stufe hochsteigen": "Eine feste Treppenstufe. Ganzen Fuß aufsetzen, mit dem oberen Bein drücken.", "Rudern mit Band": "Ellbogen nah am Körper nach hinten ziehen. Ohne Band: Wasserkasten oder Rucksack heben.", "Käfer": "Rückenlage, unterer Rücken bleibt am Boden. Arm und Gegenbein langsam strecken.", "Einbeinstand": "Neben einer Wand oder Stuhllehne stehen. Blick auf einen festen Punkt." };
let figs = null; const js = s => new Promise((a, b) => { const e = document.createElement("script"); e.src = s; e.onload = a; e.onerror = b; document.head.append(e); });
const loadFigs = () => figs || (figs = js("fig/three-r149.min.js").then(() => js("fig/fig3.js")).then(() => js("fig/ex3.js")).then(() => fetch("fig/body.json")).then(r => r.json()).then(m => { FIG3.setModel(m); for (const k in EX3.EX) EX3.EX[k].brace = false; }).catch(e => { figs = null; throw e; }));
function workout() {
  const p = D.o.strength; let i = -1;
  const step = () => { if (i >= p.list.length) return logForm("strength", 15); if (i < 0) sheet(`<h2>Aufwärmen</h2><p>2 Minuten: auf der Stelle gehen, Arme kreisen, Hüfte kreisen.</p><p class="sub">Zwischen den Sätzen etwa 1 Minute Pause. Hör bei Schmerz, Druck in der Brust oder Schwindel sofort auf.</p><button class="btn" id="n">Los</button>`);
    else { const x = p.list[i]; sheet(`<p class="sub">${i + 1} von ${p.list.length}</p><h2>${esc(x.name)}</h2>${x.fig ? `<div class="fig" id="f">Figur lädt</div>` : ""}<div class="big" style="--c:var(--train);font-size:40px;margin-top:14px">${esc(x.dose)}</div><p style="margin-top:8px">${esc(CUE[x.name])}</p><button class="btn" id="n">${i + 1 < p.list.length ? "Weiter" : "Geschafft"}</button>`);
      if (x.fig) { const at = i; loadFigs().then(() => { const el = $("#f"); if (!el || at !== i) return; el.textContent = ""; fig = EX3.make(el, x.fig, { w: el.clientWidth, h: 280, dark: matchMedia("(prefers-color-scheme: dark)").matches }); matchMedia("(prefers-reduced-motion: reduce)").matches ? fig.draw(1, 0) : fig.play(); }).catch(() => { const el = $("#f"); if (el) el.textContent = "Figur nicht verfügbar"; }); } }
    $("#n").onclick = () => { i++; step(); }; };
  step();
}
const Q = ["Druck oder Schmerz in der Brust, in Ruhe oder bei Anstrengung", "Schwindel oder Ohnmacht im letzten Jahr", "Herzkrankheit oder hoher Blutdruck festgestellt", "Ungewöhnliche Atemnot bei leichter Belastung", "Knochen oder Gelenkproblem, das bei Bewegung schlimmer wird", "Regelmäßig Medikamente für Herz, Blutdruck oder Zucker", "Ein Arzt hat dir von Sport abgeraten"];
const qs = a => `<div class="list">${Q.map((q, i) => `<label class="q"><input type="checkbox" data-q="${i}"${a && a[i] ? " checked" : ""}><span>${q}</span></label>`).join("")}</div>`, readQ = r => [...r.querySelectorAll("[data-q]")].map(x => x.checked);
const copy = async (t, b) => { try { await navigator.clipboard.writeText(t); b.textContent = "Kopiert"; } catch (e) { prompt("Kopieren:", t); } };
function settings() {
  const p = D.profile, any = p.answers.some(Boolean);
  sheet(`<h2>Einstellungen</h2><h3>Mitteilungen</h3><button class="btn" id="pu">${D.subs ? "Neu verbinden" : "Einschalten"}</button>
  <h3>Wer darf mitlesen?</h3><p>${D.sharing ? "Eine Person kann deine Werte lesen, aber nichts ändern." : "Zurzeit nur du."}</p><button class="btn ${D.sharing ? "two" : ""}" id="sh">${D.sharing ? "Mitlesen beenden" : "Link zum Mitlesen erstellen"}</button>
  <h3>Gesundheitsfragen</h3>${any ? `<div class="list"><label class="q"><input type="checkbox" id="doc"${p.doctor ? " checked" : ""}><span>Mein Arzt hat dem Training zugestimmt</span></label></div>` : `<p>Alles mit Nein beantwortet.</p>`}<button class="btn two" id="qa">Antworten ändern</button>
  <h3>Einrichtung</h3><div class="list"><button class="li" id="c1"><span>Adresse für den Kurzbefehl</span><span class="tick">Kopieren</span></button><button class="li" id="c2"><span>Mein Code für ein neues iPhone</span><span class="tick">Kopieren</span></button></div><p class="sub" style="margin-top:10px">Gib beides niemandem weiter.</p>
  <h3>Daten</h3><p>Deine Tageswerte liegen auf einem Server in der EU und werden nach 400 Tagen gelöscht.</p><button class="btn two" id="er" style="color:var(--train)!important">Alles löschen</button>`);
  $("#c1").onclick = e => copy(D.ingest, e.currentTarget.lastElementChild); $("#c2").onclick = e => copy(key, e.currentTarget.lastElementChild);
  $("#sh").onclick = async e => { const b = e.currentTarget; try { const r = await api("share", { on: !D.sharing }); await load(); settings(); if (r.link) { sheet(`<h2>Link zum Mitlesen</h2><p>Schick ihn nur an die eine Person. Du kannst das Mitlesen jederzeit beenden.</p><button class="btn" id="cl">Link kopieren</button>`); $("#cl").onclick = x => copy(r.link, x.currentTarget); } } catch (x) { oops(x); } };
  if ($("#doc")) $("#doc").onchange = e => api("doctor", { on: e.target.checked }).then(load).catch(oops);
  $("#qa").onclick = () => { sheet(`<h2>Trifft etwas zu?</h2>${qs(p.answers)}<button class="btn" id="sv">Speichern</button>`); $("#sv").onclick = () => api("answers", { answers: readQ(B) }).then(load).then(settings).catch(oops); };
  $("#pu").onclick = async e => { const b = e.currentTarget; try { if (!("PushManager" in window)) throw new Error("Öffne Vital über das Icon auf dem Home Bildschirm."); if (await Notification.requestPermission() !== "granted") throw new Error("Erlaube Mitteilungen in den iPhone Einstellungen unter Vital."); const r = await navigator.serviceWorker.ready, s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(D.vapid.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)) }); await api("subscribe", { subscription: s.toJSON() }); await load(); b.textContent = "Eingeschaltet"; } catch (x) { oops(x); } };
  $("#er").onclick = () => { sheet(`<h2>Alles löschen?</h2><p>Alle Werte, Trainings und Zugänge werden endgültig gelöscht.</p><input class="t" id="cf" aria-label="Zur Bestätigung LÖSCHEN eingeben" placeholder="LÖSCHEN eingeben" style="margin-top:16px"><button class="btn" id="ok">Endgültig löschen</button>`); $("#ok").onclick = () => api("erase", { confirm: $("#cf").value.trim() }).then(() => { ls.del("vital.key"); location.reload(); }).catch(oops); };
}
function start(msg) {
  const app = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  if (!app && /iPhone|iPad/.test(navigator.userAgent)) { M.innerHTML = `<h1>Vital</h1><p style="margin:14px 0">Leg die App zuerst auf deinen Home Bildschirm.</p><div class="list"><div class="li"><span>1. Unten auf Teilen tippen</span></div><div class="li"><span>2. „Zum Home Bildschirm“ wählen</span></div><div class="li"><span>3. Vital dort öffnen</span></div></div>`; return; }
  M.innerHTML = `<h1>Willkommen bei Vital</h1><p style="margin:14px 0 6px">Dein Schlaf, dein Puls und deine Bewegung auf einen Blick. Dazu ein Tipp am Tag.</p>
  <h3>Dein Vorname</h3><input class="t" id="nm" autocomplete="given-name" aria-label="Vorname"><h3>Trifft etwas davon auf dich zu?</h3>${qs()}
  <h3>Deine Daten</h3><div class="list"><label class="q"><input type="checkbox" id="co"><span>Ich möchte, dass Vital Schlaf, Puls, Schritte und Trainings aus Apple Health auf einem Server in der EU speichert. Ich kann alles jederzeit löschen.</span></label></div>
  <p class="sub" style="margin-top:12px">Vital stellt keine Diagnosen. Bei Beschwerden geh zum Arzt, bei Brustschmerz oder Atemnot ruf 112.</p><button class="btn" id="st" disabled>Loslegen</button><button class="btn two" id="hv">Ich habe schon einen Code</button><p class="err" role="alert">${esc(msg || "")}</p>`;
  $("#co").onchange = e => $("#st").disabled = !e.target.checked;
  $("#st").onclick = async () => { $("#st").disabled = true; try { const r = await api("setup", { name: $("#nm").value.trim(), answers: readQ(M), consent: true }); save(r.key); await load(); } catch (e) { $("#st").disabled = false; M.querySelector(".err").textContent = e.message; } };
  $("#hv").onclick = () => { M.innerHTML = `<h1>Dein Code</h1><input class="t" id="cd" style="margin-top:16px" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Code"><button class="btn" id="g">Verbinden</button><p class="err" role="alert"></p>`; $("#g").onclick = async () => { save(($("#cd").value.match(/[a-z0-9]{24}/) || [""])[0]); await load(true); }; };
}
const save = k => { key = k; ls.set("vital.key", k); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); };
async function load() {
  if (!key) return start();
  try { D = await api("state"); ls.set("vital.last", JSON.stringify(D.role === "owner" ? { ...D, ingest: null } : D)); home(); }
  catch (e) { if (e.status === 401) { key = null; ls.del("vital.key"); ls.del("vital.last"); return start(e.message); }
    try { D = JSON.parse(ls.get("vital.last")); } catch (x) {} if (D) { home(); M.querySelector(".foot").textContent = "Offline, letzter Stand"; } else M.innerHTML = `<h1>Vital</h1><p class="err" role="alert">${esc(e.message)}</p>`; }
}
const h = location.hash.match(/^#lesen=([a-z0-9]{24})$/); if (h) { save(h[1]); history.replaceState(null, "", location.pathname); }
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
document.addEventListener("visibilitychange", () => { if (!document.hidden && key && !S.open) load(); });
load();
