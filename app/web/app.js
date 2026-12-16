import * as pdfjs from "./vendor/pdf.min.mjs";
import { isNotePdf, pdfNotes, pptxNotes, thumb } from "./notes.js";
pdfjs.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.mjs";
const $ = (id) => document.getElementById(id);
let pdf, page = 1, target = 1, ws, room, screen, remote, exp, rendering = false, rt, last = 0;
let notePdf = false, pptx = null, black = false, cur = {};
const err = (e) => ($("info").textContent = "오류: " + e.message);

async function open(src, notes) {
  pdf = await pdfjs.getDocument({ isEvalSupported: false, ...src }).promise;
  pptx = notes || null;
  notePdf = $("npm").checked = await isNotePdf(pdf); // 자동 감지, 체크박스로 수동 변경
  $("make").disabled = false;
  document.body.classList.add("has-pdf"); poke();
  await show(1);
}
async function show(n) {
  if (!pdf) return;
  target = Math.min(Math.max(1, n), pdf.numPages);
  if (rendering) return; // 렌더 중 요청은 target만 갱신, 끝나면 루프가 이어서 처리
  rendering = true;
  try {
    do {
      page = target;
      const p = await pdf.getPage(page);
      const base = p.getViewport({ scale: 1 });
      const scale = Math.min(innerWidth / base.width, innerHeight / (notePdf ? base.height / 2 : base.height)) * devicePixelRatio;
      const vp = p.getViewport({ scale });
      const h = notePdf ? vp.height / 2 : vp.height; // 노트 페이지는 위쪽 절반만 표시
      const c = $("c"); c.width = vp.width; c.height = h;
      c.style.width = vp.width / devicePixelRatio + "px"; c.style.height = h / devicePixelRatio + "px";
      await p.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
      $("info").textContent = `${page} / ${pdf.numPages}`;
      cur = { notes: pptx ? pptx[page - 1] || "" : notePdf ? await pdfNotes(p) : undefined, thumb: await thumb(pdf, page + 1, notePdf) };
    } while (page !== target);
  } catch (e) { err(e); } finally { rendering = false; }
  sendState();
}
const sendState = () => !rendering && ws?.readyState === 1 && pdf && ws.send(JSON.stringify({ t: "state", page, total: pdf.numPages, black, ...cur }));
const setBlack = (on) => { black = on; $("black").style.display = on ? "block" : "none"; sendState(); };

function connect() {
  clearTimeout(rt);
  ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/rooms/${room}/ws?role=screen&t=${screen}&exp=${exp}`);
  ws.onopen = () => { last = Date.now(); $("warn").style.display = "none"; sendState(); };
  ws.onclose = (e) => {
    if (e.code === 4009) return ($("warn").textContent = "다른 창에서 연결됨", $("warn").style.display = "block"); // 재연결하면 서로 뺏으므로 중단
    $("warn").style.display = "block"; rt = setTimeout(connect, 2000); };
  ws.onmessage = (e) => {
    last = Date.now();
    if (e.data === "pong") return;
    const m = JSON.parse(e.data);
    if (m.t === "next") show(target + 1);
    else if (m.t === "prev") show(target - 1);
    else if (m.t === "go") show(m.page);
    else if (m.t === "black") setBlack(m.on);
    else if (m.t === "hello") { $("qr").style.display = "none"; sendState(); }
  };
}
// 20초마다 ping, 45초 무응답이면 끊고 재연결
setInterval(() => {
  if (ws?.readyState !== 1) return;
  if (Date.now() - last > 45000) { ws.onclose = null; ws.close(); $("warn").style.display = "block"; return connect(); }
  ws.send("ping");
}, 20000);

$("make").onclick = async () => {
  try {
    const r = await fetch("/rooms", { method: "POST" });
    if (!r.ok) throw new Error("방 생성 실패 " + r.status);
    ({ room, screen, remote, exp } = await r.json());
  } catch (e) { return err(e); }
  if (ws) { ws.onclose = null; ws.close(); }
  const url = `${location.origin}/remote.html#room=${room}&t=${remote}&exp=${exp}`;
  const qr = qrcode(0, "M"); qr.addData(url); qr.make();
  $("qrimg").src = qr.createDataURL(6); $("qrurl").textContent = url;
  $("qr").style.display = "block"; $("qrbtn").hidden = false;
  connect();
};
$("qrclose").onclick = () => ($("qr").style.display = "none");
$("qrbtn").onclick = () => { if (ws?.readyState === 1) ws.send('{"t":"repair"}'); $("qr").style.display = "block"; }; // 짝짓기 해제 후 QR 표시
$("npm").onchange = () => { notePdf = $("npm").checked; show(target); };
$("full").onclick = async () => {
  const el = document.documentElement;
  try { await (el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen?.()); } catch {}
};
$("file").onchange = async (e) => {
  const fs = [...e.target.files], f = fs.find((f) => /\.pdf$/i.test(f.name)), x = fs.find((f) => /\.pptx$/i.test(f.name));
  if (!f) return;
  try { await open({ data: await f.arrayBuffer() }, x && (await pptxNotes(await x.arrayBuffer()))); } catch (e) { err(e); }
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
  if (!pdf) return;
  if (["ArrowRight", "PageDown", " "].includes(e.key)) { e.preventDefault(); show(target + 1); }
  else if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); show(target - 1); }
  else if (e.key === "b") setBlack(!black);
});
addEventListener("resize", () => show(target));
const q = new URLSearchParams(location.search).get("pdf");
if (q && new URL(q, location.href).origin === location.origin) open({ url: q }).catch(err);
