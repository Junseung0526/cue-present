const h = new URLSearchParams(location.hash.slice(1));
const room = h.get("room"), t = h.get("t"), exp = h.get("exp");
const st = document.getElementById("st");
let ws, info = "", delay = 1000, black = false, fails = 0, stop = false, rt, last = 0, everOpen = false, locked = false, peerLock = false, tot = 0, pg = 0;
const $ = (id) => document.getElementById(id);
const EXPIRED = "링크가 만료됐어요. PC의 QR을 다시 찍어 주세요";
// 잠금: 버튼을 막고 원인과 할 일을 보여 준다
function lock(msg, conn = "끊김") {
  locked = true; if (!info) st.textContent = ""; $("lk").textContent = msg; $("lk").hidden = false; $("bandw").style.display = "none";
  for (const k of ["prev", "next", "black", "list", "end2"]) $(k).disabled = true;
  $("conn").className = "bad"; $("cs").textContent = conn;
}
function unlock() {
  locked = peerLock = false; $("lk").hidden = true;
  for (const k of ["prev", "next", "black", "list", "end2"]) $(k).disabled = false;
  $("conn").className = "on"; $("cs").textContent = "연결됨";
}
function connect() {
  clearTimeout(rt);
  if (ws) { ws.onclose = null; ws.close(); }
  ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/rooms/${room}/ws?role=remote&t=${t}&exp=${exp}${sessionStorage[room] ? "&s=" + sessionStorage[room] : ""}`);
  ws.onopen = () => { everOpen = true; delay = 1000; fails = 0; last = Date.now(); $("bandw").style.display = "none"; }; // 연결 표시는 서버의 peer 알림을 받은 뒤
  ws.onclose = (e) => {
    if (e.code === 4003) { stop = true; return lock("이미 다른 폰이 연결됨. 발표 PC에서 'QR 다시 보기'를 누르세요"); }
    if (e.code === 4010) { stop = true; return lock("발표가 끝났어요. 수고하셨어요", "종료"); }
    if (e.code === 4009) { stop = true; return lock(e.reason === "repair" ? "발표자가 새 폰으로 바꿨습니다" : "이 폰이 다른 탭에서 다시 연결됨"); }
    if (!everOpen && ++fails >= 3) { stop = true; return lock(EXPIRED); } // 한 번도 붙은 적 없는 링크는 3번 실패하면 중단
    if (!everOpen) { rt = setTimeout(connect, delay); delay *= 2; return; }
    $("bandw").style.display = "block"; $("conn").className = "bad"; $("cs").textContent = "끊김";
    if (++fails >= 10) { stop = true; return lock("QR을 다시 찍어 주세요"); }
    rt = setTimeout(connect, delay); delay = Math.min(delay * 2, 10000);
  };
  ws.onmessage = (e) => {
    last = Date.now();
    if (e.data === "pong") return;
    const m = JSON.parse(e.data);
    if (m.t === "paired") return (sessionStorage[room] = m.key);
    if (m.t === "peer") { // 발표 PC 유무. PC가 다시 붙으면 자동으로 풀림
      if (m.on && (!locked || peerLock)) unlock();
      else if (!m.on && !locked) { peerLock = true; lock("발표 PC와 연결이 끊겼습니다. PC가 다시 붙으면 자동으로 풀려요. 계속 이러면 PC에서 PDF를 다시 열고 새 QR을 찍으세요"); }
      return;
    }
    if (m.t !== "state") return;
    if (m.page !== pg) { $("notes").scrollTop = pos = 0; pt = Date.now(); pw = 0; } // 장이 바뀌면 대본 맨 위로, 장 시간 다시 잼
    gl = m.goal || 0;
    st.textContent = info = `${m.page} / ${m.total}`; pg = m.page; tot = m.total;
    $("end").textContent = pg >= tot ? "마지막 장" : pg === 1 ? "첫 장" : "";
    $("next").setAttribute("aria-disabled", pg >= tot); $("prev").setAttribute("aria-disabled", pg <= 1);
    $("bandk").style.display = m.black ? "block" : "none";
    black = m.black; $("black").textContent = black ? "화면 가리기 켬" : "화면 가리기 끔"; $("black").className = black ? "on" : "";
    $("notes").textContent = m.notes || "";
    $("thumb").hidden = !m.thumb; if (m.thumb) $("thumb").src = m.thumb;
  };
}
// 20초마다 ping, 45초 무응답이면 끊고 재연결. 탭이 다시 보일 때 끊겨 있으면 즉시 재연결
setInterval(() => {
  if (stop || ws.readyState !== 1) return;
  if (Date.now() - last > 45000) { $("bandw").style.display = "block"; return connect(); }
  ws.send("ping");
}, 20000);
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && !stop && ws.readyState !== 1 && connect());
const sendMsg = (m) => !locked && ws?.readyState === 1 && ws.send(JSON.stringify(m));
const press = (b) => { b.classList.add("sent"); setTimeout(() => b.classList.remove("sent"), 200); }; // 누르는 즉시 눌림 표시
// 타이머: 첫 넘기기에 시작
let t0 = 0, warned = 0, pos = 0, pt = 0, pw = 0, gl = 0;
const goal = () => (+$("min").value || 0) * 60000;
const alarm = () => navigator.vibrate ? navigator.vibrate([200, 100, 200])
  : (document.body.style.background = "#c00", setTimeout(() => (document.body.style.background = ""), 1000));
setInterval(() => {
  if (!t0) return;
  const d = Date.now() - t0, s = Math.floor(d / 1000);
  $("el").textContent = String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  const g = goal();
  [g - 300000, g - 60000, g].forEach((th, i) => { // 5분 전, 1분 전, 초과. 이미 지난 시점이면 소리 없이 넘김
    if (g && warned <= i && d >= th) { warned = i + 1; if (d < th + 2000) alarm(); }
  });
  const gap = g && tot ? (pg - 1) / tot - d / g : 0; // 끝낸 장 비율 - 시간 비율
  $("pace").textContent = g ? "페이스 " + (gap > 0.1 ? "빠름" : gap < -0.1 ? "느림" : "알맞음") : "";
  $("pace").className = gap > 0.1 ? "fast" : gap < -0.1 ? "slow" : "";
  if (gl && !pw && pt && Date.now() - pt >= gl * 1000) { pw = 1; alarm(); } // 리허설 장별 목표 초과
}, 500);
$("min").value = localStorage.min || "";
$("min").onchange = () => { localStorage.min = $("min").value; warned = 0; };
$("rst").onclick = () => { t0 = 0; warned = 0; $("pace").textContent = ""; $("el").textContent = "00:00"; };
let fsz = +localStorage.fsz || 20;
const setFs = (d) => { fsz = Math.min(48, Math.max(12, fsz + d)); localStorage.fsz = fsz; $("notes").style.fontSize = fsz + "px"; };
setFs(0); $("fm").onclick = () => setFs(-2); $("fp").onclick = () => setFs(2);
for (const k of ["prev", "next"]) $(k).onclick = () => {
  if (locked || $(k).getAttribute("aria-disabled") === "true") return; // 첫/마지막 장에선 보내지 않음
  press($(k)); if (!t0) t0 = Date.now(); sendMsg({ t: k });
};
$("black").onclick = () => { if (!locked) { press($("black")); sendMsg({ t: "black", on: !black }); } };
if (!room || !t || !(Number(exp) > Date.now() / 1000)) { stop = true; lock(EXPIRED); } else connect(); // 만료는 주소의 exp로 접속 전에 판단
// 화면 꺼짐 방지(미지원 브라우저면 무시). 탭이 다시 보이면 재요청.
const wake = () => navigator.wakeLock?.request("screen").catch(() => {});
wake(); document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && wake());

// 대본 자동 스크롤: 켜면 일정 속도(px/초)로 내림. 사용자가 직접 밀면 거기서 이어서
$("sp").value = localStorage.sp || 30;
$("sp").onchange = () => (localStorage.sp = $("sp").value);
const toggle = (b, on) => { b.setAttribute("aria-pressed", on); return on; };
let autoT;
$("as").onclick = () => {
  const on = toggle($("as"), $("as").getAttribute("aria-pressed") !== "true");
  $("sp").hidden = !on; clearInterval(autoT);
  if (on) autoT = setInterval(() => {
    const n = $("notes"); if (Math.abs(n.scrollTop - pos) > 2) pos = n.scrollTop;
    n.scrollTop = pos += $("sp").value / 20;
  }, 50);
};
// 꾹 보기: 켜면 대본이 가려지고, 큰 버튼을 누르고 있는 동안만 보임
const peek = (on) => $("ni").classList.toggle("peek", on);
$("hm").onclick = () => { $("hv").hidden = !toggle($("hm"), $("hm").getAttribute("aria-pressed") !== "true"); peek(false); };
$("hv").onpointerdown = () => peek(true);
for (const ev of ["pointerup", "pointerleave", "pointercancel", "blur"]) $("hv").addEventListener(ev, () => peek(false));
$("hv").oncontextmenu = (e) => e.preventDefault();
$("hv").onkeydown = (e) => [" ", "Enter"].includes(e.key) && peek(true);
$("hv").onkeyup = () => peek(false);
// 장 목록: 번호 격자. 누르면 PC가 그 장으로
$("list").onclick = () => {
  if (locked) return;
  const g = $("grid"), f = document.createDocumentFragment();
  for (let i = 1; i <= tot; i++) { const b = document.createElement("button"); b.textContent = i; b.setAttribute("aria-label", i + "장"); if (i === pg) b.setAttribute("aria-current", "true"); f.append(b); }
  g.replaceChildren(f); $("ld").showModal();
};
$("grid").onclick = (e) => { const n = +e.target.textContent; if (e.target !== $("grid") && n) { sendMsg({ t: "go", page: n }); $("ld").close(); } };
$("ldx").onclick = () => $("ld").close();
// 발표 끝내기: 확인 뒤 PC에 알림
$("end2").onclick = () => !locked && $("ed").showModal();
$("edn").onclick = () => $("ed").close();
$("edy").onclick = () => { sendMsg({ t: "end" }); $("ed").close(); };
