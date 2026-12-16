import * as pdfjs from "./vendor/pdf.min.mjs";
import { isNotePdf, pdfNotes, pptxNotes, thumb } from "./notes.js";
pdfjs.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.mjs";
const $ = (id) => document.getElementById(id);
let pdf, page = 1, target = 1, ws, room, screen, remote, exp, rendering = false, rt, last = 0;
let notePdf = false, pptx = null, black = false, cur = {};
const NOPDF = "PDF 파일이 필요해요. .pptx는 노트용이라 PDF와 함께 골라 주세요";
// PDF가 아직 없으면 화면 가운데(첫 화면)에, 이미 열린 뒤엔 툴바에 사람 말로 알림
const err = (e, msg) => {
  if (pdf) return ($("info").textContent = "오류: " + e.message);
  $("msg").textContent = msg || "PDF를 읽지 못했어요. 손상됐거나 암호가 걸린 파일일 수 있어요. 다른 PDF를 골라 주세요"; $("msg").style.display = "block";
};

async function open(src, notes) {
  pdf = await pdfjs.getDocument({ isEvalSupported: false, ...src }).promise;
  pptx = notes || null;
  notePdf = $("npm").checked = await isNotePdf(pdf); // 자동 감지, 체크박스로 수동 변경
  $("msg").style.display = "none";
  document.body.classList.add("has-pdf"); $("qrw").hidden = false; poke();
  await show(1);
  await makeRoom(); // PDF를 열면 방과 QR을 바로 만든다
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
    else if (m.t === "peer") onPeer(m.on);
  };
}
// 20초마다 ping, 45초 무응답이면 끊고 재연결
setInterval(() => {
  if (ws?.readyState !== 1) return;
  if (Date.now() - last > 45000) { ws.onclose = null; ws.close(); $("warn").style.display = "block"; return connect(); }
  ws.send("ping");
}, 20000);

async function makeRoom() {
  try {
    const r = await fetch("/rooms", { method: "POST" });
    if (!r.ok) throw new Error("방 생성 실패 " + r.status);
    ({ room, screen, remote, exp } = await r.json());
  } catch (e) { return err(e); }
  if (ws) { ws.onclose = null; ws.close(); }
  const url = `${location.origin}/remote.html#room=${room}&t=${remote}&exp=${exp}`;
  const qr = qrcode(0, "M"); qr.addData(url); qr.make();
  $("qrimg").src = qr.createDataURL(6); $("copy").dataset.url = url;
  $("qr").style.display = "block";
  connect();
}
// 폰 연결 표시: 연결 2초 안내 + 초록 점. 끊김은 2.5초 안에 다시 붙으면 표시하지 않음
let peerOn = false, offT, toastT;
const toast = (txt, off) => { const t = $("toast"); t.textContent = txt; t.className = off ? "off" : ""; t.style.display = "flex"; clearTimeout(toastT); if (!off) toastT = setTimeout(() => (t.style.display = "none"), 2000); };
function onPeer(on) {
  clearTimeout(offT);
  if (on) {
    peerOn = true; $("qr").style.display = "none"; document.body.classList.add("started");
    $("peer").className = "on"; $("peers").textContent = "폰 연결됨"; toast("폰 연결됨"); sendState();
  } else if (peerOn) offT = setTimeout(() => {
    peerOn = false; $("peer").className = ""; $("peers").textContent = "폰 연결 안 됨";
    if ($("qr").style.display !== "block") toast("리모컨 끊김 - 방향키로 넘기세요", true);
  }, 2500);
}
$("qrclose").onclick = () => { $("qr").style.display = "none"; document.body.classList.add("started"); };
$("copy").onclick = async () => { try { await navigator.clipboard.writeText($("copy").dataset.url); $("copy").textContent = "복사됨"; setTimeout(() => ($("copy").textContent = "주소 복사"), 2000); } catch { $("copy").textContent = "복사 실패"; } };
$("qrbtn").onclick = () => { // 짝짓기 해제 후 QR 표시. 방이 없으면(생성 실패) 다시 만든다
  if (!room) return makeRoom();
  if (ws?.readyState === 1) ws.send('{"t":"repair"}'); $("qr").style.display = "block";
};
addEventListener("beforeunload", (e) => { if (room) { e.preventDefault(); e.returnValue = ""; } });
$("npm").onchange = () => { notePdf = $("npm").checked; show(target); };
$("full").onclick = async () => {
  const el = document.documentElement;
  try { await (el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen?.()); } catch {}
};
$("file").onchange = async (e) => {
  const fs = [...e.target.files], f = fs.find((f) => /\.pdf$/i.test(f.name)), x = fs.find((f) => /\.pptx$/i.test(f.name));
  if (!f) return err(null, NOPDF);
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
if (q && new URL(q, location.href).origin === location.origin) open({ url: q }).catch((e) => err(e));
