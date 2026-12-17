// @ts-check
/** @import { AiStatus, FromScreen, ToScreen } from "../types/msg.js" */
import * as pdfjs from "./vendor/pdf.min.mjs";
import { docxText, groups, isNotePdf, ocrClean, pdfNotes, pptxNotes, render, scriptNotes, thumb } from "./notes.js";
import { deckUrl, webDeck } from "./web-deck.js";
pdfjs.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.mjs";
/** @type {(id: string) => any} */ // 요소 종류가 제각각이라 any
const $ = (id) => document.getElementById(id);
let pdf, page = 1, target = 1, ws, room, screen, remote, exp, rendering = false, rt, last = 0;
let grp = null, notePdf = false, pptx = null, black = false, cur = {};
/** @type {string[] | null} */ let aiNotes = null; // AI 대본(장 순서). 이 브라우저 localStorage("cue-ai-"+fp)에만 두고, 노트가 없는 장에만 씀(#82)
/** @type {number[]} */ let aiMiss = []; // 지난번에 못 만든 장 번호(#82)
let repairing = false, everPaired = false, swap = false; // repairing: QR 다시 보기 창이 열려 기존 폰을 유지하는 중
let t0 = 0, at = 0, cp = 1, rec = {}, rh = null, fp = "", csvData = ""; // 장별 시간 기록(PC 메모리만). rh = 리허설 {goals: 장별 목표 초}
// 화면 오류 이름만 익명 수집(#59). 메시지·스택·URL은 보내지 않음. 같은 이름은 탭 세션당 한 번
const report = (x) => { const n = typeof x?.name === "string" ? x.name : "other"; if (sessionStorage["err_" + n]) return; sessionStorage["err_" + n] = 1; fetch("/err", { method: "POST", body: JSON.stringify({ n, at: "pc" }), keepalive: true }).catch(() => {}); };
addEventListener("error", (e) => report(e.error)); addEventListener("unhandledrejection", (e) => report(e.reason));
// PDF가 아직 없으면 화면 가운데(첫 화면)에, 이미 열린 뒤엔 툴바에 사람 말로 알림
const err = (e, msg) => {
  if (pdf) return ($("info").textContent = tr("errPre") + e.message);
  $("msg").className = ""; $("msg").textContent = msg || tr("readFail"); $("msg").style.display = "block";
};

async function open(src, notes) {
  pdf = src.doc || await pdfjs.getDocument({ isEvalSupported: false, ...src }).promise; // src.doc: PPTX 어댑터(#96)
  pptx = notes || null; aiNotes = null; ocrTxt.clear();
  tcache.clear(); grp = null; titles = {}; outline = null; t0 = 0; rec = {}; cp = 1; rh = null; $("rh").style.display = "none"; fp = pdf.fingerprints?.[0] || ""; aiNotes = aiLoad(); aiMiss = [];
  notePdf = $("npm").checked = !pdf.noNote && await isNotePdf(pdf); // 자동 감지, 체크박스로 수동 변경
  $("msg").style.display = "none";
  document.body.classList.add("has-pdf"); $("qrw").hidden = false; poke();
  await show(1); calcGroups();
  if (pptx && pptx.length !== pdf.numPages) { toast(tr("mismatch", { a: pptx.length, b: pdf.numPages }), false, 9000); $("toast").className = "warn"; }
  await makeRoom(); // PDF를 열면 방과 QR을 바로 만든다
}
// 단계 묶음(#37): 백그라운드로 한 번 계산. 끝나면 현재 장 다시 그려 다음 묶음 썸네일을 반영
async function calcGroups() {
  const d = pdf, np = notePdf;
  try { const g = await groups(d, np); if (d === pdf && np === notePdf) { grp = g; show(target); } } catch {}
}
const nextStart = (p) => (grp ? grp.find((s) => s > p) ?? pdf.numPages + 1 : p + 1); // 다음 묶음의 첫 장(묶음이 없으면 다음 장)
/** @returns {[number, number] | undefined} */
const sgf = () => grp && grp.length > 1 && grp.length < pdf.numPages && grp.length <= 1000 ? [grp.filter((s) => s <= page).length, grp.length] : undefined;
// PDF 안 http(s) 링크를 canvas 위에 투명 링크로 얹음(#37). 노트 PDF는 위쪽 절반만
function showLinks(a, vp, w, h) {
  const r = $("c").getBoundingClientRect(), out = [];
  for (const an of a) {
    let u; try { u = new URL(an.url); } catch { continue; }
    if (an.subtype !== "Link" || !/^https?:$/.test(u.protocol)) continue;
    const [x1, y1, x2, y2] = [...vp.convertToViewportPoint(an.rect[0], an.rect[1]), ...vp.convertToViewportPoint(an.rect[2], an.rect[3])].map((v) => v / devicePixelRatio); // 6.x에서 convertToViewportRectangle 삭제됨
    if (Math.max(y1, y2) > h / devicePixelRatio + 1) continue;
    const e = document.createElement("a");
    e.href = u.href; e.target = "_blank"; e.rel = "noopener noreferrer"; e.setAttribute("aria-label", tr("linkOpen", { h: u.hostname }));
    Object.assign(e.style, { left: r.left + Math.min(x1, x2) + "px", top: r.top + Math.min(y1, y2) + "px", width: Math.abs(x2 - x1) + "px", height: Math.abs(y2 - y1) + "px" });
    out.push(e);
  }
  $("links").replaceChildren(...out);
}
// 다음 장 제목: PDF 목차 → 그 장에서 가장 큰 글씨의 첫 줄. 장마다 한 번만 구해 캐시
let titles = {}, outline = null;
async function chTitle(n) {
  if (n > pdf.numPages) return undefined;
  if (!(n in titles)) titles[n] = await (async () => {
    try {
      if (!outline) {
        outline = {};
        const walk = async (items) => { for (const it of items) {
          try { let d = it.dest; if (typeof d === "string") d = await pdf.getDestination(d); if (Array.isArray(d)) outline[(typeof d[0] === "object" ? await pdf.getPageIndex(d[0]) : d[0]) + 1] ??= it.title; } catch {}
          await walk(it.items || []);
        } };
        await walk((await pdf.getOutline()) || []);
      }
      if (outline[n]?.trim()) return outline[n].trim().slice(0, 80);
      const p = await pdf.getPage(n), mid = notePdf ? (p.view[1] + p.view[3]) / 2 : -Infinity; // 노트 PDF는 위쪽 절반이 슬라이드
      const its = (await p.getTextContent()).items.filter((i) => i.str.trim() && i.transform[5] >= mid), sz = (i) => Math.hypot(i.transform[2], i.transform[3]);
      if (!its.length) return undefined;
      const big = Math.max(...its.map(sz)), f = its.find((i) => sz(i) >= big - 0.5);
      return its.filter((i) => sz(i) >= big - 0.5 && Math.abs(i.transform[5] - f.transform[5]) < 2).map((i) => i.str).join("").replace(/\s+/g, " ").trim().slice(0, 80) || undefined;
    } catch { return undefined; }
  })();
  return titles[n];
}
async function show(n) {
  if (deck) return deck.go(n); // 웹 슬라이드(#97): 장이 바뀌면 onDeck이 받음
  if (!pdf) return;
  target = Math.min(Math.max(1, n), pdf.numPages);
  if (rendering) return; // 렌더 중 요청은 target만 갱신, 끝나면 루프가 이어서 처리
  rendering = true;
  try {
    do {
      page = target;
      if (page !== cp) lap(page);
      const p = await pdf.getPage(page);
      const base = p.getViewport({ scale: 1 });
      const scale = Math.min(innerWidth / base.width, innerHeight / (notePdf ? base.height / 2 : base.height)) * devicePixelRatio;
      const vp = p.getViewport({ scale });
      const h = notePdf ? vp.height / 2 : vp.height; // 노트 페이지는 위쪽 절반만 표시
      const c = $("c"); c.width = vp.width; c.height = h;
      c.style.width = vp.width / devicePixelRatio + "px"; c.style.height = h / devicePixelRatio + "px";
      await p.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
      try { showLinks(await p.getAnnotations({ intent: "display" }), vp, vp.width, h); } catch { $("links").replaceChildren(); }
      $("info").textContent = `${page} / ${pdf.numPages}`;
      const nt = pptx ? pptx[page - 1] || "" : notePdf ? await pdfNotes(p) : undefined;
      curNt = nt; cur = { notes: mix(nt, page - 1), thumb: await thumbC(nextStart(page)), title: await chTitle(nextStart(page)) };
    } while (page !== target);
  } catch (e) { err(e); } finally { rendering = false; }
  sendState();
  if (nextStart(page) < pdf.numPages) thumbC(nextStart(nextStart(page))).catch(() => {}); // 다음 넘김에 쓸 미리보기를 미리 만들어 둠(#102)
}
// 원래 노트가 없으면 AI 대본을 표시를 붙여 씀
const mix = (/** @type {string | undefined} */ nt, /** @type {number} */ i) => (nt || (aiNotes?.[i] ? tr("aiMark") + aiNotes[i] : nt))?.slice(0, 8000);
let curNt; const aiRefresh = () => { cur.notes = mix(curNt, page - 1); sendState(); }; // 대본을 고치면 다시 그리지 않고 노트만 폰에 보냄
const sendState = () => !rendering && ws?.readyState === 1 && pdf && ws.send(JSON.stringify(/** @satisfies {FromScreen} */ ({ t: "state", page, total: pdf.numPages, black, goal: rh?.goals[page - 1] || undefined, sg: sgf(), nx: nextStart(page) <= pdf.numPages ? nextStart(page) : undefined, ...cur })));
// 폰이 요청한 장들의 썸네일(#33): 메인 렌더가 끝난 뒤 차례로 만들어 보냄. 합계 65,000자에서 자르고 빠진 장은 폰이 다시 요청
const tcache = new Map(); let tq = Promise.resolve();
// 썸네일은 문서·노트 모드·폭별로 한 번만 그림(#102). 오래된 것부터 버려 메모리 상한
const thumbC = async (/** @type {number} */ n, w = 320) => {
  const k = `${+notePdf}:${w}:${n}`;
  if (tcache.has(k)) return tcache.get(k);
  const d = pdf, img = await thumb(d, n, notePdf, w);
  if (d === pdf) { tcache.set(k, img); if (tcache.size > 400) tcache.delete(tcache.keys().next().value); } // 그리는 사이 다른 파일을 열었으면 캐시에 넣지 않음
  return img;
};
const sendThumbs = (m) => (tq = tq.then(async () => {
  while (rendering) await new Promise((r) => setTimeout(r, 50));
  if (!pdf || ws?.readyState !== 1) return;
  const w = m.big ? 320 : 160, list = []; let len = 0;
  for (let n = m.from; n < m.from + m.n && n <= pdf.numPages; n++) {
    const img = await thumbC(n, w);
    if (!img) continue;
    if (len + img.length > 65000) break;
    len += img.length; list.push({ page: n, img });
  }
  if (list.length) ws.send(JSON.stringify(/** @satisfies {FromScreen} */ ({ t: "thumbs", list })));
}).catch(() => {}));
// 폰 레이저 포인터(#35, 효과 #68): 좌표는 canvas 기준 0~1. s = dot(점)·spot(스포트라이트)·trail(잔상). 2초 동안 소식이 없으면(끄기를 잃어도) 숨김
let ptrT, lift = true, raf = 0;
const trail = []; // 잔상: 최근 0.6초의 점들
function drawTrail() {
  raf = 0;
  const cv = $("trail"), g = cv.getContext("2d"), now = performance.now();
  if (cv.width !== innerWidth || cv.height !== innerHeight) { cv.width = innerWidth; cv.height = innerHeight; }
  while (trail.length && now - trail[0].t > 600) trail.shift();
  g.clearRect(0, 0, cv.width, cv.height); g.lineWidth = 6; g.lineCap = g.lineJoin = "round";
  for (let i = 1; i < trail.length; i++) {
    const p = trail[i - 1], q = trail[i]; if (q.brk) continue;
    g.strokeStyle = `rgba(225,29,29,${0.7 * (1 - (now - q.t) / 600)})`; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke();
  }
  if (trail.length) raf = requestAnimationFrame(drawTrail); else $("trail").style.display = "none"; // 그릴 게 남아 있을 때만 돈다
}
function onPtr(m) {
  const d = $("ptr"), sp = $("spot"); clearTimeout(ptrT);
  const s = m.s === "spot" || m.s === "trail" ? m.s : "dot";
  if (black || typeof m.x !== "number" || typeof m.y !== "number") { d.style.display = sp.style.display = "none"; lift = true; if (black) trail.length = 0; return; }
  const r = $(deck ? "deckf" : "c").getBoundingClientRect(), x = r.left + m.x * r.width, y = r.top + m.y * r.height;
  if (s !== "dot") d.style.display = "none";
  if (s !== "spot") sp.style.display = "none";
  if (s === "dot") {
    const shown = d.style.display === "block"; d.style.transition = shown ? "" : "none"; // 새로 나타날 땐 이전 자리에서 날아오지 않게
    d.style.transform = `translate(${x}px,${y}px)`; d.style.display = "block";
  } else if (s === "spot") {
    const shown = sp.style.display === "block"; sp.style.transition = shown ? "" : "none";
    sp.style.setProperty("--x", x + "px"); sp.style.setProperty("--y", y + "px"); sp.style.display = "block";
  } else {
    trail.push({ x, y, t: performance.now(), brk: lift }); lift = false; $("trail").style.display = "block"; if (!raf) raf = requestAnimationFrame(drawTrail);
  }
  ptrT = setTimeout(() => { d.style.display = sp.style.display = "none"; lift = true; }, 2000);
}
const setBlack = (on) => { black = on; $("black").style.display = on ? "block" : "none"; sendState(); };

const warn = (k) => { $("warn").dataset.k = k; $("warn").textContent = tr(k); $("warn").style.display = "block"; };
const live = () => room && exp * 1000 - Date.now() > 600000; // 10분 넘게 남은 방만 QR로 보여 줌(#84)
function connect() {
  clearTimeout(rt);
  ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/rooms/${room}/ws?role=screen&token=${screen}&exp=${exp}`);
  ws.onopen = () => { last = Date.now(); $("warn").style.display = "none"; sendState(); };
  ws.onclose = (e) => {
    if (e.code === 4009) return warn("warnOther"); // 재연결하면 서로 뺏으므로 중단
    if (e.code === 4010) { delete sessionStorage.room; return makeRoom(); } // 끝낸 방을 다시 쓰려 함: 새 방
    if (exp * 1000 <= Date.now()) return warn("warnExp"); // 만료된 방은 다시 붙어도 401뿐
    warn("warnOff"); rt = setTimeout(connect, 2000); };
  ws.onmessage = (e) => {
    last = Date.now();
    if (e.data === "pong") return;
    const m = /** @type {ToScreen} */ (JSON.parse(e.data));
    if (m.t === "next") show(target + 1);
    else if (m.t === "prev") show(target - 1);
    else if (m.t === "go") show(m.page);
    else if (m.t === "black") setBlack(m.on);
    else if (m.t === "thumbs") sendThumbs(m);
    else if (m.t === "ptr") onPtr(m);
    else if (m.t === "peer") onPeer(m.on);
    else if (m.t === "paired") { // 새 폰이 짝을 넘겨받음(QR 다시 보기 또는 폰의 넘겨주기). 첫 짝짓기는 알리지 않음
      if (repairing) { repairing = false; qrMode(false); $("qr").style.display = "none"; }
      drawQr(); // 쓴 h는 무효라 기본 QR로
      if (swap) toast(tr("swapped"));
    }
    else if (m.t === "repair") drawQr(m.h); // 서버가 넘겨받기 창의 새 1회용 h를 줌(새 폰이 쓰면 바로 다시 줌)
    else if (m.t === "ask") onAsk(m.on, m.id); // 새 폰 허용 확인(#100)
    else if (m.t === "end") finish(true); // 폰에서 확인을 거쳐 보낸 끝내기(폰 안내대로 연결을 닫음)
    else if (m.t === "ai") { // 폰에서 동의를 받고 보낸 AI 대본 요청(#73). 이미 있으면 PC에서 고친 대본을 덮지 않게 빈 장만 만듦(#82)
      const l = aiNotes ? allPages().filter((i) => !aiNotes?.[i - 1]) : allPages();
      if (l.length || aiRunning) aiGo(l); else aiTell("done", aiNotes?.filter(Boolean).length);
    }
  };
}
// 20초마다 ping, 45초 무응답이면 끊고 재연결
setInterval(() => {
  if (ws?.readyState !== 1) return;
  if (Date.now() - last > 45000) { ws.onclose = null; ws.close(); $("warn").style.display = "block"; return connect(); }
  ws.send("ping");
}, 20000);

let roomGen = 0; // 파일을 연달아 열면 마지막 요청의 방만 쓴다(#48)
async function makeRoom() {
  const g = ++roomGen;
  repairing = false; qrMode(false);
  $("qr").style.display = "none"; $("rerr").style.display = "none"; // 새 방이 준비되기 전 옛 QR을 찍지 않게
  let j; try { j = JSON.parse(sessionStorage.room); } catch {}
  // 같은 탭(새로고침·다른 PDF)은 아직 살아 있는 방을 그대로 써서 폰이 이어지게 함(#86)
  if (!(j?.exp * 1000 - Date.now() > 600000)) try {
    const r = await fetch("/rooms" + (demo ? "?src=sample" : sessionStorage.triedSample ? "?src=after_sample" : ""), { method: "POST" });
    if (!r.ok) throw new Error("room create failed " + r.status);
    j = await r.json();
    if (g !== roomGen) return;
    try { sessionStorage.room = JSON.stringify(j); } catch {}
  } catch (e) { if (g === roomGen) $("rerr").style.display = "block"; return; }
  const same = j.room === room && ws?.readyState <= 1;
  if (ws && !same) { // 다른 방으로 바꿀 땐 옛 방을 닫아 폰이 버려진 방에서 기다리지 않게
    if (ws.readyState === 1) ws.send('{"t":"end"}');
    ws.onclose = null; ws.close(); clearTimeout(offT);
    peerOn = everPaired = false; $("peer").className = ""; $("peers").textContent = tr("peerOff");
  }
  ({ room, screen, remote, exp } = j);
  drawQr();
  if (!peerOn) $("qr").style.display = "block"; // 같은 방에 폰이 붙어 있으면 새 PDF만 보냄
  if (!same) connect(); getCode();
}
// h: 넘겨받기 창의 1회용 코드(#100). 있으면 그 QR로만 새 폰이 붙을 수 있음
function drawQr(h = "") {
  const url = `${location.origin}/remote.html#room=${room}&t=${remote}&exp=${exp}&lang=${lang()}${h && "&h=" + h}`; // 폰도 PC와 같은 언어로
  const qr = qrcode(0, "M"); qr.addData(url); qr.make();
  $("qrimg").src = qr.createDataURL(6); $("copy").dataset.url = url;
}
// QR 옆 6자리 코드(#31). 만료되면 QR이 떠 있는 동안 새로 받는다. 실패하면 코드 줄만 숨김
let codeT;
async function getCode() {
  clearTimeout(codeT); $("codew").hidden = true;
  const g = roomGen;
  try {
    const r = await fetch("/codes", { method: "POST", body: JSON.stringify({ room, exp, token: screen }) });
    if (!r.ok || g !== roomGen) return;
    const { code, ms } = await r.json();
    $("code").textContent = code.slice(0, 3) + " " + code.slice(3); $("codeu").textContent = location.host + "/remote"; $("codew").hidden = false;
    codeT = setTimeout(() => $("qr").style.display === "block" && getCode(), Math.max(ms, 1000));
  } catch {}
}
// 폰 연결 표시: 연결 5초 안내 + 초록 점. 끊김은 2.5초 안에 다시 붙으면 표시하지 않음
let peerOn = false, offT, toastT;
const toast = (txt, off, ms = 5000) => { const t = $("toast"); t.textContent = txt; t.className = off ? "off" : ""; t.style.display = "flex"; clearTimeout(toastT); if (!off) toastT = setTimeout(() => (t.style.display = "none"), ms); };
function onPeer(on) {
  clearTimeout(offT);
  if (on) {
    const first = !everPaired; swap = everPaired; peerOn = everPaired = true; if (!repairing) $("qr").style.display = "none"; document.body.classList.add("started"); startRec();
    $("peer").className = "on"; $("peers").textContent = tr("peerOn"); sendState();
    // 안내는 첫 연결에만(청중 화면에 재연결마다 뜨지 않게, #90). 다시 붙으면 끊김 알림만 치움
    if (first) toast(tr("toastOn", { k: /Mac/.test(navigator.platform) ? "⌃⌘F" : "F11" })); else if ($("toast").className === "off") $("toast").style.display = "none";
  } else if (peerOn) offT = setTimeout(() => {
    peerOn = false; $("peer").className = ""; $("peers").textContent = tr("peerOff");
    if ($("qr").style.display !== "block") toast(tr("toastOff"), true);
  }, 2500);
}
const qrMode = (on) => { // 바꾸기 모드: 새 폰이 찍기 전까지 지금 폰 유지
  $("qrt").textContent = tr(on ? "qrtNew" : "qrt");
  $("qrd").textContent = tr(on ? "qrdNew" : "qrd");
  $("qrclose").textContent = tr(on ? "qrcloseKeep" : "qrclose");
};
$("qrclose").onclick = () => {
  if (repairing) { repairing = false; qrMode(false); if (ws?.readyState === 1) ws.send('{"t":"repair","off":true}'); }
  $("qr").style.display = "none"; document.body.classList.add("started"); startRec(); };
$("rretry").onclick = makeRoom;
// 새 폰 허용 확인(#100): 묻는 동안 QR·코드를 숨겨 다른 폰이 끼어들지 않게. 답은 물어본 그 폰(id)에만
let askId = "";
function onAsk(on, id) {
  if (on) { askId = id; $("qr").style.display = "none"; if (!$("ad").open) $("ad").showModal(); }
  else if (id === askId) answered();
}
const answered = () => { askId = ""; $("ad").close(); if (repairing) $("qr").style.display = "block"; };
const answer = (ok) => { if (ws?.readyState === 1 && askId) ws.send(JSON.stringify({ t: "ask", ok, id: askId })); answered(); };
$("ady").onclick = () => answer(true); $("adn").onclick = () => answer(false);
$("ad").oncancel = (e) => { e.preventDefault(); answer(false); }; // Esc는 거부
$("rclose").onclick = () => { $("rerr").style.display = "none"; document.body.classList.add("started"); startRec(); };
$("copy").onclick = async () => { try { await navigator.clipboard.writeText($("copy").dataset.url); $("copy").textContent = tr("copied"); setTimeout(() => ($("copy").textContent = tr("copy")), 2000); } catch { $("copy").textContent = tr("copyFail"); } };
$("qrbtn").onclick = () => { // 짝짓기 해제 후 QR 표시. 방이 없으면(생성 실패) 다시 만든다
  if (!live()) return makeRoom(); // 방이 없거나 만료(임박)면 새로 만든다
  if (ws?.readyState === 1) ws.send('{"t":"repair"}');
  if (everPaired) { repairing = true; qrMode(true); }
  drawQr(); // 예전 h는 버림. 서버 답(repair)이 오면 새 h로 다시 그림
  $("qr").style.display = "block"; getCode();
};
addEventListener("beforeunload", (e) => { if (room) { e.preventDefault(); e.returnValue = ""; } });
$("npm").onchange = () => { notePdf = $("npm").checked; grp = null; show(target); calcGroups(); };
$("full").onclick = async () => {
  const el = document.documentElement;
  try { await (el.requestFullscreen ? el.requestFullscreen() : /** @type {any} */ (el).webkitRequestFullscreen?.()); } catch {}
};
$("file").onchange = async (e) => {
  const fs = [...e.target.files], by = (re) => fs.find((f) => re.test(f.name)), f = by(/\.pdf$/i), x = by(/\.pptx$/i), s = by(/\.(txt|md|docx)$/i);
  const imgs = fs.filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name));
  if (!f && !x && !imgs.length) return err(null, tr("nopdf"));
  $("msg").className = "load"; $("msg").textContent = tr("opening"); $("msg").style.display = "block";
  // 노트: PPTX가 있으면 PPTX, 없으면 대본 파일(TXT/MD/DOCX)(#96)
  const notes = async () => x ? pptxNotes(await x.arrayBuffer()) : s ? scriptNotes(/\.docx$/i.test(s.name) ? await docxText(await s.arrayBuffer()) : await s.text()) : null;
  if (!f && !x) { // 이미지 묶음(#96)
    try { await open({ doc: await (await import("./img-doc.js")).openImages(imgs) }, await notes()); } catch (e) { err(e, tr("imgFail")); }
    return;
  }
  if (!f) { // PPTX만: 브라우저 안에서 장을 그림(#96). 렌더러는 이때만 불러옴
    try { const b = await x.arrayBuffer(), d = await (await import("./pptx-doc.js")).openPptx(b); await open({ doc: d }, await pptxNotes(b)); if (d.lossy) { toast(tr("pptxLossy"), false, 9000); $("toast").className = "warn"; } } catch (e) { err(e, tr("pptxFail")); }
    return;
  }
  try { await open({ data: await f.arrayBuffer() }, await notes()); } catch (e) { err(e, s && !x ? tr("scriptFail") : undefined); }
};
// 발표 중 바는 마우스를 움직일 때만 보이고 3초 뒤 숨김
let hideT;
function poke() { document.body.classList.add("show"); clearTimeout(hideT); hideT = setTimeout(() => document.body.classList.remove("show"), 3000); }
addEventListener("mousemove", poke);
for (const ev of ["dragover", "dragleave", "drop"]) $("drop").addEventListener(ev, (e) => {
  e.preventDefault(); $("drop").classList.toggle("over", ev === "dragover");
  if (ev === "drop" && e.dataTransfer.files.length) { $("file").files = e.dataTransfer.files; $("file").dispatchEvent(new Event("change")); }
});
addEventListener("keydown", (e) => {
  if (!pdf || document.querySelector("dialog[open]")) return;
  if (e.key === "Escape" && $("qr").style.display === "block") $("qrclose").click();
  if (["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key)) { e.preventDefault(); show(target + 1); }
  else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) { e.preventDefault(); show(target - 1); }
  else if (e.key === "Home" || e.key === "End") { e.preventDefault(); show(e.key === "Home" ? 1 : pdf.numPages); }
  else if (e.code === "KeyB" || e.key.toLowerCase() === "b" || e.key === ".") setBlack(!black); // 클리커의 화면 가리기 버튼은 '.'을 보냄
});
let rzT; addEventListener("resize", () => { clearTimeout(rzT); rzT = setTimeout(() => show(target), 150); }); // 창 크기를 끌며 바꿀 때 state가 초당 한도(30)를 넘지 않게(#87)
const sp = new URLSearchParams(location.search), q = sp.get("pdf"), demo = sp.get("demo") === "1";
$("mine").hidden = !demo;
$("mine").onclick = () => { // 샘플 체험 뒤 내 PDF로: 방을 닫고 첫 화면으로. 전환율 집계용 표시를 남김
  room = null; if (ws?.readyState === 1) ws.send('{"t":"end"}');
  try { sessionStorage.triedSample = 1; delete sessionStorage.room; } catch {}
  location.href = "/";
};
if (demo) (async () => { // 같은 출처 정적 샘플 PDF와 PPTX 노트를 함께 연다
  try {
    const [a, b] = await Promise.all(["pdf", "pptx"].map((x) => `sample/cue-demo${lang() === "en" ? "-en" : ""}.${x}`).map(async (u) => (await fetch(u)).arrayBuffer()));
    await open({ data: a }, await pptxNotes(b));
  } catch (e) { err(e); }
})();
else if (q && new URL(q, location.href).origin === location.origin) open({ url: q }).catch((e) => err(e));

// 웹 슬라이드 주소로 열기(#97). pdf 자리엔 장 수만 든 객체를 둬 시간 기록·리허설·폰 state를 그대로 씀
/** @type {ReturnType<typeof webDeck> | null} */ let deck = null;
const onDeck = (/** @type {import("./web-deck.js").DeckState} */ s) => {
  const first = !pdf; pdf = { numPages: s.total }; target = page = s.page;
  if (page !== cp) lap(page);
  curNt = s.notes; cur = { notes: s.notes };
  $("info").textContent = `${page} / ${s.total}`;
  if (first) { $("msg").style.display = "none"; document.body.classList.add("has-pdf"); $("qrw").hidden = false; poke(); makeRoom(); }
  sendState();
};
$("wf").onsubmit = (e) => {
  e.preventDefault();
  const u = deckUrl($("wu").value);
  if (!u) return err(null, tr("webHttps"));
  deck?.stop(); pdf = null; pptx = aiNotes = grp = null; notePdf = false; fp = ""; t0 = 0; rec = {}; cp = 1; rh = null;
  document.body.classList.add("web"); $("msg").className = "load"; $("msg").textContent = tr("opening"); $("msg").style.display = "block";
  deck = webDeck(u, $("deckf"), onDeck, (k) => { if (!pdf) { deck?.stop(); deck = null; document.body.classList.remove("web"); err(null, tr(k)); } });
};
$("embc").textContent = `<script src="${location.origin}/embed.js"></script>`;
$("embcp").onclick = async () => { const b = $("embcp"); try { await navigator.clipboard.writeText($("embc").textContent); b.textContent = tr("copied"); } catch { b.textContent = tr("copyFail"); } setTimeout(() => (b.textContent = tr("embCopy")), 2000); };

// 장별 시간 기록: 시작(폰 연결·리허설 시작) 뒤 장이 바뀔 때마다 이전 장에 시간을 더함
const mmss = (s) => String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(Math.round(s % 60)).padStart(2, "0");
function lap(p) { const n = Date.now(); if (t0) rec[cp] = (rec[cp] || 0) + n - at; at = n; cp = p; } // 시작 전엔 장만 기억(훑어본 시간은 안 잼, #91)
const startRec = () => { if (!t0) { t0 = at = Date.now(); cp = page; } };
for (const b of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("dialog [data-close]"))) b.onclick = () => b.closest("dialog").close();
$("eb").onclick = () => { const p = $("ed").querySelector("p"); p.dataset.i18n = rh ? "edPRh" : "edP"; p.textContent = tr(p.dataset.i18n); $("ed").showModal(); };
$("edy").onclick = () => { $("ed").close(); finish(); };
// 리허설 기록(장별 목표·지난 기록)은 이 브라우저 localStorage에만 저장. 파일 내용은 저장 안 함
const store = () => { try { return JSON.parse(localStorage["cue-rh-" + fp]) || {}; } catch { return {}; } };
const save = (o) => { try { localStorage["cue-rh-" + fp] = JSON.stringify(o); } catch {} };
$("rb").onclick = () => {
  const g = store().goals || [], f = document.createDocumentFragment();
  for (let i = 1; i <= pdf.numPages; i++) {
    const l = document.createElement("label"), x = document.createElement("input");
    x.type = "number"; x.min = "0"; x.step = "any"; x.value = g[i - 1] ? String(+(g[i - 1] / 60).toFixed(2)) : "";
    l.className = "gl"; l.append(tr("goal", { n: i }), x, tr("min")); f.append(l);
  }
  $("rdl").replaceChildren(f); $("rd").showModal();
};
$("rds").onclick = () => {
  const goals = [...$("rdl").querySelectorAll("input")].map((x) => Math.min(86400, Math.max(0, Math.round(+x.value * 60) || 0))); // 서버 허용 범위(0~24시간)로 맞춤(#87)
  save({ ...store(), goals }); rh = { goals };
  t0 = 0; rec = {};
  $("rd").close(); $("qr").style.display = "none"; document.body.classList.add("started"); show(1); startRec(); // 1장부터 다시 잼
};
setInterval(() => {
  if (!rh) return;
  const d = (Date.now() - at) / 1000, g = rh.goals[page - 1];
  $("rh").textContent = tr("rhud", { n: page, t: mmss(d) }) + (g ? " / " + mmss(g) : "");
  $("rh").className = g && d > g ? "over" : ""; $("rh").style.display = "block";
}, 500);
// 발표 끝내기: 방을 닫고 장별 시간 요약을 보여 줌. PC에서 끝낸 리허설은 기록만 저장하고 방·폰 연결은 유지(#91)
function finish(fromPhone = false) {
  const keep = !!rh && !fromPhone;
  lap(page);
  const n = pdf.numPages, secs = Array.from({ length: n }, (_, i) => Math.round((rec[i + 1] || 0) / 1000)), sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
  const st = store(), prev = rh && st.runs?.at(-1), goals = rh?.goals.some(Boolean) ? rh.goals : null;
  if (rh) { st.runs = [...(st.runs || []), { at: Date.now(), secs }].slice(-10); save(st); }
  const diff = (v, g) => (g ? (v > g ? "+" : v < g ? "-" : "") + mmss(Math.abs(v - g)) : "-");
  const head = [tr("hSlide"), tr("hTime"), ...(goals ? [tr("hGoal"), tr("hDiff")] : []), ...(prev ? [tr("hPrev")] : [])];
  const line = (label, v, g, pv) => [label, mmss(v), ...(goals ? [g ? mmss(g) : "-", diff(v, g)] : []), ...(prev ? [pv === undefined ? "-" : mmss(pv)] : [])];
  const rows = [...secs.map((v, i) => line(tr("slideN", { n: i + 1 }), v, goals?.[i], prev?.secs[i])), line(tr("total"), sum(secs), sum(goals || []), prev && sum(prev.secs))];
  const t = $("sdt2"); t.replaceChildren();
  for (const [r, tag] of /** @type {[string[], string][]} */ ([[head, "th"], ...rows.map((r) => [r, "td"])])) {
    const rw = t.insertRow(); r.forEach((c, i) => { const d = document.createElement(tag); d.textContent = c; d.className = (i ? "num " : "") + (/^\+/.test(c) ? "over" : ""); rw.append(d); });
  }
  $("sds").textContent = tr("totalTime", { t: mmss(sum(secs)) }) + (rh ? tr("runN", { n: st.runs.length }) : "") + (sum(secs) ? "" : tr("noRec"));
  csvData = "\ufeff" + [[tr("cSlide"), tr("cTime"), ...(goals ? [tr("cGoal")] : []), ...(prev ? [tr("cPrev")] : [])],
    ...secs.map((v, i) => [i + 1, v, ...(goals ? [goals[i] || ""] : []), ...(prev ? [prev.secs[i] ?? ""] : [])]),
    [tr("total"), sum(secs), ...(goals ? [sum(goals)] : []), ...(prev ? [sum(prev.secs)] : [])]].map((r) => r.join(",")).join("\r\n");
  rh = null; $("rh").style.display = "none"; $("qr").style.display = "none";
  if (keep) { t0 = 0; rec = {}; startRec(); sendState(); } // 다음 회차·발표를 위해 지금부터 새로 잼. 폰의 장별 목표도 지움
  else {
    if (ws) { clearTimeout(rt); if (ws.readyState === 1) ws.send('{"t":"end"}'); ws.onclose = null; ws.close(); ws = null; }
    room = null; delete sessionStorage.room;
    peerOn = false; $("peer").className = ""; $("peers").textContent = tr("peerOff");
  }
  $("sd").showModal();
}
const download = (data, type, name) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$("csv").onclick = () => download(csvData, "text/csv", tr("csvName"));
// 노트 확인: 장별 노트 목록과 PPTX·PDF 장 수 비교
// AI 대본이 있으면 노트 없는 장은 고칠 수 있는 칸(고치면 바로 폰 노트에 반영)과 장별 다시 만들기 버튼(#82)
/** @type {string[] | null} */ let ndOrig = null; // 원래 노트(PPTX·노트 PDF). 내보내기에 씀
$("nc").onclick = async () => {
  const n = pdf.numPages, w = $("ndw"), l = $("ndl"), was = $("nd").open;
  l.replaceChildren(); w.hidden = true; $("nds").textContent = tr("reading"); if (!was) $("nd").showModal();
  $("aiw").hidden = !aiNotes; $("aiq").hidden = $("aih").hidden = !aiNotes; aiPri(false); aiClrArm(false); $("aicp").textContent = tr("aiCopy");
  if (!aiRunning) { $("ai").dataset.i18n = aiNotes ? "aiAll" : "aiBtn"; $("ai").textContent = tr($("ai").dataset.i18n); $("ais").textContent = ""; }
  $("aire").hidden = !aiMiss.length || aiRunning || $("ai").hidden; $("aire").textContent = tr("aiRe", { b: aiMiss.length });
  let notes = pptx || (notePdf ? [] : null);
  if (notePdf && !pptx) for (let i = 1; i <= n; i++) notes.push(await pdfNotes(await pdf.getPage(i)));
  ndOrig = notes;
  if (pptx && pptx.length !== n) { w.textContent = tr("mismatchLong", { a: pptx.length, b: n }); w.hidden = false; }
  if (aiNotes) notes = Array.from({ length: n }, (_, i) => notes?.[i] || (aiNotes?.[i] ? tr("aiMark") + aiNotes[i] : ""));
  if (!notes) return ($("nds").textContent = tr("noNotesAll"));
  $("nds").textContent = tr("notesCount", { a: notes.slice(0, n).filter(Boolean).length, b: n });
  for (let i = 0; i < n; i++) {
    const li = document.createElement("li");
    if (aiNotes && !ndOrig?.[i]) {
      const lb = document.createElement("label"), ta = document.createElement("textarea");
      li.className = "ail"; ta.id = "ain" + (i + 1); lb.htmlFor = ta.id; lb.textContent = tr("aiLine", { n: i + 1 });
      ta.value = aiNotes[i] || ""; ta.rows = 3; ta.maxLength = 3000; ta.placeholder = tr("aiEmpty");
      ta.oninput = () => { if (!aiNotes) return; aiNotes[i] = ta.value; aiSave(); clearTimeout(aiT); aiT = setTimeout(aiRefresh, 300); };
      li.append(lb);
      if (!$("ai").hidden) {
        const b = document.createElement("button");
        b.className = "link"; b.id = "aio" + (i + 1); b.textContent = tr("aiOne"); b.setAttribute("aria-label", tr("aiOneL", { n: i + 1 })); b.disabled = aiRunning;
        b.onclick = () => aiGo([i + 1]); li.append(b);
      }
      li.append(ta);
    } else { li.className = notes[i] ? "" : "none"; li.textContent = tr("noteLine", { n: i + 1, x: notes[i] || tr("noNote") }); }
    if (i + 1 === page) li.setAttribute("aria-current", "true");
    l.append(li);
  }
  if (!was) l.children[page - 1]?.scrollIntoView({ block: "nearest" }); // 처음 열 땐 지금 장이 보이게
};
// AI 발표 대본: 서버에 설정이 있을 때만 버튼을 보임. PC는 처음 누르면 전송 안내를 보이고, 다시 누르면(동의) 보냄.
// 폰에서 {t:"ai"}가 오면(동의는 폰에서 받음) 바로 만들고, 진행 상태를 {t:"ais"}로 폰에 알림(#73)
let aiRunning = false;
// 동의 단계에선 "동의하고 만들기"가 주 버튼, 그 밖엔 "닫기"가 주 버튼
const aiPri = (/** @type {boolean} */ on) => { $("ai").classList.toggle("primary", on); $("nd").querySelector("[data-close]")?.classList.toggle("primary", !on); };
fetch("/script").then((r) => ($("ai").hidden = r.status !== 204)).catch(() => {}); // 버튼이 보이는지가 곧 "서버에 AI 설정 있음"
const aiTell = (/** @type {AiStatus["s"]} */ s, /** @type {number | undefined} */ a = undefined) => ws?.readyState === 1 && ws.send(JSON.stringify(/** @satisfies {FromScreen} */ ({ t: "ais", s, a })));
const pdfText = async (p) => (await p.getTextContent()).items.map((x) => ("str" in x ? x.str : "")).join(" ").replace(/\s+/g, " ").trim();
// PDF 글자가 부족하면(도형·그림 속 글자) 같은 장의 PPTX 슬라이드 글자, 없으면 브라우저 안 OCR로 읽은 글자를 씀(#95)
const pageText = async (p) => {
  const t = await pdfText(p), x = (pptx?.slides?.[p.pageNumber - 1] ?? ocrTxt.get(p.pageNumber) ?? "").replace(/\s+/g, " ").trim();
  return meat(t) < MIN_MEAT && meat(x) > meat(t) ? x : t;
};
// 브라우저 안 OCR(#95): PDF만 있고 글자가 부족한 장. 처음 필요할 때만 자체 호스팅한 vendor/tesseract를 받고(약 6MB, 이후 브라우저 캐시) 워커 하나를 재사용.
// 그림과 읽은 글자는 이 브라우저 밖으로 나가지 않음(읽은 글자는 동의 후 슬라이드 글자로만 보냄)
// 1280px: 16:9 슬라이드의 18pt 본문이 글자 높이 약 24px로 Tesseract가 잘 읽는 크기(20~30px). 더 키우면 장당 시간만 늘어남
// shortcut: SIMD 코어 하나만 둠(Safari 16.4 미만 등 SIMD 없는 브라우저는 OCR 없이 빈 장으로), 신고가 오면 tesseract-core-lstm도 추가
const OCR = new URL("vendor/tesseract/", location.href).href, OCR_W = 1280, ocrTxt = new Map(); // 장 번호 → 읽은 글자(PDF를 열 때 비움)
let ocrW = null, aiPhase = "";
async function ocrPages(/** @type {number[]} */ ns, /** @type {(a: number, b: number) => void} */ step) {
  if (!ocrW) {
    ocrW = import("./vendor/tesseract/tesseract.esm.min.js").then(({ default: T }) => T.createWorker(["kor", "eng"], 1, { workerPath: OCR + "worker.min.js", corePath: OCR + "tesseract-core-simd-lstm.js", langPath: OCR, workerBlobURL: false }));
    ocrW.catch(() => (ocrW = null)); // 받기 실패면 다음에 다시
  }
  const w = await ocrW, d = pdf;
  for (let k = 0; k < ns.length; k++) {
    step(k + 1, ns.length);
    const { data } = await w.recognize(await render(pdf, ns[k], notePdf, OCR_W));
    if (d !== pdf) return;
    ocrTxt.set(ns[k], data.confidence >= 50 ? ocrClean(data.text) : ""); // 평균 확신도가 낮으면 그림을 글자로 잘못 읽은 것
  }
}
const allPages = () => Array.from({ length: pdf.numPages }, (_, i) => i + 1);
// AI 대본 저장(#82): 이 브라우저 localStorage에만. 같은 PDF(fp)를 다시 열면 복원
const aiKey = () => "cue-ai-" + fp;
const aiLoad = () => { try { const a = JSON.parse(localStorage[aiKey()]); return fp && Array.isArray(a) && a.length === pdf.numPages && a.every((x) => typeof x === "string") ? a : null; } catch { return null; } };
const aiSave = () => { if (!fp) return; try { if (aiNotes) localStorage[aiKey()] = JSON.stringify(aiNotes); else localStorage.removeItem(aiKey()); } catch {} };
let aiT;
/** list 장들을 /script로 보내 AI 대본을 채움. 60장씩, 덱 전체 장 수(total)와 흐름 참고 장(ctx)을 함께(#82)
 * @param {number[]} list 장 번호(오름차순) @returns {Promise<[AiStatus["s"], number?, number[]?, number?]>} [상태, 노트 없는 장 중 채운 수, 못 만든 장, 글자가 부족해 비운 장 수] */
async function runAi(list) {
  if ($("ai").hidden) return ["off"];
  const n = pdf.numPages, d = pdf;
  if (list.length > 120 || n > 1000) return ["many"]; // 방당 12회 한도: 전체는 60장씩 2번까지
  if (!room) return ["fail"];
  const a = aiNotes || Array(n).fill(""), noted = new Set(), got = new Set(), blank = new Set(); /** @type {AiStatus["s"] | undefined} */ let bad;
  if (!pptx?.slides) { // PDF·이미지만 있을 때(대본 파일 노트는 글자가 아니라 OCR 대상): 글자가 부족한 장(흐름 참고 앞 장 포함)은 먼저 브라우저 안에서 그림 속 글자를 읽음(#95)
    const weak = [];
    for (const i of new Set([...list, list[0] - 1])) if (i >= 1 && !ocrTxt.has(i)) { const p = await pdf.getPage(i); if (meat((await pageText(p)) + (notePdf ? await pdfNotes(p) : "")) < MIN_MEAT) weak.push(i); }
    if (weak.length) { try { await ocrPages(weak, (x, y) => ($("ais").textContent = aiPhase = tr("aiOcr", { a: x, b: y }))); } catch {} aiPhase = ""; } // 실패하면 그 장들은 비워 둠
    if (d !== pdf) return ["fail"];
  }
  for (let k = 0; k < list.length; k += 60) {
    const part = list.slice(k, k + 60), per = Math.min(2000, Math.floor(15000 / part.length)), slides = []; // 글자+노트 합계 30000자 안으로
    try {
      for (const i of part) {
        const p = await pdf.getPage(i), text = await pageText(p);
        const note = (pptx ? pptx[i - 1] || "" : notePdf ? await pdfNotes(p) : "") || "";
        if (note) noted.add(i);
        // 근거가 부족한 장은 보내지 않고 비워 둠: 제목 한두 단어만 보내면 모델이 "먼저 배경을 말씀드리겠습니다" 같은 빈 문장을 지어냄(#95)
        if (meat(text + note) < MIN_MEAT) { blank.add(i); continue; }
        slides.push({ n: i, text: text.slice(0, per), note: note.slice(0, per) });
      }
      if (!slides.length) continue;
      // 흐름 참고(대본은 안 씀): 장 하나면 앞뒤 2장씩, 묶음이면 바로 앞 장 하나
      const near = part.length === 1 ? [part[0] - 1, part[0] + 1, part[0] - 2, part[0] + 2] : [part[0] - 1], ctx = [];
      for (const c of near) if (c >= 1 && c <= n && !part.includes(c)) ctx.push({ n: c, text: (await pageText(await pdf.getPage(c))).slice(0, 300) });
      const r = await fetch("/script", { method: "POST", body: JSON.stringify({ room, exp, token: screen, lang: lang(), total: n, ctx, slides }) });
      if (d !== pdf) return ["fail"]; // 그새 다른 PDF를 열었으면 버림
      if (!r.ok) { bad ??= r.status === 429 ? "busy" : r.status === 422 ? "notext" : r.status === 409 ? "nophone" : "fail"; continue; }
      const { scripts } = await r.json();
      for (const x of scripts) if (part.includes(x.n) && typeof x.script === "string" && x.script.trim()) { a[x.n - 1] = x.script; got.add(x.n); }
      aiNotes = a; aiSave(); show(target); // 묶음마다 바로 반영
    } catch { if (d !== pdf) return ["fail"]; bad ??= "fail"; }
  }
  if (!got.size) return [/** @type {AiStatus["s"]} */ (bad || (blank.size ? "notext" : "fail"))];
  return ["done", [...got].filter((i) => !noted.has(i)).length, list.filter((i) => !noted.has(i) && !got.has(i) && !blank.has(i)), blank.size];
}
// 의미 있는 글자(문자·숫자) 수. 10자 미만은 "결론", "Q&A", 쪽 번호 정도라 대본 근거가 안 됨(#95)
const MIN_MEAT = 10, meat = (/** @type {string} */ s) => (s.match(/[\p{L}\p{N}]/gu) || []).length;
const AI_MSG = { done: "aiDone", fail: "aiFail", busy: "aiBusy", many: "aiMany", off: "aiOff", notext: "aiNoText", nophone: "aiNoPhone", run: "aiWait" };
async function aiGo(list) {
  if (aiRunning) return aiTell("run"); // 이미 도는 중: 두 번째 요청은 무시
  aiRunning = true; aiTell("run");
  const btn = $("ai"), st = $("ais"), t0 = Date.now();
  for (const b of $("nd").querySelectorAll("#ndl button, #aire")) b.disabled = true;
  btn.disabled = true; btn.classList.add("busy"); btn.setAttribute("aria-busy", "true"); btn.textContent = tr("aiRun");
  const tick = () => (st.textContent = (aiPhase || tr("aiWait")) + " " + tr("aiSec", { s: Math.round((Date.now() - t0) / 1000) }));
  tick(); const iv = setInterval(tick, 1000); // 기다리는 동안 몇 초째인지 보여 멈춘 게 아님을 알림
  const [s, a, miss = [], blank = 0] = await runAi(list);
  if (s === "done") aiMiss = [...aiMiss.filter((i) => !list.includes(i)), ...miss].sort((x, y) => x - y);
  aiPri(false); clearInterval(iv); aiRunning = false; aiTell(s, a);
  btn.disabled = false; btn.classList.remove("busy"); btn.removeAttribute("aria-busy"); $("aire").disabled = false;
  if ($("nd").open) { const f = document.activeElement?.id; await $("nc").onclick(); if (f) $(f)?.focus(); } // 목록 새로 고침(발표 중 폰에서 부른 거면 창을 띄우지 않음)
  btn.textContent = tr(btn.dataset.i18n || "aiGo");
  if ($("nd").open) $("aiw").hidden = false;
  st.textContent = s !== "done" ? tr(AI_MSG[s], { a }) : miss.length ? tr("aiPart", { a, b: miss.length }) : list.length === 1 ? tr("aiOneDone", { n: list[0] }) : tr("aiDone", { a });
  if (s === "done" && blank) st.textContent += " " + tr("aiBlank", { c: blank });
}
$("ai").onclick = () => {
  const w = $("aiw");
  if (w.hidden) { w.hidden = false; $("ais").textContent = ""; $("ai").dataset.i18n = "aiGo"; $("ai").textContent = tr("aiGo"); aiPri(true); return; }
  aiGo(allPages());
};
$("aire").onclick = () => aiGo(aiMiss);
// 내보내기(#82): 장 번호를 붙인 발표 대본(원래 노트가 있으면 노트, 없으면 AI 대본)
const aiText = () => allPages().map((i) => tr("slideN", { n: i }) + "\n" + (ndOrig?.[i - 1] || aiNotes?.[i - 1] || tr("noNote"))).join("\n\n") + "\n";
$("aicp").onclick = async () => {
  const b = $("aicp");
  try { await navigator.clipboard.writeText(aiText()); b.textContent = tr("copied"); } catch { b.textContent = tr("copyFail"); }
  setTimeout(() => (b.textContent = tr("aiCopy")), 2000);
};
$("aitx").onclick = () => download("\ufeff" + aiText(), "text/plain;charset=utf-8", tr("txtName"));
const aiClrArm = (/** @type {boolean} */ on) => { const b = $("aiclr"); b.dataset.arm = on ? "1" : ""; b.textContent = tr(on ? "aiClrY" : "aiClr"); };
$("aiclr").onclick = async () => { // 실수로 지우지 않게 두 번 눌러야 지움
  if (!$("aiclr").dataset.arm) return aiClrArm(true);
  aiNotes = null; aiMiss = []; aiSave(); show(target);
  await $("nc").onclick(); $("ai").focus();
};
// 언어 전환(첫 화면 버튼): 정적 글자는 i18n.js가 바꾸고, JS가 쓰는 글자만 여기서 다시 쓴다
$("lang").onclick = () => setLang(lang() === "ko" ? "en" : "ko");
addEventListener("langchange", () => {
  $("peers").textContent = tr(peerOn ? "peerOn" : "peerOff"); qrMode(repairing); $("copy").textContent = tr("copy"); $("warn").textContent = tr($("warn").dataset.k || "warnOff");
});
