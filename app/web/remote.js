// @ts-check
/** @import { FromRemote, ToRemote } from "../types/msg.js" */
const h = new URLSearchParams(location.hash.slice(1));
if (h.has("lang")) { h.delete("lang"); history.replaceState(null, "", "#" + h); } // 언어는 i18n.js가 읽고 저장함. 주소에 남기면 폰에서 바꾼 언어를 새로고침이 덮음
const room = h.get("room"), t = h.get("t"), exp = h.get("exp");
const st = document.getElementById("st");
let ws, info = "", delay = 1000, black = false, fails = 0, halt = false, rt, last = 0, everOpen = false, locked = false, peerLock = false, reco = false, tot = 0, pg = 0;
/** @type {(id: string) => any} */ // 요소 종류가 제각각이라 any
const $ = (id) => document.getElementById(id);
// 화면 오류 이름만 익명 수집(#59). 메시지·스택·URL은 보내지 않음. 같은 이름은 탭 세션당 한 번
const report = (x) => { const n = typeof x?.name === "string" ? x.name : "other"; if (sessionStorage["err_" + n]) return; sessionStorage["err_" + n] = 1; fetch("/err", { method: "POST", body: JSON.stringify({ n, at: "remote" }), keepalive: true }).catch(() => {}); };
addEventListener("error", (e) => report(e.error)); addEventListener("unhandledrejection", (e) => report(e.reason));
const vib = (p) => !localStorage.vo && navigator.vibrate?.(p);
// 버튼 글자·상태를 한 곳에서 맞춘다(흐림 대신 글자로 표시)
function setBtn(b, txt, label, dis) {
  b.textContent = txt; b.setAttribute("aria-disabled", dis);
  label ? b.setAttribute("aria-label", label) : b.removeAttribute("aria-label");
}
function render() {
  const lt = tr(peerLock ? "waiting" : "locked");
  setBtn($("prev"), locked ? lt : tr(pg === 1 ? "first" : "prev"), !locked && pg === 1 ? tr("prevNone") : "", !locked && pg === 1);
  const end = !locked && !reco && tot > 0 && pg >= tot;
  setBtn($("next"), locked ? lt : tr(reco ? "connectingS" : end ? "last" : "next"), end ? tr("nextNone") : "", end);
}
const LOCKED = ["prev", "next", "black", "list", "end2", "ptrb", "ptrq", "ho", "air"];
// 잠금: 버튼을 막고 원인과 할 일을 보여 준다
let lkK, csK = "connectingS";
function lock(msg, conn = "offline") {
  locked = true; $("pd").close(); $("hd").close(); reco = false; if (!info) st.textContent = ""; $("lk").textContent = tr(lkK = msg); $("lk").hidden = false; $("bandw").style.display = "none"; $("ni").hidden = true;
  for (const k of LOCKED) $(k).disabled = true;
  $("conn").className = "bad"; $("cs").textContent = tr(csK = conn); render();
}
function unlock() {
  locked = peerLock = false; $("lk").hidden = true; $("ni").hidden = false;
  for (const k of LOCKED) $(k).disabled = false;
  $("conn").className = "on"; $("cs").textContent = tr(csK = "connected"); render();
}
function lost() { // 폰 쪽 연결이 끊김: 자동으로 다시 붙는 동안 보내지 않음
  reco = true; $("bandw").style.display = "block"; $("conn").className = "warn"; $("cs").textContent = tr(csK = "reconn"); vib([200, 100, 200, 100, 200]); render();
}
function connect() {
  clearTimeout(rt);
  if (ws) { ws.onclose = null; ws.close(); }
  ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/rooms/${room}/ws?role=remote&token=${t}&exp=${exp}${sessionStorage[room] ? "&session_key=" + sessionStorage[room] : ""}${h.get("h") ? "&h=" + h.get("h") : ""}`);
  ws.onopen = () => { everOpen = true; delay = 1000; fails = 0; last = Date.now(); reco = false; $("bandw").style.display = "none"; render(); }; // 연결 표시는 서버의 peer 알림을 받은 뒤
  ws.onclose = (e) => {
    if (e.code === 4003) { halt = true; return lock("l4003"); }
    if (e.code === 4010) { halt = true; return lock("l4010", "ended"); }
    if (e.code === 4009) { halt = true; return lock(e.reason === "repair" ? "lRepair" : e.reason === "handoff" ? "lHand" : "lTab"); }
    if (!everOpen && ++fails >= 3) { halt = true; return lock("expired"); } // 한 번도 붙은 적 없는 링크는 3번 실패하면 중단
    if (!everOpen) { rt = setTimeout(connect, delay); delay *= 2; return; }
    lost();
    if (++fails >= 10) { halt = true; return lock("lRescan"); }
    rt = setTimeout(connect, delay); delay = Math.min(delay * 2, 10000);
  };
  ws.onmessage = (e) => {
    last = Date.now();
    if (e.data === "pong") return;
    const m = /** @type {ToRemote} */ (JSON.parse(e.data));
    if (m.t === "paired") { sessionStorage[room] = m.key; if (h.has("h")) { h.delete("h"); history.replaceState(null, "", "#" + h); } return; } // 넘겨받은 1회용 h는 주소에서 지움. 새로고침하면 세션 키로 붙음
    if (m.t === "handoff") return showHandoff(m); // 넘겨주기 QR(#36)
    if (m.t === "thumbs") { // 요청한 장의 썸네일(#33)
      for (const { page, img } of m.list) { tc.set(page, img); if (page === pg && $("pd").open) $("pi").src = img; const b = $("grid").children[page - 1]; if (b) thumbImg(b, img); }
      return;
    }
    if (m.t === "peer") { // 발표 PC 유무. PC가 다시 붙으면 자동으로 풀림
      if (m.on && (!locked || peerLock)) { const was = peerLock; unlock(); if (was) toast(tr("reconnected"), 0, 0, 2000); }
      else if (!m.on && !locked) { peerLock = true; lock("lPc"); vib([200, 100, 200, 100, 200]); }
      return;
    }
    if (m.t !== "state") return;
    if (m.page !== pg) { scr().scrollTop = pos = 0; pt = Date.now(); pw = 0; } // 장이 바뀌면 대본 맨 위로, 장 시간 다시 잼
    if (m.total !== tot) { tc.clear(); treq.clear(); } // 장 수가 바뀌면 다른 파일: 썸네일 캐시 비움
    gl = m.goal || 0;
    info = `${m.page} / ${m.total}`; st.replaceChildren(String(m.page), Object.assign(document.createElement("span"), { textContent: ` / ${m.total}` })); pg = m.page; tot = m.total;
    sg = m.sg; endTxt();
    $("bandk").style.display = m.black ? "block" : "none"; document.documentElement.classList.toggle("bk", !!m.black);
    if (m.black && !black) vib([60, 60, 60]);
    black = m.black; blackTxt(); $("black").className = black ? "on" : ""; $("black").setAttribute("aria-pressed", black);
    anyNotes ||= m.notes !== undefined; notesTxt();
    $("notes").textContent = m.notes || "";
    $("thumb").hidden = !m.thumb; if (m.thumb) $("thumb").src = m.thumb;
    $("nx").className = (pg >= tot ? "last" : "") + (m.thumb ? "" : " nt"); $("nxn").textContent = pg + 1 + " / " + tot; $("nxt").textContent = typeof m.title === "string" ? m.title : "";
    $("pg").hidden = false; $("pg").setAttribute("aria-valuenow", pg); $("pg").setAttribute("aria-valuemax", tot); $("pg").firstChild.style.width = pg / tot * 100 + "%";
    clearTimeout(wt); $("late").hidden = true; render();
    if ($("pd").open) askBig();
  };
}
let anyNotes = false, wt, sg = null;
const endTxt = () => ($("end").textContent = (pg >= tot ? tr("last") : pg === 1 ? tr("first") : "") + (sg ? (pg >= tot || pg === 1 ? " · " : "") + tr("stepN", { a: sg[0], b: sg[1] }) : ""));
const blackTxt = () => ($("black").textContent = tr(black ? "unblack" : "black"));
const notesTxt = () => ($("notes").dataset.e = tr(anyNotes ? "noteEmpty" : "noNotesYet"));
// 20초마다 ping, 45초 무응답이면 끊고 재연결. 탭이 다시 보일 때 끊겨 있으면 즉시 재연결
setInterval(() => {
  if (halt || ws.readyState !== 1) return;
  if (Date.now() - last > 45000) { lost(); return connect(); }
  ws.send("ping");
}, 20000);
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && !halt && ws.readyState !== 1 && connect());
/** @param {FromRemote} m */
const sendMsg = (m) => !locked && ws?.readyState === 1 && ws.send(JSON.stringify(m));
const press = (b) => { // 누르는 즉시 눌림 표시(진동 없는 폰용)
  b.classList.add("sent"); setTimeout(() => b.classList.remove("sent"), 150);
  if (b.id !== "black") { $("st").classList.add("sent"); setTimeout(() => $("st").classList.remove("sent"), 300); }
};
// 5초짜리 알림. label이 있으면 되돌리기 버튼을 붙인다
let tt;
function toast(msg, label, fn, ms = 5000) {
  const e = $("toast"); e.replaceChildren(msg + " ");
  if (label) { const b = document.createElement("button"); b.textContent = label; b.onclick = () => { fn(); e.hidden = true; }; e.append(b); }
  e.hidden = false; clearTimeout(tt); tt = setTimeout(() => (e.hidden = true), ms);
}
// 타이머: 첫 넘기기에 시작
let t0 = 0, warned = 0, pos = 0, pt = 0, pw = 0, gl = 0;
const goal = () => (+$("min").value || 0) * 60000;
const pad = (s) => String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
const mss = (s) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
let at;
const alarm = (msg) => { // 진동 + 시간 줄 바탕을 1초 바꾸고 문구 표시(진동 없는 폰용)
  vib([200, 100, 200]); $("tmsg").textContent = msg; $("tm").classList.add("al");
  clearTimeout(at); at = setTimeout(() => { $("tm").classList.remove("al"); $("tmsg").textContent = ""; }, 5000);
  setTimeout(() => $("tm").classList.remove("al"), 1000);
};
setInterval(() => {
  if (!t0) return;
  const d = Date.now() - t0, s = Math.floor(d / 1000);
  $("el").textContent = pad(s);
  const g = goal();
  [g - 300000, g - 60000, g].forEach((th, i) => { // 5분 전, 1분 전, 초과. 이미 지난 시점이면 소리 없이 넘김
    if (g && warned <= i && d >= th) { warned = i + 1; if (d < th + 2000) alarm(tr(["m5", "m1", "mOver"][i])); }
  });
  const gap = g && tot ? (pg - 1) / tot - d / g : 0; // 끝낸 장 비율 - 시간 비율
  $("rem").textContent = g ? (d <= g ? tr("left", { t: mss(Math.ceil((g - d) / 1000)) }) : tr("over", { t: pad(Math.floor((d - g) / 1000)) })) : "";
  $("pace").textContent = g ? tr("pace", { p: tr(gap > 0.1 ? "fast" : gap < -0.1 ? "slow" : "fine") }) : "";
  $("pace").className = gap > 0.1 ? "fast" : gap < -0.1 ? "slow" : "";
  $("gt").textContent = gl && pt ? tr("thisSlide", { a: mss(Math.floor((Date.now() - pt) / 1000)), b: mss(gl) }) : "";
  if (gl && !pw && pt && Date.now() - pt >= gl * 1000) { pw = 1; alarm(tr("goalOver")); } // 리허설 장별 목표 초과
}, 500);
$("min").value = localStorage.min || "";
$("min").onchange = () => { localStorage.min = $("min").value; warned = 0; };
$("rst").onclick = () => {
  const o = [t0, warned]; t0 = 0; warned = 0; $("md").close();
  for (const k of ["rem", "pace", "gt", "tmsg"]) $(k).textContent = ""; $("el").textContent = "00:00";
  toast(tr("resetDone"), tr("undo"), () => { [t0, warned] = o; });
};
let fz = +localStorage.fz || 1.25;
const setFz = (d) => { fz = Math.min(3, Math.max(0.875, fz + d)); localStorage.fz = fz; $("notes").style.fontSize = fz + "rem"; };
setFz(0); $("fm").onclick = () => setFz(-0.125); $("fp").onclick = () => setFz(0.125);
const tap = {};
for (const k of /** @type {("prev" | "next")[]} */ (["prev", "next"])) $(k).onclick = () => {
  if (locked) return;
  if (reco || $(k).getAttribute("aria-disabled") === "true") return vib(200); // 연결 중이거나 첫/마지막 장이면 보내지 않음
  const n = Date.now(); if (n - (tap[k] || 0) < 400) return; tap[k] = n; // 같은 버튼 이중 탭 무시
  press($(k)); if (!t0) t0 = n; vib(k === "next" ? 30 : [30, 60, 30]); sendMsg({ t: k });
  clearTimeout(wt); wt = setTimeout(() => ($("late").hidden = false), 1000); // 1초 안에 PC 응답이 없으면 알림
};
$("black").onclick = () => { if (!locked) { press($("black")); sendMsg({ t: "black", on: !black }); } };
if (!room) { halt = true; document.body.classList.add("cf"); $("cf").hidden = false; $("ci").focus(); } // 주소에 방이 없으면 6자리 코드 입력(#31)
else if (!t || !(Number(exp) > Date.now() / 1000)) { halt = true; lock("expired"); } else connect(); // 만료는 주소의 exp로 접속 전에 판단
$("cf").onsubmit = async (e) => { // 성공하면 QR 링크와 같은 주소로 다시 열어 같은 경로로 연결
  e.preventDefault(); $("ce").textContent = "";
  try {
    const r = await fetch("/codes/claim", { method: "POST", body: JSON.stringify({ code: $("ci").value }) });
    if (!r.ok) return ($("ce").textContent = tr(r.status === 429 ? "cfMany" : r.status === 410 ? "cfPaired" : "cfBad"));
    const j = await r.json();
    location.replace(`#room=${j.room}&t=${j.remote}&exp=${j.exp}`); location.reload();
  } catch { $("ce").textContent = tr("cfNet"); }
};
// 화면 꺼짐 방지(미지원 브라우저면 무시). 탭이 다시 보이면 재요청.
const wake = () => navigator.wakeLock?.request("screen").catch(() => {});
wake(); document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && wake());

// 더보기 시트
const toggle = (b, on) => { b.setAttribute("aria-pressed", on); b.querySelector(".sw").textContent = tr(on ? "on" : "off"); return on; };
const flip = (b) => toggle(b, b.getAttribute("aria-pressed") !== "true");
$("more").onclick = () => $("md").showModal();
$("mdx").onclick = () => $("md").close();
const light = (on) => { document.documentElement.classList.toggle("light", on); toggle($("lt"), on); };
light(!!localStorage.light);
$("lt").onclick = () => { localStorage.light = localStorage.light ? "" : "1"; light(!!localStorage.light); };
toggle($("vo"), !!localStorage.vo);
$("vo").onclick = () => { localStorage.vo = localStorage.vo ? "" : "1"; toggle($("vo"), !!localStorage.vo); };
// 대본 자동 스크롤: 켜면 일정 속도(px/초)로 내림. 사용자가 직접 밀면 거기서 이어서. 확대 모드에선 페이지를 내림
const zoomed = matchMedia("(max-width:359px),(orientation:portrait) and (max-height:500px)");
const scr = () => (zoomed.matches ? document.scrollingElement : $("notes"));
$("sp").value = localStorage.sp || 30;
$("sp").onchange = () => (localStorage.sp = $("sp").value);
let autoT;
$("as").onclick = () => {
  const on = flip($("as"));
  $("sp").hidden = $("stp").hidden = !on; clearInterval(autoT);
  if (on) autoT = setInterval(() => {
    const n = scr(); if (Math.abs(n.scrollTop - pos) > 2) pos = n.scrollTop;
    n.scrollTop = pos += $("sp").value / 20;
  }, 50);
};
$("list2").onclick = () => { $("md").close(); $("list").click(); };
$("fm2").onclick = () => $("fm").click(); $("fp2").onclick = () => $("fp").click();
$("stp").onclick = () => $("as").click();
// 누를 때만 노트 보기: 켜면 대본이 가려지고, 큰 버튼을 누르고 있는 동안만 보임
const peek = (on) => $("ni").classList.toggle("peek", on);
$("hm").onclick = () => { $("hv").hidden = !flip($("hm")); peek(false); };
$("hv").onpointerdown = () => peek(true);
for (const ev of ["pointerup", "pointerleave", "pointercancel", "blur"]) $("hv").addEventListener(ev, () => peek(false));
$("hv").oncontextmenu = (e) => e.preventDefault();
$("hv").onkeydown = (e) => [" ", "Enter"].includes(e.key) && peek(true);
$("hv").onkeyup = () => peek(false);
// 장 목록: 썸네일 + 번호 격자. 누르면 PC가 그 장으로
// 썸네일(#33): 보이는 칸 중 이미지 없는 장을 8장 묶음으로 200ms에 1개까지 요청. 응답이 없는 장은 3초 뒤 다시 요청
const tc = new Map(), treq = new Map(), tvis = new Set(); let tlast = 0, ttm = 0;
const thumbImg = (b, src) => { if (b.querySelector("img")) return; const i = document.createElement("img"); i.alt = ""; i.src = src; b.firstChild.append(i); };
function thumbAsk() {
  clearTimeout(ttm); ttm = 0;
  const now = Date.now(), need = (p) => p <= tot && !tc.has(p) && now - (treq.get(p) || 0) > 3000, p = [...tvis].sort((a, b) => a - b).find(need);
  if (!p) return;
  if (now - tlast < 200) return (ttm = setTimeout(thumbAsk, 200 - (now - tlast)));
  let n = 1; while (n < 8 && need(p + n)) n++;
  for (let i = 0; i < n; i++) treq.set(p + i, now);
  tlast = now; sendMsg({ t: "thumbs", from: p, n });
  ttm = setTimeout(thumbAsk, 200);
}
const tio = new IntersectionObserver((es) => { for (const e of es) tvis[e.isIntersecting ? "add" : "delete"](+/** @type {HTMLElement} */ (e.target).dataset.n); thumbAsk(); });
$("list").onclick = () => {
  if (locked) return;
  const g = $("grid"), f = document.createDocumentFragment();
  tio.disconnect(); tvis.clear();
  for (let i = 1; i <= tot; i++) {
    const b = document.createElement("button"), s = document.createElement("span"); b.dataset.n = String(i); b.setAttribute("aria-label", tr("slideLbl", { n: i })); if (i === pg) b.setAttribute("aria-current", "true");
    s.textContent = String(i); b.append(document.createElement("span"), s); /** @type {HTMLElement} */ (b.firstChild).className = "ti"; if (tc.has(i)) thumbImg(b, tc.get(i)); f.append(b);
  }
  g.replaceChildren(f); $("ld").showModal(); for (const b of g.children) tio.observe(b);
};
$("grid").onclick = (e) => {
  const b = e.target.closest("button"), n = +b?.dataset.n, old = pg;
  if (!n) return;
  sendMsg({ t: "go", page: n }); $("ld").close();
  if (n !== old) toast(tr("wentTo", { n }), tr("backTo", { n: old }), () => sendMsg({ t: "go", page: old }));
};
$("ldx").onclick = () => $("ld").close();
// 발표 끝내기: 확인 뒤 PC에 알림
$("end2").onclick = () => { if (!locked) { $("md").close(); $("ed").showModal(); } };
$("edn").onclick = () => $("ed").close();
$("edy").onclick = () => { sendMsg({ t: "end" }); $("ed").close(); };
// 레이저 포인터(#35): 현재 장 큰 미리보기를 짚는 동안 좌표(0~1)를 160ms 간격으로 보냄. 떼면 끄기
const askBig = () => { $("pi").src = tc.get(pg) || ""; sendMsg({ t: "thumbs", from: pg, n: 1, big: true }); };
$("ptrb").onclick = $("ptrq").onclick = () => { if (locked) return; $("md").close(); $("pd").showModal(); askBig(); };
$("pdx").onclick = () => $("pd").close();
let pfx = ["spot", "trail"].includes(localStorage.ptrs) ? localStorage.ptrs : "dot"; // 레이저 효과(#68)
const setFx = () => { for (const b of $("pfx").children) b.setAttribute("aria-pressed", b.dataset.s === pfx); };
setFx();
$("pfx").onclick = (e) => { const s = e.target.dataset?.s; if (!s) return; pfx = localStorage.ptrs = s; setFx(); };
let plast = 0, pnext, ptmr;
const psend = () => { ptmr = 0; plast = Date.now(); if (pnext) sendMsg(pnext); pnext = null; };
const ptr = (e) => { // 40ms(초당 25회)로 묶어 보내되, 멈춘 자리는 늦게라도 꼭 보냄
  const r = $("pi").getBoundingClientRect(), c = (v) => Math.min(1, Math.max(0, v));
  pnext = { t: "ptr", s: pfx, x: c((e.clientX - r.left) / r.width), y: c((e.clientY - r.top) / r.height) };
  const wait = 40 - (Date.now() - plast);
  if (wait <= 0) psend(); else if (!ptmr) ptmr = setTimeout(psend, wait);
};
$("pw").onpointerdown = (e) => { e.preventDefault(); try { $("pw").setPointerCapture(e.pointerId); } catch {} $("pw").dataset.on = 1; ptr(e); };
$("pw").onpointermove = (e) => $("pw").dataset.on && ptr(e);
$("pw").oncontextmenu = (e) => e.preventDefault();
for (const ev of ["pointerup", "pointercancel"]) $("pw").addEventListener(ev, () => { delete $("pw").dataset.on; clearTimeout(ptmr); ptmr = 0; pnext = null; plast = 0; sendMsg({ t: "ptr" }); });
// 에어 포인터(#69): 누르는 동안 devicemotion.rotationRate(도/초)를 적분. 센서·HTTPS 없으면 버튼 숨김
$("air").hidden = !(window.DeviceMotionEvent && isSecureContext);
let airOn = 0, ax, ay, asx, asy, alast;
const airMove = (e) => {
  const r = e.rotationRate, now = performance.now(); if (!r) return;
  const dt = Math.min(0.1, (now - alast) / 1000); alast = now;
  // 축은 W3C 규약: alpha=화면 수직(z), beta=오른쪽(x), gamma=위쪽(y), 오른손 법칙이라 +alpha=왼쪽, +beta=위로 듦. 화면 오른쪽 축 회전은 기기 각도별로 beta/gamma를 바꿔 씀(iOS·안드로이드 동일 규약)
  const a = ((screen.orientation?.angle ?? 0) % 360 + 360) % 360 / 90;
  const pitch = [r.beta, -r.gamma, -r.beta, r.gamma][a] || 0;
  ax += -(r.alpha || 0) * dt; ay += -pitch * dt; // 오른쪽·아래가 +
  const c = (v) => Math.min(1, Math.max(0, v));
  asx += 0.35 * (c(0.5 + ax / 40) - asx); asy += 0.35 * (c(0.5 + ay / 24) - asy); // ±20°, ±12° → 0~1, 지수평활
  pnext = { t: "ptr", s: pfx, x: asx, y: asy };
  const wait = 40 - (Date.now() - plast);
  if (wait <= 0) psend(); else if (!ptmr) ptmr = setTimeout(psend, wait);
};
const airStop = () => { if (!airOn) return; airOn = 0; removeEventListener("devicemotion", airMove); clearTimeout(ptmr); ptmr = 0; pnext = null; plast = 0; sendMsg({ t: "ptr" }); };
// iOS는 센서 권한을 탭(click) 안에서만 물을 수 있음. 손가락을 누르는 순간(pointerdown)은 허용 동작이 아니라 거절됨
const DME = /** @type {any} */ (window.DeviceMotionEvent); // requestPermission은 iOS 전용이라 표준 타입에 없음
const airLabel = (/** @type {string} */ k) => { $("air").dataset.i18n = k; $("air").textContent = tr(k); };
let airOk = !DME?.requestPermission;
if (!airOk) airLabel("airAsk");
$("air").onclick = async () => {
  if (airOk) return;
  let ok = false; try { ok = await DME.requestPermission() === "granted"; } catch {}
  if (ok) { airOk = true; airLabel("air"); } else { $("air").disabled = true; airLabel("airOff"); }
};
$("air").onpointerdown = (e) => {
  if (!airOk) return; // 첫 탭은 권한 요청용
  e.preventDefault(); try { $("air").setPointerCapture(e.pointerId); } catch {}
  airOn = Date.now(); ax = ay = 0; asx = asy = 0.5; alast = performance.now();
  addEventListener("devicemotion", airMove);
};
for (const ev of ["pointerup", "pointercancel"]) $("air").addEventListener(ev, airStop);
$("air").oncontextmenu = (e) => e.preventDefault();
$("pd").addEventListener("close", () => { airStop(); delete $("pw").dataset.on; clearTimeout(ptmr); ptmr = 0; pnext = null; sendMsg({ t: "ptr" }); });
// 다른 폰에 넘겨주기(#36): 1회용 h를 받아 QR로 보여 줌. 2분 안에 한 번만 쓸 수 있고, 넘기면 이 폰은 잠김
let hot, hOn = false;
function showHandoff(m) {
  if (!$("hd").open) return;
  const qr = qrcode(0, "M"); qr.addData(`${location.origin}/remote.html#room=${room}&t=${t}&exp=${exp}&lang=${lang()}&h=${m.h}`); qr.make();
  $("hi").src = qr.createDataURL(6); $("hi").hidden = false; $("hn").hidden = true; $("ht").textContent = tr("hText");
  clearTimeout(hot); hot = setTimeout(() => { $("hi").hidden = true; $("hn").hidden = false; $("ht").textContent = tr("hExp"); }, Math.max(0, m.until - Date.now()));
}
const askHandoff = () => { $("hi").hidden = true; $("hn").hidden = true; $("ht").textContent = tr("hMaking"); hOn = true; sendMsg({ t: "handoff" }); };
$("ho").onclick = () => { if (locked) return; $("md").close(); $("hd").showModal(); askHandoff(); };
$("hn").onclick = askHandoff;
$("hx").onclick = () => $("hd").close();
$("hd").addEventListener("close", () => { clearTimeout(hot); if (hOn) { hOn = false; sendMsg({ t: "handoff", off: true }); } });
// 언어 전환(더보기): 정적 글자는 i18n.js가 바꾸고, JS가 쓰는 글자만 여기서 다시 쓴다
const lgSet = () => { $("lko").setAttribute("aria-pressed", lang() === "ko"); $("len").setAttribute("aria-pressed", lang() === "en"); };
lgSet(); $("lko").onclick = () => setLang("ko"); $("len").onclick = () => setLang("en");
addEventListener("langchange", () => {
  lgSet(); render(); endTxt(); blackTxt(); notesTxt(); $("cs").textContent = tr(csK);
  if (locked) $("lk").textContent = tr(lkK);
  for (const b of [$("as"), $("hm"), $("lt"), $("vo")]) toggle(b, b.getAttribute("aria-pressed") === "true");
});
