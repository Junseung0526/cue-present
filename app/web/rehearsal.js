// @ts-check
// 장별 시간 기록·리허설·발표 끝내기 요약(#105에서 app.js에서 나눔). 기록은 PC 메모리와 이 브라우저 localStorage에만
import { $, doc, download, hooks, toast } from "./state.js";
import { typicalTimes } from "./pace.js";
import { endRoom, sendState } from "./room.js";

// 연결은 대기만 한다. 첫 장부터 재려면 폰의 시작 또는 T키, 리허설은 즉시 시작한다.
let t0 = 0, at = 0, cp = 1, csvData = "";
/** @type {Record<number, number>} */ let rec = {};
const mmss = (/** @type {number} */ s) => String(Math.floor(Math.round(s) / 60)).padStart(2, "0") + ":" + String(Math.round(s) % 60).padStart(2, "0");
const lap = (/** @type {number} */ p) => { const n = Date.now(); if (t0) rec[cp] = (rec[cp] || 0) + n - at; at = n; cp = p; }; // 시작 전엔 장만 기억(훑어본 시간은 안 잼, #91)
let armed = false, run = 0;
/** @type {{ t0: number, at: number, rec: Record<number, number>, until: number } | undefined} */
let undo;
export const armRec = () => { armed = true; };
function startRec(page = doc.page) {
  t0 = at = Date.now(); cp = page; run++; armed = true;
}
// 기기 시계가 달라도 같은 경과 시간이 보이도록 PC에서 잰 밀리초만 보낸다. 0회는 시작 전이다.
/** @returns {[number, number, number]} */
export function clock() {
  const now = Date.now();
  const elapsed = Math.max(0, now - t0);
  return t0 ? [run, elapsed, Math.min(elapsed, Math.max(0, now - at))] : [0, 0, 0];
}
/** @param {import("../types/msg.js").Timer["action"]} action */
export function timer(action) {
  if (action === "start" && !t0) startRec();
  else if (action === "reset") {
    undo = { t0, at, rec, until: Date.now() + 6000 };
    rec = {}; startRec();
  } else if (action === "undo" && undo && undo.until >= Date.now()) {
    ({ t0, at, rec } = undo); undo = undefined; run++;
  }
  sendState();
}
export const turn = (/** @type {number} */ p) => {
  if (p === cp) return;
  undo = undefined;
  if (armed && !t0) startRec(p);
  else lap(p);
};
export const resetRec = () => { armed = false; undo = undefined; t0 = 0; rec = {}; cp = 1; doc.rh = null; };
$("eb").onclick = () => { const p = $("ed").querySelector("p"); p.dataset.i18n = doc.rh ? "edPRh" : "edP"; p.textContent = tr(p.dataset.i18n); $("ed").showModal(); };
$("edy").onclick = () => { $("ed").close(); finish(); };
// 리허설 기록(장별 목표·지난 기록)은 이 브라우저 localStorage에만 저장. 파일 내용은 저장 안 함
/** @typedef {{ goals?: number[], runs?: { at: number, secs: number[] }[] }} Store */
const localHistory = () => { try { return /** @type {Store} */ (JSON.parse(localStorage["cue-rh-" + doc.fp]) || {}); } catch { return /** @type {Store} */ ({}); } };
/** @type {Store | undefined} */
let imported;
const store = () => imported ?? localHistory();
export const historyForProject = store;

function refreshTiming() {
  const { runs = [], goals } = store();
  doc.timing = typicalTimes(runs, doc.pdf?.numPages || 0, goals);
}

/** @param {Store} [history] */
export function loadHistory(history) {
  imported = history ?? (doc.fp ? undefined : {});
  refreshTiming();
}

const save = (/** @type {Store} */ o) => {
  if (imported) { imported = o; return; }
  try { localStorage["cue-rh-" + doc.fp] = JSON.stringify(o); }
  catch { imported = o; toast(tr("storageFull")); }
};
$("rb").onclick = () => {
  const g = store().goals || [], f = document.createDocumentFragment();
  for (let i = 1; i <= (doc.pdf?.numPages ?? 0); i++) {
    const l = document.createElement("label"), x = document.createElement("input");
    x.type = "number"; x.min = "0"; x.step = "any"; x.value = g[i - 1] ? String(+(g[i - 1] / 60).toFixed(2)) : "";
    l.className = "gl"; l.append(tr("goal", { n: i }), x, tr("min")); f.append(l);
  }
  $("rdl").replaceChildren(f); $("rd").showModal();
};
$("rds").onclick = () => {
  const goals = [.../** @type {NodeListOf<HTMLInputElement>} */ ($("rdl").querySelectorAll("input"))].map((x) => Math.min(86400, Math.max(0, Math.round(+x.value * 60) || 0))); // 서버 허용 범위(0~24시간)로 맞춤(#87)
  save({ ...store(), goals }); doc.rh = { goals };
  undo = undefined; rec = {}; startRec(1);
  $("rd").close(); $("qr").style.display = "none"; document.body.classList.add("started"); hooks.show(1); sendState(); // 1장부터 다시 잼
};
setInterval(() => {
  if (!doc.rh) return;
  const d = (Date.now() - at) / 1000, g = doc.rh.goals[doc.page - 1];
  $("rh").textContent = tr("rhud", { n: doc.page, t: mmss(d) }) + (g ? " / " + mmss(g) : "");
  $("rh").className = g && d > g ? "over" : ""; $("rh").style.display = "block";
}, 500);
// 발표 끝내기: 방을 닫고 장별 시간 요약을 보여 줌. PC에서 끝낸 리허설은 기록만 저장하고 방·폰 연결은 유지(#91)
export function finish(fromPhone = false) {
  const rh = doc.rh, keep = !!rh && !fromPhone;
  lap(doc.page);
  const n = doc.pdf?.numPages ?? 0, secs = Array.from({ length: n }, (_, i) => rec[i + 1] > 0 ? Math.max(1, Math.round(rec[i + 1] / 1000)) : 0), sum = (/** @type {(number | undefined)[]} */ a) => a.reduce((/** @type {number} */ x, y) => x + (y || 0), 0);
  const st = store(), prev = rh && st.runs?.at(-1), goals = rh?.goals.some(Boolean) ? rh.goals : null;
  if (rh) { st.runs = [...(st.runs || []), { at: Date.now(), secs }].slice(-10); save(st); refreshTiming(); }
  // 부분 목표의 합을 전체 발표 시간과 비교하면 거짓 초과 경고가 생긴다.
  const totalGoal = goals?.length === n && goals.every(Boolean) ? sum(goals) : undefined;
  const diff = (/** @type {number} */ v, /** @type {number | undefined} */ g) => (g ? (v > g ? "+" : v < g ? "-" : "") + mmss(Math.abs(v - g)) : "-");
  const head = [tr("hSlide"), tr("hTime"), ...(goals ? [tr("hGoal"), tr("hDiff")] : []), ...(prev ? [tr("hPrev")] : [])];
  const line = (/** @type {string} */ label, /** @type {number} */ v, /** @type {number | undefined} */ g, /** @type {number | undefined} */ pv) => [label, mmss(v), ...(goals ? [g ? mmss(g) : "-", diff(v, g)] : []), ...(prev ? [pv === undefined ? "-" : mmss(pv)] : [])];
  const rows = [...secs.map((v, i) => line(tr("slideN", { n: i + 1 }), v, goals?.[i], prev ? prev.secs[i] : undefined)), line(tr("total"), sum(secs), totalGoal, prev ? sum(prev.secs) : undefined)];
  const t = $("sdt2"); t.replaceChildren();
  for (const [r, tag] of /** @type {[string[], string][]} */ ([[head, "th"], ...rows.map((r) => [r, "td"])])) {
    const rw = t.insertRow(); r.forEach((c, i) => { const d = document.createElement(tag); d.textContent = c; d.className = (i ? "num " : "") + (/^\+/.test(c) ? "over" : ""); rw.append(d); });
  }
  $("sds").textContent = tr("totalTime", { t: mmss(sum(secs)) }) + (rh ? tr("runN", { n: st.runs?.length }) : "") + (sum(secs) ? "" : tr("noRec"));
  csvData = "\ufeff" + [[tr("cSlide"), tr("cTime"), ...(goals ? [tr("cGoal")] : []), ...(prev ? [tr("cPrev")] : [])],
    ...secs.map((v, i) => [i + 1, v, ...(goals ? [goals[i] || ""] : []), ...(prev ? [prev.secs[i] ?? ""] : [])]),
    [tr("total"), sum(secs), ...(goals ? [totalGoal ?? ""] : []), ...(prev ? [sum(prev.secs)] : [])]].map((r) => r.join(",")).join("\r\n");
  doc.rh = null; $("rh").style.display = "none"; $("qr").style.display = "none";
  if (keep) { resetRec(); cp = doc.page; armRec(); sendState(); }
  else endRoom();
  $("sd").showModal();
}
$("csv").onclick = () => download(csvData, "text/csv", tr("csvName"));
