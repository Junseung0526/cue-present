// @ts-check
// 방·WebSocket·재연결·QR/코드·폰 짝짓기와 허용 대화상자(#105에서 app.js에서 나눔)
/** @import { FromScreen, ToScreen } from "../types/msg.js" */
import { rehearsalPace } from "./pace.js";
import { $, demo, doc, hooks, nextStart, sgf, toast } from "./state.js";

/** 방 연결. ws가 없거나 방을 닫으면 null @type {{ ws: WebSocket | null, room: string | null, screen: string, remote: string, exp: number }} */
export const net = { ws: null, room: null, screen: "", remote: "", exp: 0 };
/** @type {ReturnType<typeof setTimeout> | undefined} */ let rt;
let last = 0, repairing = false, everPaired = false, swap = false; // repairing: QR 다시 보기 창이 열려 기존 폰을 유지하는 중

export const send = (/** @type {FromScreen} */ m) => net.ws?.readyState === 1 && net.ws.send(JSON.stringify(m));
export function sendState() {
  const { pdf, page, session, minutes, timing } = doc;
  if (doc.rendering || !pdf) return;
  send({
    t: "state", page, total: pdf.numPages, black: doc.black,
    session: session || undefined, minutes, clock: hooks.clock(), pace: rehearsalPace(timing, page, pdf.numPages),
    goal: doc.rh?.goals[page - 1] || undefined, sg: sgf(),
    nx: nextStart(page) <= pdf.numPages ? nextStart(page) : undefined, ...doc.cur
  });
}

let probeId = 0;
/** @type {Map<number, () => void>} */
const pending = new Map();
/** PC → 중계 → 폰 → 중계 → PC 왕복 시간(ms). @returns {Promise<number | null>} */
export async function probePhone() {
  const ws = net.ws;
  if (!peerOn || ws?.readyState !== 1) return null;
  const id = probeId = probeId % 100000 + 1;
  const start = performance.now();
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      pending.delete(id);
      resolve(null);
    }, 2500);
    pending.set(id, () => {
      pending.delete(id);
      clearTimeout(timeout);
      resolve(net.ws === ws ? Math.round(performance.now() - start) : null);
    });
    send({ t: "probe", id });
  });
}

const warn = (/** @type {string} */ k) => { $("warn").dataset.k = k; $("warn").textContent = tr(k); $("warn").style.display = "block"; };
const live = () => net.room && net.exp * 1000 - Date.now() > 600000; // 10분 넘게 남은 방만 QR로 보여 줌(#84)
function connect() {
  clearTimeout(rt);
  if (!net.room) return;
  const prev = net.ws;
  if (prev) { prev.onmessage = prev.onopen = prev.onclose = null; prev.close(); }
  const ws = net.ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/rooms/${net.room}/ws?role=screen&token=${net.screen}&exp=${net.exp}`);
  ws.onopen = () => { last = Date.now(); $("warn").style.display = "none"; sendState(); };
  ws.onclose = (e) => {
    if (e.code === 4009) return warn("warnOther"); // 재연결하면 서로 뺏으므로 중단
    if (e.code === 4010) { delete sessionStorage.room; return makeRoom(); } // 끝낸 방을 다시 쓰려 함: 새 방
    if (net.exp * 1000 <= Date.now()) return warn("warnExp"); // 만료된 방은 다시 붙어도 401뿐
    warn("warnOff"); rt = setTimeout(connect, 1500); };
  ws.onmessage = (e) => {
    last = Date.now();
    if (e.data === "pong") return;
    const m = /** @type {ToScreen} */ (JSON.parse(e.data));
    if (m.t === "probe") return pending.get(m.id)?.();
    if (m.t === "timer") {
      if (m.session === doc.session) hooks.timer(m.action);
      return;
    }
    if (m.t === "duration") {
      if (m.session === doc.session && doc.minutes !== m.minutes) {
        doc.minutes = m.minutes;
        window.dispatchEvent(new Event("cue-minutes"));
        sendState();
      }
      return;
    }
    if (m.t === "next") hooks.show(doc.target + 1, "next");
    else if (m.t === "prev") hooks.show(doc.target - 1, "prev");
    else if (m.t === "go") hooks.show(m.page);
    else if (m.t === "black") hooks.setBlack(m.on);
    else if (m.t === "thumbs") hooks.sendThumbs(m);
    else if (m.t === "ptr") hooks.onPtr(m);
    else if (m.t === "peer") onPeer(m.on);
    else if (m.t === "paired") { // 새 폰이 짝을 넘겨받음(QR 다시 보기 또는 폰의 넘겨주기). 첫 짝짓기는 알리지 않음
      if (repairing) { repairing = false; qrMode(false); $("qr").style.display = "none"; }
      drawQr(); // 쓴 h는 무효라 기본 QR로
      if (swap) toast(tr("swapped"));
    }
    else if (m.t === "repair") drawQr(m.h); // 서버가 넘겨받기 창의 새 1회용 h를 줌(새 폰이 쓰면 바로 다시 줌)
    else if (m.t === "ask") onAsk(m.on, m.id); // 새 폰 허용 확인(#100)
    else if (m.t === "end") hooks.finish(true); // 폰에서 확인을 거쳐 보낸 끝내기(폰 안내대로 연결을 닫음)
    else if (m.t === "ai") hooks.aiReq(); // 폰에서 동의를 받고 보낸 AI 대본 요청(#73)
  };
}
addEventListener("online", () => {
  if (net.room && net.ws?.readyState === 3 && $("warn").dataset.k === "warnOff" && net.exp * 1000 > Date.now()) connect();
});
// 20초마다 ping, 45초 무응답이면 끊고 재연결
setInterval(() => {
  const ws = net.ws;
  if (ws?.readyState !== 1) return;
  if (Date.now() - last > 45000) { ws.onclose = null; ws.close(); $("warn").style.display = "block"; return connect(); }
  ws.send("ping");
}, 20000);

let roomGen = 0; // 파일을 연달아 열면 마지막 요청의 방만 쓴다(#48)
export async function makeRoom() {
  const g = ++roomGen;
  repairing = false; qrMode(false);
  $("qr").style.display = "none"; $("rerr").style.display = "none"; // 새 방이 준비되기 전 옛 QR을 찍지 않게
  /** @type {any} */ let j; try { j = JSON.parse(sessionStorage.room); } catch {}
  // 같은 탭(새로고침·다른 PDF)은 아직 살아 있는 방을 그대로 써서 폰이 이어지게 함(#86)
  if (!(j?.exp * 1000 - Date.now() > 600000)) try {
    const r = await fetch("/rooms" + (demo ? "?src=sample" : sessionStorage.triedSample ? "?src=after_sample" : ""), { method: "POST" });
    if (!r.ok) throw new Error("room create failed " + r.status);
    j = await r.json();
    if (g !== roomGen) return;
    try { sessionStorage.room = JSON.stringify(j); } catch {}
  } catch (e) { if (g === roomGen) $("rerr").style.display = "block"; return; }
  const ws = net.ws, same = j.room === net.room && !!ws && ws.readyState <= 1;
  if (ws && !same) { // 다른 방으로 바꿀 땐 옛 방을 닫아 폰이 버려진 방에서 기다리지 않게
    if (ws.readyState === 1) ws.send('{"t":"end"}');
    ws.onopen = ws.onmessage = ws.onclose = null; ws.close(); clearTimeout(offT);
    peerOn = everPaired = false; $("peer").className = ""; $("peers").textContent = tr("peerOff");
  }
  ({ room: net.room, screen: net.screen, remote: net.remote, exp: net.exp } = j);
  drawQr();
  if (!peerOn) $("qr").style.display = "block"; // 같은 방에 폰이 붙어 있으면 새 PDF만 보냄
  if (same && peerOn) hooks.armRec();
  if (!same) connect(); getCode();
}
// 방을 닫고 폰 연결 표시를 끔(발표 끝내기)
export function endRoom() {
  const ws = net.ws;
  if (ws) { clearTimeout(rt); if (ws.readyState === 1) ws.send('{"t":"end"}'); ws.onopen = ws.onmessage = ws.onclose = null; ws.close(); net.ws = null; clearTimeout(offT); }
  net.room = null; delete sessionStorage.room;
  peerOn = false; $("peer").className = ""; $("peers").textContent = tr("peerOff");
}
// h: 넘겨받기 창의 1회용 코드(#100). 있으면 그 QR로만 새 폰이 붙을 수 있음
function drawQr(h = "") {
  const url = `${location.origin}/remote.html#room=${net.room}&t=${net.remote}&exp=${net.exp}&lang=${lang()}${h && "&h=" + h}`; // 폰도 PC와 같은 언어로
  const qr = qrcode(0, "M"); qr.addData(url); qr.make();
  $("qrimg").src = qr.createDataURL(6); $("copy").dataset.url = url;
}
// QR 옆 6자리 코드(#31). 만료되면 QR이 떠 있는 동안 새로 받는다. 실패하면 코드 줄만 숨김
/** @type {ReturnType<typeof setTimeout> | undefined} */ let codeT;
async function getCode() {
  clearTimeout(codeT); $("codew").hidden = true;
  const g = roomGen;
  try {
    const r = await fetch("/codes", { method: "POST", body: JSON.stringify({ room: net.room, exp: net.exp, token: net.screen }) });
    if (!r.ok || g !== roomGen) return;
    const { code, ms } = await r.json();
    $("code").textContent = code.slice(0, 3) + " " + code.slice(3); $("codeu").textContent = location.host + "/remote"; $("codew").hidden = false;
    codeT = setTimeout(() => $("qr").style.display === "block" && getCode(), Math.max(ms, 1000));
  } catch {}
}
// 폰 연결 표시: 연결 5초 안내 + 초록 점. 끊김은 2.5초 안에 다시 붙으면 표시하지 않음
let peerOn = false;
/** @type {ReturnType<typeof setTimeout> | undefined} */ let offT;
function onPeer(/** @type {boolean} */ on) {
  clearTimeout(offT);
  if (on) {
    const first = !everPaired; swap = everPaired; peerOn = everPaired = true; if (!repairing) $("qr").style.display = "none"; document.body.classList.add("started"); hooks.armRec();
    $("peer").className = "on"; $("peers").textContent = tr("peerOn"); sendState();
    // 안내는 첫 연결에만(청중 화면에 재연결마다 뜨지 않게, #90). 다시 붙으면 끊김 알림만 치움
    // 장 수 안 맞는 대본이면 AI 나누기 제안을 붙이고 오래 보임(여는 순간 뜬 제안은 이 알림이 덮음)
    if (first) { const t = tr("toastOn", { k: /Mac/.test(navigator.platform) ? "⌃⌘F" : "F11" }); toast(t, false, 20000); if (!hooks.matchAsk()) toast(t); } else if ($("toast").className === "off") $("toast").style.display = "none";
  } else if (peerOn) offT = setTimeout(() => {
    peerOn = false; $("peer").className = ""; $("peers").textContent = tr("peerOff");
    if ($("qr").style.display !== "block") toast(tr("toastOff"), true);
  }, 2500);
}
const qrMode = (/** @type {boolean} */ on) => { // 바꾸기 모드: 새 폰이 찍기 전까지 지금 폰 유지
  $("qrt").textContent = tr(on ? "qrtNew" : "qrt");
  $("qrd").textContent = tr(on ? "qrdNew" : "qrd");
  $("qrclose").textContent = tr(on ? "qrcloseKeep" : "qrclose");
};
$("qrclose").onclick = () => {
  if (repairing) { repairing = false; qrMode(false); if (net.ws?.readyState === 1) net.ws.send('{"t":"repair","off":true}'); }
  $("qr").style.display = "none"; document.body.classList.add("started"); hooks.armRec(); };
$("rretry").onclick = makeRoom;
// 새 폰 허용 확인(#100)
let askId = "";
function onAsk(/** @type {boolean} */ on, /** @type {string} */ id) {
  if (on) { askId = id; $("qr").style.display = "none"; if (!$("ad").open) $("ad").showModal(); }
  else if (id === askId) answered();
}
const answered = () => { askId = ""; $("ad").close(); if (repairing) $("qr").style.display = "block"; };
const answer = (/** @type {boolean} */ ok) => { if (askId) send({ t: "ask", ok, id: askId }); answered(); };
$("ady").onclick = () => answer(true); $("adn").onclick = () => answer(false);
$("ad").oncancel = (/** @type {Event} */ e) => { e.preventDefault(); answer(false); }; // Esc는 거부
$("rclose").onclick = () => { $("rerr").style.display = "none"; document.body.classList.add("started"); hooks.armRec(); };
$("copy").onclick = async () => { try { await navigator.clipboard.writeText($("copy").dataset.url); $("copy").textContent = tr("copied"); setTimeout(() => ($("copy").textContent = tr("copy")), 2000); } catch { $("copy").textContent = tr("copyFail"); } };
$("qrbtn").onclick = () => { // 짝짓기 해제 후 QR 표시. 방이 없으면(생성 실패) 다시 만든다
  if (!live()) return makeRoom(); // 방이 없거나 만료(임박)면 새로 만든다
  if (net.ws?.readyState === 1) net.ws.send('{"t":"repair"}');
  if (everPaired) { repairing = true; qrMode(true); }
  drawQr(); // 예전 h는 버림. 서버 답(repair)이 오면 새 h로 다시 그림
  $("qr").style.display = "block"; getCode();
};
addEventListener("beforeunload", (e) => { if (net.room) { e.preventDefault(); e.returnValue = ""; } });
addEventListener("langchange", () => {
  $("peers").textContent = tr(peerOn ? "peerOn" : "peerOff"); qrMode(repairing); $("copy").textContent = tr("copy"); $("warn").textContent = tr($("warn").dataset.k || "warnOff");
});
