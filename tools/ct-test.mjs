// node tools/ct-test.mjs <events.json> <tasks.json>  (real ChurchTools events + real tasks doc, no network)
import fs from "fs"; import vm from "vm";
const [evF, tkF] = process.argv.slice(2);
const events = JSON.parse(fs.readFileSync(evF, "utf8")).events;
const ctx = {console, structuredClone, Date, Math, JSON, document:{addEventListener(){}}, setTimeout};
vm.createContext(ctx);
vm.runInContext(`
const pad = n => String(n).padStart(2,"0");
const dateKey = d => \`\${d.getFullYear()}-\${pad(d.getMonth()+1)}-\${pad(d.getDate())}\`;
const fromKey = k => { const [y,m,d] = k.split("-").map(Number); return new Date(y,m-1,d); };
const addDays = (d,n) => { const x = new Date(d); x.setDate(x.getDate()+n); return x; };
const uid = () => Math.random().toString(36).slice(2,9);
const CAL_SERVER = "Google Calendar";
function parsePayload(p){ return Array.isArray(p) ? p : (p.events||[]); }
let TODAY = "2026-12-10"; const todayK = () => TODAY;
let tasksDoc = null, saved = 0, top3 = 0, calls = [];
function newTask(p){ return {id:uid(), title:"", area:null, sub:null, due:null, prio:"normal", next:"", stages:[], done:false, created:todayK(), today:null, rec:null, tpl:null, review:false, shared:false, spent:0, ...p}; }
function stagesFromTpl(id){ const tp = tasksDoc.templates.find(x=>x.id===id); return tp ? tp.stages.map(([n,est])=>({id:uid(), n, est, done:false, spent:0})) : []; }
function autoTop3(){ top3++; } function renderTasksEverywhere(){} async function saveTasks(){ saved++; }
let EVENTS = []; const mcp = { async callTool(s, t, input){ calls.push(input); return {payload:{events:EVENTS}}; } };
` + fs.readFileSync(new URL("../js/app-15.js", import.meta.url), "utf8") + `
globalThis.T = {ctPlan, ctSync, set:(k,v)=>{ if(k==="today") TODAY=v; if(k==="ev") EVENTS=v; if(k==="doc") tasksDoc=v; }, get:()=>({tasksDoc, saved, calls})};`, ctx);
const T = ctx.T; let fail = 0; const ok = (c, m) => { console.log((c?"OK  ":"FAIL")+" "+m); if(!c) fail++; };
// Dates of the real events are Berlin; run with TZ=Europe/Berlin
const doc = JSON.parse(fs.readFileSync(tkF, "utf8")); const n0 = doc.tasks.length;
T.set("doc", doc); T.set("ev", events);
// 1) today 10.12.: only the sermon on Sun 13.12.
let r = await T.ctSync(true); let d = T.get().tasksDoc; let neu = d.tasks.slice(n0);
ok(r && neu.length===1, "10.12.: one new task"); neu.forEach(t=>console.log("   ", t.title, "|", t.due, t.prio, t.area, t.sub, t.stages.length+" stages", "|", t.next));
ok(neu[0]?.title==="Predigt vorbereiten: Gottesdienst So 13.12." && neu[0].due==="2026-12-12" && neu[0].prio==="high" && neu[0].tpl==="sermon" && neu[0].stages.length===5 && neu[0].src==="ChurchTools" && neu[0].ctKey==="ct:predigt:2026-12-13", "sermon task fields");
ok(T.get().calls[0].calendarId.startsWith("c484j807"), "reads the ChurchTools calendar");
// 2) second run: nothing new
r = await T.ctSync(true); ok(!r && T.get().tasksDoc.tasks.length===n0+1, "second run creates nothing");
// 3) Oti deletes the task: never comes back
d.tasks = d.tasks.filter(t=>!t.ctKey); r = await T.ctSync(true); ok(!r && !d.tasks.some(t=>t.ctKey), "deleted task is not recreated");
// 4) 17.12.: Heiligabend, two Lobpreisleitung events -> one task with both times, 9.12. in the past ignored
T.set("today","2026-12-17"); const n1 = d.tasks.length; r = await T.ctSync(true); neu = T.get().tasksDoc.tasks.slice(n1);
neu.forEach(t=>console.log("   ", t.title, "|", t.due, t.prio, t.area, t.sub, t.stages.length+" stages", "|", t.next));
ok(neu.length===1 && neu[0].title==="Lobpreisleitung vorbereiten: Heiligabend Gottesdienst Do 24.12." && /15:30 und 17:30/.test(neu[0].next) && neu[0].due==="2026-12-23" && neu[0].stages.length===5, "Heiligabend: one worship task, both times");
ok(T.get().tasksDoc.templates.some(t=>t.id==="worship"), "worship template added");
// 5) E Gitarre / MD / ILD never create tasks
ok(!T.get().tasksDoc.tasks.some(t=>/gitarre|MD|ILD/.test(t.title) && t.ctKey), "other duties ignored");
// 6) youth sermon goes to Ignite
const yt = T.ctPlan([{summary:"Predigt (Jugend)", description:"Predigt (Jugend) bei Jugend.", start:{dateTime:"2026-12-18T19:00:00+01:00"}}], [], "2026-12-17");
ok(yt[0]?.area==="ignite" && yt[0].due==="2026-12-17", "youth sermon -> Ignite, due not before today");
process.exit(fail?1:0);
