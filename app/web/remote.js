// @ts-check
import { forecast } from "./pace.js";
/** @import { AiStatus, FromRemote, ToRemote } from "../types/msg.js" */
const h = new URLSearchParams(location.hash.slice(1));
if (h.has("lang")) { h.delete("lang"); history.replaceState(null, "", "#" + h); } // 언어는 i18n.js가 읽고 저장함. 주소에 남기면 폰에서 바꾼 언어를 새로고침이 덮음
const room = h.get("room"), t = h.get("t"), exp = h.get("exp");
const st = /** @type {HTMLElement} */ (document.getElementById("st"));
/** @type {WebSocket | undefined} */ let ws;
/** @type {number | undefined} */ let rt;
let info = "", delay = 1000, black = false, halt = false, last = 0, everOpen = false, locked = false, peerLock = false, reco = false, tot = 0, pg = 0, endSent = false;
/** @type {(id: string) => any} */ // 요소 종류가 제각각이라 any
const $ = (id) => document.getElementById(id);
// 화면 오류 이름만 익명 수집(#59). 메시지·스택·URL은 보내지 않음. 같은 이름은 탭 세션당 한 번
const report = (/** @type {any} */ x) => { const n = typeof x?.name === "string" ? x.name : "other"; if (sessionStorage["err_" + n]) return; sessionStorage["err_" + n] = 1; fetch("/err", { method: "POST", body: JSON.stringify({ n, at: "remote" }), keepalive: true }).catch(() => {}); };
addEventListener("error", (e) => report(e.error)); addEventListener("unhandledrejection", (e) => report(e.reason));
const vib = (/** @type {VibratePattern} */ p) => !localStorage.vo && navigator.vibrate?.(p);
// 버튼 글자·상태를 한 곳에서 맞춘다(흐림 대신 글자로 표시)
/** @param {HTMLElement} b @param {string} txt @param {string} label @param {boolean} dis */
function setBtn(b, txt, label, dis) {
  b.textContent = txt; b.setAttribute("aria-disabled", String(dis));
  label ? b.setAttribute("aria-label", label) : b.removeAttribute("aria-label");
}
function render() {
  const lt = tr(peerLock ? "waiting" : "locked");
  setBtn($("prev"), locked ? lt : tr(pg === 1 ? "first" : "prev"), !locked && pg === 1 ? tr("prevNone") : "", !locked && pg === 1);
  const end = !locked && !reco && tot > 0 && pg >= tot;
  setBtn($("next"), locked ? lt : tr(reco ? "connectingS" : end ? "last" : "next"), end ? tr("nextNone") : "", end);
}
const LOCKED = ["prev", "next", "black", "list", "end2", "ptrb", "ptrq", "ho", "air", "aib", "aiy"];
// 잠금: 버튼을 막고 원인과 할 일을 보여 준다
let lkK = "", csK = "connectingS";
function lock(/** @type {string} */ msg, conn = "offline") {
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
  if (!reco) vib([200, 100, 200, 100, 200]); // 재시도마다 울리지 않게 처음 끊길 때만
  $("pd").close(); $("ld").close();
  reco = true; $("bandw").style.display = "block"; $("conn").className = "warn"; $("cs").textContent = tr(csK = "reconn"); render();
}
// 세션 키는 localStorage에 둔다: QR을 다시 찍어 새 탭으로 열어도 같은 폰이면 이어짐(#85). 넘겨받는 주소(h)는 새 폰이라 키를 보내지 않음
const wsUrl = () => `${location.origin.replace(/^http/, "ws")}/rooms/${room}/ws?role=remote&token=${t}&exp=${exp}${!h.has("h") && localStorage[/** @type {string} */ (room)] ? "&session_key=" + localStorage[/** @type {string} */ (room)] : ""}${h.get("h") ? "&h=" + h.get("h") : ""}`;
// 소켓 실패는 이유를 알 수 없어 같은 주소를 HTTP로 물어봄: 401이면 링크가 틀렸거나 만료, 그 밖(426·네트워크 오류)은 다시 시도
const badLink = () => fetch(wsUrl().replace(/^ws/, "http"), { signal: AbortSignal.timeout(2500) }).then((r) => r.status === 401, () => false);
function connect() {
  clearTimeout(rt);
  if (halt) return;
  clearTimeout(peerT);
  if (ws) { ws.onopen = ws.onmessage = ws.onclose = null; ws.close(); }
  ws = new WebSocket(wsUrl());
  ws.onopen = () => { everOpen = true; delay = 1000; last = Date.now(); reco = false; $("bandw").style.display = "none"; render(); }; // 연결 표시는 서버의 peer 알림을 받은 뒤
  ws.onclose = (e) => {
    if (e.code === 4011) return connect(); // PC가 허용함(#100): 받은 세션 키로 바로 다시 붙음
    if (e.code === 4003) { halt = true; return lock(e.reason === "denied" ? "lDenied" : e.reason === "busy" ? "lBusy" : "l4003"); }
    // 만료 10분 안쪽에 이 폰이 끝내지 않았는데 닫히면 PC가 새 방(새 QR)으로 옮긴 것(#93). 방은 4시간이라 그 사이 PC에서 끝낸 경우와는 드물게만 겹침
    if (e.code === 4010) { halt = true; return Number(exp) * 1000 - Date.now() <= 660000 && !endSent ? lock("lMoved") : lock("l4010", "ended"); }
    if (e.code === 4009) { halt = true; return lock(e.reason === "repair" ? "lRepair" : e.reason === "handoff" ? "lHand" : "lTab"); }
    if (everOpen) lost(); // 네트워크 문제는 멈추지 않고 최대 10초 간격으로 계속 다시 시도(#85)
    const me = ws;
    badLink().then((bad) => {
      if (ws !== me || halt) return;
      if (bad || Number(exp) <= Date.now() / 1000) { halt = true; return lock("expired"); }
      rt = setTimeout(connect, delay); delay = Math.min(delay * 2, 10000);
    });
  };
  ws.onmessage = (e) => {
    last = Date.now();
    if (e.data === "pong") return;
    const m = /** @type {ToRemote} */ (JSON.parse(e.data));
    if (m.t === "probe") return sendMsg(m);
    if (m.t === "paired") { localStorage[/** @type {string} */ (room)] = m.key; if (h.has("h")) { h.delete("h"); history.replaceState(null, "", "#" + h); } if (waiting) { waiting = false; connect(); } return; } // 넘겨받은 1회용 h는 주소에서 지움. 새로고침하면 세션 키로 붙음. PC가 허용했으면(#100) 닫힘을 기다리지 않고 새 키로 바로 다시 붙음
    if (m.t === "handoff") return showHandoff(m); // 넘겨주기 QR(#36)
    if (m.t === "denied") { halt = true; if (ws) { ws.onclose = null; ws.close(); } return lock(m.busy ? "lBusy" : "lDenied"); } // PC가 거부·시간초과, 또는 다른 폰이 대기 중(#100)
    if (m.t === "wait") { waiting = true; lock("lWait", "connectingS"); peerLock = true; return render(); } // PC 허용 대기(#100). 허용되면 다시 붙어 peer로 풀림
    if (m.t === "thumbs") { // 요청한 장의 썸네일(#33)
      for (const { page, img } of m.list) { tc.set(page, img); if (page === pg && $("pd").open) $("pi").src = img; const b = $("grid").children[page - 1]; if (b) thumbImg(b, img); }
      return;
    }
    if (m.t === "peer") { // 발표 PC 유무. PC가 다시 붙으면 자동으로 풀림. 끊김은 2.5초 안에 다시 붙으면 잠그지 않음(PC와 같은 유예)
      clearTimeout(peerT);
      if (m.on && (!locked || peerLock)) { const was = peerLock; unlock(); if (was) toast(tr("reconnected"), "", undefined, 2000); }
      else if (!m.on && !locked) peerT = setTimeout(() => { if (!locked) { peerLock = true; lock("lPc"); vib([200, 100, 200, 100, 200]); } }, 2500);
      return;
    }
    if (m.t === "ais") return aiStatus(m); // AI 대본 진행 상태(#73)
    if (m.t !== "state") return;
    syncSession(m);
    if (m.total !== tot) { tc.clear(); treq.clear(); } // 장 수가 바뀌면 다른 파일: 썸네일 캐시 비움
    gl = m.goal || 0;
    info = `${m.page} / ${m.total}`; st.replaceChildren(String(m.page), Object.assign(document.createElement("span"), { textContent: ` / ${m.total}` })); pg = m.page; tot = m.total;
    sg = m.sg; endTxt();
    $("bandk").style.display = m.black ? "block" : "none"; document.documentElement.classList.toggle("bk", !!m.black);
    if (m.black && !black) vib([60, 60, 60]);
    black = m.black; blackTxt(); $("black").className = black ? "on" : ""; $("black").setAttribute("aria-pressed", black);
    anyNotes ||= m.notes !== undefined; notesTxt();
    if ($("notes").textContent !== (m.notes || "")) $("notes").textContent = m.notes || "";
    $("thumb").hidden = !m.thumb; if (m.thumb) $("thumb").src = m.thumb;
    $("nx").className = (pg >= tot ? "last" : "") + (m.thumb ? "" : " nt"); $("nxn").textContent = (m.nx || pg + 1) + " / " + tot; $("nxt").textContent = typeof m.title === "string" ? m.title : "";
    $("pg").hidden = false; $("pg").setAttribute("aria-valuenow", pg); $("pg").setAttribute("aria-valuemax", tot); $("pg").firstChild.style.width = pg / tot * 100 + "%";
    clearTimeout(wt); $("late").hidden = true; render();
    if ($("pd").open) askBig();
  };
}
let waiting = false, anyNotes = false;
/** @type {number | undefined} */ let wt;
/** @type {number | undefined} */ let peerT;
/** 단계 묶음 [지금, 전체](#37) @type {[number, number] | undefined} */ let sg;
$("rc").onclick = () => { delay = 1000; connect(); };
const endTxt = () => ($("end").textContent = (pg >= tot ? tr("last") : pg === 1 ? tr("first") : "") + (sg ? (pg >= tot || pg === 1 ? " · " : "") + tr("stepN", { a: sg[0], b: sg[1] }) : ""));
const blackTxt = () => ($("black").textContent = tr(black ? "unblack" : "black"));
const notesTxt = () => ($("notes").dataset.e = tr(anyNotes ? "noteEmpty" : "noNotesYet"));
// 20초마다 ping, 45초 무응답이면 끊고 재연결. 탭이 다시 보일 때 끊겨 있으면 즉시 재연결
setInterval(() => {
  if (halt || ws?.readyState !== 1) return;
  if (Date.now() - last > 45000) { lost(); return connect(); }
  ws.send("ping");
}, 20000);
// A socket can remain OPEN after a suspended phone changes networks.
const resume = () => {
  if (halt || !room || document.hidden || ws?.readyState === 0) return;
  if (ws?.readyState !== 1) { delay = 1000; connect(); return; }
  const active = ws, before = last;
  active.send("ping");
  setTimeout(() => {
    if (!halt && !document.hidden && active === ws && active.readyState === 1 && last === before) {
      lost(); connect();
    }
  }, 1400);
};
addEventListener("online", resume);
document.addEventListener("visibilitychange", resume);
/** @param {FromRemote} m */
const sendMsg = (m) => !locked && ws?.readyState === 1 && ws.send(JSON.stringify(m));
const press = (/** @type {HTMLElement} */ b) => { // 누르는 즉시 눌림 표시(진동 없는 폰용)
  b.classList.add("sent"); setTimeout(() => b.classList.remove("sent"), 150);
  if (b.id !== "black") { $("st").classList.add("sent"); setTimeout(() => $("st").classList.remove("sent"), 300); }
};
// 5초짜리 알림. label이 있으면 되돌리기 버튼을 붙인다
/** @type {number | undefined} */ let tt;
/** @param {string} msg @param {string} [label] @param {() => void} [fn] */
function toast(msg, label, fn, ms = 5000) {
  const e = $("toast"); e.replaceChildren(msg + " ");
  if (label) { const b = document.createElement("button"); b.textContent = label; b.onclick = () => { fn?.(); e.hidden = true; }; e.append(b); }
  e.hidden = false; clearTimeout(tt); tt = setTimeout(() => (e.hidden = true), ms);
}
let run = 0;
let session = "";
/** @type {[number, number, number] | undefined} */
let pace;
/** @param {import("../types/msg.js").State} m */
function syncSession(m) {
  const changed = !!m.session && session !== m.session;
  if (changed && m.session) {
    const previous = session || sessionStorage["deck:" + room];
    if (previous && previous !== m.session) {
      setT0(0);
      warned = pg = 0;
      anyNotes = false;
      $("ld").close(); $("pd").close(); $("grid").replaceChildren();
      $("pi").removeAttribute("src"); $("thumb").removeAttribute("src");
      $("toast")?.setAttribute("hidden", "");
      tc.clear();
      treq.clear();
      for (const id of ["rem", "pace", "forecast", "gt", "tmsg"]) $(id).textContent = "";
      $("el").textContent = "00:00";
    }
    run = 0;
    session = m.session;
    try { sessionStorage["deck:" + room] = session; } catch {}
  }
  if (changed && m.minutes === undefined) {
    // 일반 자료에만 폰의 기본값을 적용한다. 프로젝트의 명시적인 0은 목표 해제다.
    $("min").value = localStorage.min || "";
    if (+$("min").value > 0) sendDuration();
  } else if (m.minutes !== undefined && +$("min").value !== m.minutes && document.activeElement !== $("min")) {
    $("min").value = m.minutes || "";
    warned = 0;
  }
  const now = Date.now();
  if (m.page !== pg) {
    if ($("pd").open) stopTouch();
    scr().scrollTop = pos = 0;
    pt = now;
    pw = 0;
    if (!m.clock && pg && !t0) setT0(pt);
  }
  // 중계기가 보관한 기본 state에는 세션과 페이스가 없다. PC가 보낸 최신 상태에서만 복원한다.
  if (!m.session) return;
  if (m.clock) {
    const [id, elapsed, slide] = m.clock;
    if (id !== run || changed) {
      warned = pw = 0;
      $("el").textContent = pad(Math.floor(elapsed / 1000));
      for (const k of ["rem", "pace", "forecast", "gt", "tmsg"]) $(k).textContent = "";
    }
    run = id;
    setT0(id ? now - elapsed : 0);
    pt = id ? now - slide : 0;
    $("startClock").hidden = !!id;
    $("elapsedLabel").hidden = !id;
  }
  pace = m.pace;
}

function sendDuration() {
  const minutes = Math.max(0, Math.min(1440, Math.round(+$("min").value || 0)));
  $("min").value = minutes || "";
  if (session) sendMsg({ t: "duration", session, minutes });
}

let t0 = +sessionStorage["t0:" + room] || 0, warned = 0, pos = 0, pt = 0, pw = 0, gl = 0; // 새로고침해도 경과 시간이 이어지게 탭에 저장(#89)
const setT0 = (/** @type {number} */ v) => { t0 = v; try { sessionStorage["t0:" + room] = v; } catch {} };
const goal = () => (+$("min").value || 0) * 60000;
const pad = (/** @type {number} */ s) => String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
const mss = (/** @type {number} */ s) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
/** @type {number | undefined} */ let at;
const alarm = (/** @type {string} */ msg) => { // 진동 + 시간 줄 바탕을 1초 바꾸고 문구 표시(진동 없는 폰용)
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
  $("pace").textContent = !pace && g ? tr("pace", { p: tr(gap > 0.1 ? "fast" : gap < -0.1 ? "slow" : "fine") }) : "";
  $("pace").className = gap > 0.1 ? "fast" : gap < -0.1 ? "slow" : "";
  if (pace) {
    const { finish, gap } = forecast(pace, s, Math.floor((Date.now() - pt) / 1000), g / 1000);
    const ko = lang() === "ko";
    const baseline = ko ? (g ? "목표" : "연습") : (g ? "target" : "rehearsal");
    const delta = (gap > 0 ? "+" : gap < 0 ? "−" : "±") + mss(Math.abs(gap));
    const label = ko ? "예상 종료" : "Est. total";
    $("forecast").textContent = label + " " + mss(finish) + " · " + baseline + " " + delta;
    $("forecast").className = gap > 0 ? "slow" : "";
  } else $("forecast").textContent = "";
  $("gt").textContent = gl && pt ? tr("thisSlide", { a: mss(Math.floor((Date.now() - pt) / 1000)), b: mss(gl) }) : "";
  if (gl && !pw && pt && Date.now() - pt >= gl * 1000) { pw = 1; alarm(tr("goalOver")); } // 리허설 장별 목표 초과
}, 500);
$("min").value = localStorage.min || "";
$("min").onchange = () => { sendDuration(); localStorage.min = $("min").value; warned = 0; };
/** @param {import("../types/msg.js").Timer["action"]} action */
function timerCommand(action) {
  if (!session || locked || reco || ws?.readyState !== 1) return false;
  sendMsg({ t: "timer", session, action });
  return true;
}
$("startClock").onclick = () => timerCommand("start");
$("rst").onclick = () => {
  if (!timerCommand("reset")) return;
  const deck = session, page = pg;
  $("md").close();
  toast(tr("resetDone"), tr("undo"), () => {
    if (session === deck && page === pg) timerCommand("undo");
  });
};
let fz = +localStorage.fz || 1.25;
const setFz = (/** @type {number} */ d) => {
  const el = $("notes"), span = el.scrollHeight - el.clientHeight;
  const progress = span > 0 ? el.scrollTop / span : 0;
  fz = Math.min(3, Math.max(0.875, fz + d)); localStorage.fz = fz; el.style.fontSize = fz + "rem";
  if (d && span > 0) el.scrollTop = pos = progress * (el.scrollHeight - el.clientHeight);
};
setFz(0); $("fm").onclick = () => setFz(-0.125); $("fp").onclick = () => setFz(0.125);
/** @type {Record<string, number>} */ const tap = {};
for (const k of /** @type {("prev" | "next")[]} */ (["prev", "next"])) $(k).onclick = () => {
  if (locked) return;
  if (reco || $(k).getAttribute("aria-disabled") === "true") return vib(200); // 연결 중이거나 첫/마지막 장이면 보내지 않음
  const n = Date.now(); if (n - (tap[k] || 0) < 150) return; tap[k] = n; // 같은 버튼 이중 탭(손 떨림)만 무시. 빠른 연타는 보냄
  press($(k)); vib(k === "next" ? 30 : [30, 60, 30]); sendMsg({ t: k });
  clearTimeout(wt); wt = setTimeout(() => ($("late").hidden = false), 1000); // 1초 안에 PC 응답이 없으면 알림
};
$("black").onclick = () => { if (!locked) { press($("black")); sendMsg({ t: "black", on: !black }); } };
if (!room) { halt = true; document.body.classList.add("cf"); $("cf").hidden = false; $("ci").focus(); } // 주소에 방이 없으면 6자리 코드 입력(#31)
else if (!t || !(Number(exp) > Date.now() / 1000)) { halt = true; lock("expired"); } else connect(); // 만료는 주소의 exp로 접속 전에 판단
$("cf").onsubmit = async (/** @type {Event} */ e) => { // 성공하면 QR 링크와 같은 주소로 다시 열어 같은 경로로 연결
  e.preventDefault(); $("ce").textContent = "";
  try {
    const r = await fetch("/codes/claim", { method: "POST", body: JSON.stringify({ code: $("ci").value }) });
    if (!r.ok) return ($("ce").textContent = tr(r.status === 429 ? "cfMany" : r.status === 410 ? "cfPaired" : "cfBad"));
    const j = await r.json();
    location.replace(`#room=${j.room}&t=${j.remote}&exp=${j.exp}${j.h ? "&h=" + j.h : ""}`); location.reload(); // h: PC의 넘겨받기 창(#100)
  } catch { $("ce").textContent = tr("cfNet"); }
};
// 화면 꺼짐 방지(미지원 브라우저면 무시). 탭이 다시 보이면 재요청.
const wake = () => navigator.wakeLock?.request("screen").catch(() => {});
wake(); document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && wake());

// 더보기 시트
const toggle = (/** @type {HTMLElement} */ b, /** @type {boolean} */ on) => { b.setAttribute("aria-pressed", String(on)); /** @type {HTMLElement} */ (b.querySelector(".sw")).textContent = tr(on ? "on" : "off"); return on; };
const flip = (/** @type {HTMLElement} */ b) => toggle(b, b.getAttribute("aria-pressed") !== "true");
$("more").onclick = () => $("md").showModal();
$("mdx").onclick = () => $("md").close();
const light = (/** @type {boolean} */ on) => { document.documentElement.classList.toggle("light", on); toggle($("lt"), on); /** @type {HTMLMetaElement} */ (document.querySelector("meta[name=theme-color]")).content = on ? "#f5f5f6" : "#101011"; };
light(!!localStorage.light);
$("lt").onclick = () => { localStorage.light = localStorage.light ? "" : "1"; light(!!localStorage.light); };
toggle($("vo"), !!localStorage.vo);
$("vo").onclick = () => { localStorage.vo = localStorage.vo ? "" : "1"; toggle($("vo"), !!localStorage.vo); };
// 대본 자동 스크롤: 켜면 일정 속도(px/초)로 내림. 사용자가 직접 밀면 거기서 이어서. 확대 모드에선 페이지를 내림
const zoomed = matchMedia("(max-width:359px),(orientation:portrait) and (max-height:500px)");
const scr = () => (zoomed.matches ? document.scrollingElement : $("notes"));
$("sp").value = localStorage.sp || 30;
$("sp").onchange = () => (localStorage.sp = $("sp").value);
let autoT = 0, lastFrame = 0, resumeAt = 0, touching = false;
const pauseScroll = () => { touching = false; resumeAt = performance.now() + 1100; };
$("notes").addEventListener("pointerdown", () => { touching = true; });
for (const event of ["pointerup", "pointercancel", "blur"]) addEventListener(event, () => { if (touching) pauseScroll(); });
$("notes").addEventListener("wheel", pauseScroll, { passive: true });
/** @param {number} now */
function scrollFrame(now) {
  const n = scr(), dt = Math.max(0, Math.min(80, now - lastFrame));
  lastFrame = now;
  if (Math.abs(n.scrollTop - pos) > 2) {
    pos = n.scrollTop;
    resumeAt = now + 1100;
  }
  if (!touching && now >= resumeAt && !document.hidden && !locked && !$("md").open && !$("ld").open && !$("pd").open) {
    const max = Math.max(0, n.scrollHeight - n.clientHeight);
    pos = Math.min(max, pos + Number($("sp").value) * dt / 1000);
    n.scrollTop = pos;
  }
  autoT = requestAnimationFrame(scrollFrame);
}
$("as").onclick = () => {
  const on = flip($("as"));
  $("sp").hidden = $("stp").hidden = !on;
  cancelAnimationFrame(autoT);
  if (on) { pos = scr().scrollTop; lastFrame = performance.now(); autoT = requestAnimationFrame(scrollFrame); }
};
$("list2").onclick = () => { $("md").close(); $("list").click(); };
$("fm2").onclick = () => $("fm").click(); $("fp2").onclick = () => $("fp").click();
$("stp").onclick = () => $("as").click();
// 누를 때만 노트 보기: 켜면 대본이 가려지고, 큰 버튼을 누르고 있는 동안만 보임
const peek = (/** @type {boolean} */ on) => $("ni").classList.toggle("peek", on);
$("hm").onclick = () => { $("hv").hidden = !flip($("hm")); peek(false); };
$("hv").onpointerdown = () => peek(true);
for (const ev of ["pointerup", "pointerleave", "pointercancel", "blur"]) $("hv").addEventListener(ev, () => peek(false));
$("hv").oncontextmenu = (/** @type {Event} */ e) => e.preventDefault();
$("hv").onkeydown = (/** @type {KeyboardEvent} */ e) => [" ", "Enter"].includes(e.key) && peek(true);
$("hv").onkeyup = () => peek(false);
// 장 목록: 썸네일 + 번호 격자. 누르면 PC가 그 장으로
// 썸네일(#33): 보이는 칸 중 이미지 없는 장을 8장 묶음으로 200ms에 1개까지 요청. 응답이 없는 장은 3초 뒤 다시 요청
const tc = new Map(), treq = new Map(), tvis = new Set(); let tlast = 0, ttm = 0;
const thumbImg = (/** @type {HTMLElement} */ b, /** @type {string} */ src) => { if (b.querySelector("img")) return; const i = document.createElement("img"); i.alt = ""; i.src = src; /** @type {HTMLElement} */ (b.firstChild).append(i); };
function thumbAsk() {
  clearTimeout(ttm); ttm = 0;
  const now = Date.now(), need = (/** @type {number} */ p) => p <= tot && !tc.has(p) && now - (treq.get(p) || 0) > 3000, p = [...tvis].sort((a, b) => a - b).find(need);
  // 응답이 빠진 장은 스크롤이 멈춰도 3초 뒤 다시 요청
  if (!p) { if ($("ld").open && [...tvis].some((v) => v <= tot && !tc.has(v))) ttm = setTimeout(thumbAsk, 1000); return; }
  if (now - tlast < 200) return (ttm = setTimeout(thumbAsk, 200 - (now - tlast)));
  let n = 1; while (n < 8 && need(p + n)) n++;
  for (let i = 0; i < n; i++) treq.set(p + i, now);
  tlast = now; sendMsg({ t: "thumbs", from: p, n });
  ttm = setTimeout(thumbAsk, 200);
}
const tio = new IntersectionObserver((es) => { for (const e of es) tvis[e.isIntersecting ? "add" : "delete"](Number(/** @type {HTMLElement} */ (e.target).dataset.n)); thumbAsk(); });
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
$("grid").onclick = (/** @type {Event & { target: HTMLElement }} */ e) => {
  const b = e.target.closest("button"), n = Number(b?.dataset.n), old = pg;
  if (!n) return;
  sendMsg({ t: "go", page: n }); $("ld").close();
  if (n !== old) toast(tr("wentTo", { n }), tr("backTo", { n: old }), () => sendMsg({ t: "go", page: old }));
};
$("ldx").onclick = () => $("ld").close();
// 발표 끝내기: 확인 뒤 PC에 알림
$("end2").onclick = () => { if (!locked) { $("md").close(); $("ed").showModal(); } };
$("edn").onclick = () => $("ed").close();
$("edy").onclick = () => { endSent = true; sendMsg({ t: "end" }); $("ed").close(); };
// 레이저 포인터(#35): 현재 장 큰 미리보기를 짚는 동안 좌표(0~1)를 30ms 간격으로 보냄. 떼면 끄기
const askBig = () => { $("pi").src = tc.get(pg) || ""; sendMsg({ t: "thumbs", from: pg, n: 1, big: true }); };
$("ptrb").onclick = $("ptrq").onclick = () => { if (locked) return; $("md").close(); $("pd").showModal(); askBig(); };
$("pdx").onclick = () => $("pd").close();
let pfx = ["spot", "trail"].includes(localStorage.ptrs) ? localStorage.ptrs : "dot"; // 레이저 효과(#68)
const setFx = () => { for (const b of $("pfx").children) b.setAttribute("aria-pressed", b.dataset.s === pfx); };
setFx();
$("pfx").onclick = (/** @type {Event & { target: HTMLElement }} */ e) => { const s = e.target.dataset?.s; if (!s) return; pfx = localStorage.ptrs = s; setFx(); };
let plast = 0, ptmr = 0;
/** @type {FromRemote | null} */ let pnext = null;
const psend = () => { ptmr = 0; plast = Date.now(); if (pnext) sendMsg(pnext); pnext = null; };
const PTR_MS = 30; // 초당 약 33회로 묶어 보냄(서버 한도 초당 40). 멈춘 자리는 늦게라도 꼭 보냄
const ptr = (/** @type {PointerEvent} */ e) => {
  const r = $("pi").getBoundingClientRect(), c = (/** @type {number} */ v) => Math.min(1, Math.max(0, v));
  if (!r.width || !r.height || !$("pi").naturalWidth) return;
  pnext = { t: "ptr", s: pfx, x: c((e.clientX - r.left) / r.width), y: c((e.clientY - r.top) / r.height) };
  const wait = PTR_MS - (Date.now() - plast);
  if (wait <= 0) psend(); else if (!ptmr) ptmr = setTimeout(psend, wait);
};
$("pw").onpointerdown = (/** @type {PointerEvent} */ e) => { e.preventDefault(); try { $("pw").setPointerCapture(e.pointerId); } catch {} $("pw").dataset.on = 1; ptr(e); };
$("pw").onpointermove = (/** @type {PointerEvent} */ e) => $("pw").dataset.on && ptr(e);
$("pw").oncontextmenu = (/** @type {Event} */ e) => e.preventDefault();
function stopTouch() {
  if (!$("pw").dataset.on) return;
  delete $("pw").dataset.on;
  clearTimeout(ptmr); ptmr = 0; pnext = null; plast = 0; sendMsg({ t: "ptr" });
}
for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) $("pw").addEventListener(ev, stopTouch);
document.addEventListener("visibilitychange", () => { if (document.hidden) { stopTouch(); peek(false); } });
// 에어 포인터(#69): deviceorientation(OS가 자이로·가속도를 합친 폰 방향)으로 가리키는 방향을 구함. 회전 속도를 쌓는 방식과 달리 오차가 쌓이지 않음(좌우는 나침반 없이 조금 흐를 수 있음). 센서·HTTPS 없으면 버튼 숨김
// 첫 누름 때 가리키는 방향을 화면 가운데로 잡음. 레이저 창이 열려 있는 동안은 뗐다 다시 눌러도 가리키는 곳에 점이 뜸.
// 창을 닫았다 열거나 "다시 맞추기"를 누르면 가운데를 다시 잡음
$("air").hidden = !(window.DeviceOrientationEvent && isSecureContext);
let airOn = 0, airTrack = false, airHold = false, needRef = false, axisY = true, sx = 0.5, sy = 0.5, so = 0, to = 0;
/** @type {number[]} */ let f0 = [0, 1, 0], e1 = [1, 0, 0], e2 = [0, 0, 1];
const RAD = Math.PI / 180, SW = 2 * Math.tan(25 * RAD), SH = 2 * Math.tan(15 * RAD); // 가운데에서 좌우 25°, 상하 15°면 화면 끝
const dot = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (/** @type {number[]} */ a) => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return a.map((v) => v / n); };
// 1€ 필터(Casiez 2012): 천천히 움직일 땐 많이 걸러 손떨림을 없애고, 빠를 땐 적게 걸러 늦지 않게. 값은 출발값이라 실기기로 다듬을 것
const euro = (minC = 1, beta = 12, dC = 1) => { // beta를 키워 움직일 때 늦게 따라오던 지연을 줄임(좌표가 0~1이라 2는 너무 작았음)
  let x = NaN, dx = 0, t = 0;
  const al = (/** @type {number} */ fc, /** @type {number} */ dt) => 1 / (1 + 1 / (2 * Math.PI * fc * dt));
  return { reset() { x = NaN; }, f(/** @type {number} */ v, /** @type {number} */ now) {
    if (Number.isNaN(x)) { x = v; dx = 0; t = now; return v; }
    const dt = Math.max(1e-3, (now - t) / 1000); t = now;
    dx += al(dC, dt) * ((v - x) / dt - dx);
    return (x += al(minC + beta * Math.abs(dx), dt) * (v - x));
  } };
};
const fX = euro(), fY = euro();
const airMove = (/** @type {DeviceOrientationEvent} */ e) => {
  if (e.alpha == null || e.beta == null || e.gamma == null) return;
  // 명세의 Z-X'-Y'' 회전으로 폰 윗변(y)·화면 앞(z) 축을 세계 좌표(z=위)로 옮김. 각도 대신 벡터로 다뤄 짐벌락이 없음
  const cA = Math.cos(e.alpha * RAD), sA = Math.sin(e.alpha * RAD), cB = Math.cos(e.beta * RAD), sB = Math.sin(e.beta * RAD), cG = Math.cos(e.gamma * RAD), sG = Math.sin(e.gamma * RAD);
  // 가리키는 축은 하나만: 리모컨처럼 쥐면 윗변(y), 세워 쥐면 뒷면(-z). 두 축을 섞으면 손목만 비틀어도 좌우로 샘
  if (needRef) axisY = Math.abs(sB) < 0.7;
  const f = axisY ? [-sA * cB, cA * cB, sB] : [-(cA * sG + sA * sB * cG), -(sA * sG - cA * sB * cG), -cB * cG];
  if (needRef) { // 지금 가리키는 방향 = 화면 가운데. 그 방향에 수직인 평면(오른쪽 e1, 위 e2)에 투영(tan 대응)
    needRef = false; f0 = f; e1 = norm([f[1], -f[0], 0]); e2 = [e1[1] * f[2] - e1[2] * f[1], e1[2] * f[0] - e1[0] * f[2], e1[0] * f[1] - e1[1] * f[0]];
    so = to = 0; fX.reset(); fY.reset();
  }
  const d = dot(f, f0); if (d <= 0.01) return; // 화면 반대쪽을 가리킴
  const s = dot(f, e1) / d, t = dot(f, e2) / d;
  let rx = 0.5 + (s - so) / SW, ry = 0.5 - (t - to) / SH;
  if (airOn) { // 화면 끝을 넘어 밀면 기준을 같이 밀어 둠: 센서가 조금씩 흐른 만큼을 사용자가 끝에서 밀며 자연스럽게 바로잡음
    if (rx > 1) { so += (rx - 1) * SW; rx = 1; } else if (rx < 0) { so += rx * SW; rx = 0; }
    if (ry > 1) { to -= (ry - 1) * SH; ry = 1; } else if (ry < 0) { to -= ry * SH; ry = 0; }
  }
  sx = fX.f(rx, e.timeStamp); sy = fY.f(ry, e.timeStamp);
  if (!airOn) return;
  pnext = { t: "ptr", s: pfx, x: c01(sx), y: c01(sy) };
  const wait = PTR_MS - (Date.now() - plast);
  if (wait <= 0) psend(); else if (!ptmr) ptmr = setTimeout(psend, wait);
};
const c01 = (/** @type {number} */ v) => Math.min(1, Math.max(0, v));
const track = (/** @type {boolean} */ on) => {
  if (on === airTrack) return; airTrack = on;
  if (on) addEventListener("deviceorientation", airMove); else removeEventListener("deviceorientation", airMove);
};
// 단계: ask(iOS 권한) → aim(가운데 잡기) → go
const AIR_LABEL = { ask: "airAsk", aim: "airAim", go: "air", hold: "airHold", off: "airOff" };
let airStep = "aim";
const airLabel = (/** @type {keyof typeof AIR_LABEL} */ k) => { const v = AIR_LABEL[k]; $("air").dataset.i18n = v; $("air").textContent = tr(v); };
const setStep = (/** @type {keyof typeof AIR_LABEL} */ k) => { airStep = k; airLabel(k); $("airr").hidden = k !== "go"; };
const airStop = () => { if (!airOn) return; airOn = 0; airHold = false; airLabel("go"); clearTimeout(ptmr); ptmr = 0; pnext = null; plast = 0; sendMsg({ t: "ptr" }); };
const airEnd = () => { airStop(); track(false); if (airStep === "go") setStep("aim"); };
// iOS는 센서 권한을 탭(click) 안에서만 물을 수 있음. 손가락을 누르는 순간(pointerdown)은 허용 동작이 아니라 거절됨
const DOE = /** @type {any} */ (window.DeviceOrientationEvent); // requestPermission은 표준 타입에 없음
setStep(DOE?.requestPermission ? "ask" : "aim");
$("air").onclick = async () => {
  if (airStep === "ask") {
    let ok = false; try { ok = await DOE.requestPermission() === "granted"; } catch {}
    if (ok) setStep("aim"); else { $("air").disabled = true; setStep("off"); }
  }
};
$("air").onpointerdown = (/** @type {PointerEvent} */ e) => {
  if (airStep !== "go" && airStep !== "aim") return; // 권한·맞추기 단계는 탭(click)으로 처리
  e.preventDefault(); try { $("air").setPointerCapture(e.pointerId); } catch {}
  if (airStep === "aim") { track(true); needRef = true; setStep("go"); } // 다음 방향 값이 오면 그 방향 = 가운데
  if (airOn) return; // 홀드 중 다시 누름: 뗄 때 끔
  airOn = Date.now();
};
$("air").addEventListener("pointerup", () => {
  if (airOn && !airHold && Date.now() - airOn < 300) { airHold = true; airLabel("hold"); return; } // 짧은 탭 → 홀드
  airStop();
});
$("air").addEventListener("pointercancel", airStop);
$("airr").onclick = () => { airStop(); track(false); setStep("aim"); };
// 다른 앱에 다녀오면 iOS가 센서를 다시 켜며 기준이 바뀔 수 있어 가운데를 다시 잡게 함
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && airStep === "go") { airStop(); track(false); setStep("aim"); } }); // shortcut: 폰을 가로로 들고 가리키는 경우는 따로 처리 안 함(세로 기준 f=y-z). 요청 있으면 screen.orientation으로 축 바꾸기
$("air").oncontextmenu = (/** @type {Event} */ e) => e.preventDefault();
$("pd").addEventListener("close", () => { airEnd(); delete $("pw").dataset.on; clearTimeout(ptmr); ptmr = 0; pnext = null; sendMsg({ t: "ptr" }); });
// 다른 폰에 넘겨주기(#36): 1회용 h를 받아 QR로 보여 줌. 2분 안에 한 번만 쓸 수 있고, 넘기면 이 폰은 잠김
/** @type {number | undefined} */ let hot;
let hOn = false;
function showHandoff(/** @type {{ h: string, until: number }} */ m) {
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
// AI 대본(#73): 폰에서 동의를 받고 PC에 부탁. 파일은 PC에 있어 생성은 PC가 하고, 대본은 노트로(state) 옴
fetch("/script").then((r) => ($("aib").hidden = r.status !== 204)).catch(() => {});
let aiT0 = 0, aiIv = 0, aiCt = 0;
const aiRunning = () => {
  if (aiIv) return; aiT0 = Date.now(); $("aist").classList.add("busy"); $("aiy").disabled = true;
  const tick = () => {
    const sec = Math.round((Date.now() - aiT0) / 1000);
    if (sec > 200) return aiStatus({ t: "ais", s: "fail" }); // PC가 끊겨 답이 없을 때(학과 서버 대기는 최대 90초)
    $("aist").textContent = tr("aiWait") + "\u00a0" + tr("aiSec", { s: sec }); // 초 표시만 따로 줄바꿈되지 않게
  };
  tick(); aiIv = setInterval(tick, 1000); // 몇 초째인지 보여 멈춘 게 아님을 알림
};
const aiStatus = (/** @type {AiStatus} */ m) => {
  if (m.s === "run") return aiRunning();
  clearInterval(aiIv); aiIv = 0; $("aist").classList.remove("busy"); $("aiy").disabled = locked;
  const k = /** @type {Record<string, string>} */ ({ done: "aiDone", fail: "aiFail", busy: "aiBusy", many: "aiMany", off: "aiOff", notext: "aiNoText" })[m.s];
  $("aist").textContent = tr(k, { a: m.a ?? 0 });
  if (m.s === "done") { vib(30); clearTimeout(aiCt); aiCt = setTimeout(() => $("aid").close(), 2000); }
};
$("aib").onclick = () => { if (locked) return; $("md").close(); if (!aiIv) $("aist").textContent = ""; $("aid").showModal(); };
$("aiy").onclick = () => { // ws.send는 값을 돌려주지 않아 연결 상태로 판단
  if (locked || aiIv) return; if (ws?.readyState !== 1) return ($("aist").textContent = tr("aiFail"));
  sendMsg(/** @satisfies {FromRemote} */ ({ t: "ai" })); aiRunning();
};
$("aix").onclick = () => $("aid").close();
// 대화상자 닫기: 바깥 탭, 아래로 쓸어내리기(레이저·입력칸에서 시작하면 제외)
for (const id of ["md", "ld", "pd", "hd", "ed", "aid"]) {
  const d = $(id);
  /** @type {number | null} */ let y0 = null;
  let dy = 0;
  const reset = () => { d.style.transition = ""; d.style.transform = ""; };
  d.addEventListener("click", (/** @type {MouseEvent} */ e) => {
    const r = d.getBoundingClientRect();
    if (e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) d.close();
  });
  d.addEventListener("touchstart", (/** @type {TouchEvent} */ e) => {
    y0 = d.scrollTop <= 0 && !/** @type {HTMLElement} */ (e.target).closest("#air, #pw, input, [data-noswipe]") ? e.touches[0].clientY : null; dy = 0; d.style.transition = "";
  }, { passive: true });
  d.addEventListener("touchmove", (/** @type {TouchEvent} */ e) => {
    if (y0 === null) return;
    dy = e.touches[0].clientY - y0;
    if (dy <= 0) { y0 = null; reset(); return; }
    d.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  const end = () => {
    if (y0 === null) return; y0 = null;
    if (dy > 90) d.close(); else { d.style.transition = "transform .15s"; d.style.transform = ""; }
  };
  d.addEventListener("touchend", end, { passive: true });
  d.addEventListener("touchcancel", end, { passive: true });
  d.addEventListener("close", reset);
}
