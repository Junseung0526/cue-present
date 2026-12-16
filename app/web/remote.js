const h = new URLSearchParams(location.hash.slice(1));
const room = h.get("room"), t = h.get("t"), exp = h.get("exp");
const st = document.getElementById("st");
let ws, info = "", delay = 1000, black = false, fails = 0, stop = false, rt, last = 0;
const $ = (id) => document.getElementById(id);
function connect() {
  clearTimeout(rt);
  if (ws) { ws.onclose = null; ws.close(); }
  ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/rooms/${room}/ws?role=remote&t=${t}&exp=${exp}${sessionStorage[room] ? "&s=" + sessionStorage[room] : ""}`);
  ws.onopen = () => { delay = 1000; fails = 0; last = Date.now(); $("bandw").style.display = "none"; st.textContent = info || "연결됨"; };
  ws.onclose = (e) => {
    if (e.code === 4003) { stop = true; $("bandw").style.display = "none"; return (st.textContent = "이미 다른 폰이 연결됨. 발표 PC에서 'QR 다시 보기'를 누르세요"); }
    if (e.code === 4009) { stop = true; return (st.textContent = "다른 기기에서 연결됨"); }
    $("bandw").style.display = "block";
    if (++fails >= 10) { stop = true; return (st.textContent = "QR을 다시 찍어 주세요"); }
    rt = setTimeout(connect, delay); delay = Math.min(delay * 2, 10000);
  };
  ws.onmessage = (e) => {
    last = Date.now();
    if (e.data === "pong") return;
    const m = JSON.parse(e.data);
    if (m.t === "paired") return (sessionStorage[room] = m.key);
    if (m.t !== "state") return;
    st.textContent = info = `${m.page} / ${m.total}`;
    black = m.black; $("black").textContent = black ? "블랙아웃 켬" : "블랙아웃 끔"; $("black").className = black ? "on" : "";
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
const send = (t) => ws.readyState === 1 && ws.send(JSON.stringify({ t }));
// 타이머: 첫 넘기기에 시작
let t0 = 0, warned = 0;
const goal = () => (+$("min").value || 0) * 60000;
const alarm = () => navigator.vibrate ? navigator.vibrate([200, 100, 200])
  : (document.body.style.background = "#c00", setTimeout(() => (document.body.style.background = ""), 1000));
setInterval(() => {
  if (!t0) return;
  const d = Date.now() - t0, s = Math.floor(d / 1000);
  $("el").textContent = String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  const g = goal();
  if (g && warned < 1 && d >= g - 300000) { warned = 1; if (d < g) alarm(); }
  if (g && warned < 2 && d >= g) { warned = 2; alarm(); }
}, 500);
$("min").value = localStorage.min || "";
$("min").onchange = () => { localStorage.min = $("min").value; warned = 0; };
$("rst").onclick = () => { t0 = 0; warned = 0; $("el").textContent = "00:00"; };
let fsz = +localStorage.fsz || 20;
const setFs = (d) => { fsz = Math.min(48, Math.max(12, fsz + d)); localStorage.fsz = fsz; $("notes").style.fontSize = fsz + "px"; };
setFs(0); $("fm").onclick = () => setFs(-2); $("fp").onclick = () => setFs(2);
for (const k of ["prev", "next"]) $(k).onclick = () => { if (!t0) t0 = Date.now(); send(k); };
$("black").onclick = () => ws.readyState === 1 && ws.send(JSON.stringify({ t: "black", on: !black }));
connect();
// 화면 꺼짐 방지(미지원 브라우저면 무시). 탭이 다시 보이면 재요청.
const wake = () => navigator.wakeLock?.request("screen").catch(() => {});
wake(); document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && wake());
