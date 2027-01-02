// @ts-check
// PC 발표 화면: 문서 열기·그리기·썸네일·레이저 포인터·키보드·웹 슬라이드. 방은 room.js, 시간 기록은 rehearsal.js, AI 대본은 ai.js(#105)
import * as pdfjs from "./vendor/pdf.min.mjs";
import { docxText, groups, isNotePdf, pdfNotes, pptxNotes, scriptNotes, thumb } from "./notes.js";
import { deckUrl, webDeck } from "./web-deck.js";
import { $, demo, doc, err, hooks, nextStart, toast } from "./state.js";
import { makeRoom, net, send, sendState } from "./room.js";
import { attachProject, readProject } from "./project.js";
import { finish, loadHistory, resetRec, armRec, clock, timer, turn } from "./rehearsal.js";
import { aiReq, aiReset, matchAsk, mix } from "./ai.js";
const newSession = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
pdfjs.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.mjs";
// 화면 오류 이름만 익명 수집(#59). 메시지·스택·URL은 보내지 않음. 같은 이름은 탭 세션당 한 번
const report = (/** @type {any} */ x) => { const n = typeof x?.name === "string" ? x.name : "other"; if (sessionStorage["err_" + n]) return; sessionStorage["err_" + n] = 1; fetch("/err", { method: "POST", body: JSON.stringify({ n, at: "pc" }), keepalive: true }).catch(() => {}); };
addEventListener("error", (e) => report(e.error)); addEventListener("unhandledrejection", (e) => { if (e.reason?.name === "AbortError") return e.preventDefault(); report(e.reason); }); // AbortError: 이전 문서를 닫을 때(pdf.js destroy) 진행 중이던 내부 요청이 끊긴 것. 사용자 영향 없음

/** @param {{ doc?: import("./state.js").Doc, data?: ArrayBuffer, url?: string, files?: File[], project?: import("./project.js").Manifest }} src @param {import("./state.js").Notes | null} [notes] */
async function open(src, notes) {
  const old = doc.pdf, pdf = src.doc || /** @type {import("./state.js").Doc} */ (await pdfjs.getDocument({ isEvalSupported: false, ...(src.url ? { url: src.url } : { data: src.data }) }).promise); // src.doc: PPTX·이미지 어댑터(#96)
  const m = src.project;
  if (m && m.pages !== pdf.numPages) {
    await pdf.destroy?.();
    throw new Error(tr("cueInvalid"));
  }
  const notePdf = !pdf.noNote && (m?.notePdf ?? await isNotePdf(pdf));
  deck?.stop();
  deck = null;
  document.body.classList.remove("web");
  doc.pdf = pdf;
  doc.cur = {}; doc.curNt = undefined; doc.page = doc.target = 1;
  $("links").replaceChildren();
  trail.length = 0; onPtr({ t: "ptr" });
  doc.session = newSession();
  doc.minutes = m?.minutes;
  if (old !== pdf) old?.destroy?.().catch(() => {}); // 이전 pdf.js 문서의 워커·메모리를 놓음. PPTX·이미지 어댑터는 destroy가 없어 건너뜀
  doc.pptx = notes || null;
  tcache.clear(); doc.grp = null; titles = {}; outline = null; resetRec(); $("rh").style.display = "none"; doc.fp = m ? "" : pdf.fingerprints?.[0] || "";
  aiReset();
  if (m) doc.aiNotes = m.ai;
  loadHistory(m?.history);
  doc.notePdf = $("npm").checked = notePdf; // 자동 감지, 체크박스로 수동 변경
  $("msg").style.display = "none";
  document.body.classList.add("has-pdf"); $("qrw").hidden = false; poke();
  await show(1); calcGroups();
  attachProject(src.files ?? []);
  if (doc.pptx && doc.pptx.length !== pdf.numPages) { toast(tr("mismatch", { a: doc.pptx.length, b: pdf.numPages }), false, 9000); $("toast").className = "warn"; matchAsk(); }
  await makeRoom(); // PDF를 열면 방과 QR을 바로 만든다
}
// 단계 묶음(#37): 백그라운드로 한 번 계산. 끝나면 현재 장 다시 그려 다음 묶음 썸네일을 반영
async function calcGroups() {
  const d = doc.pdf, np = doc.notePdf;
  try { const g = await groups(d, np); if (d === doc.pdf && np === doc.notePdf) { doc.grp = g; show(doc.target); } } catch {}
}
// PDF 안 http(s) 링크를 canvas 위에 투명 링크로 얹음(#37). 노트 PDF는 위쪽 절반만
function showLinks(/** @type {any[]} */ a, /** @type {any} */ vp, /** @type {number} */ w, /** @type {number} */ h) {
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
/** @type {Record<number, string | undefined>} */ let titles = {};
/** @type {Record<number, string> | null} */ let outline = null;
async function chTitle(/** @type {number} */ n) {
  const pdf = /** @type {import("./state.js").Doc} */ (doc.pdf);
  if (n > pdf.numPages) return undefined;
  if (!(n in titles)) titles[n] = await (async () => {
    try {
      if (!outline) {
        const o = outline = /** @type {Record<number, string>} */ ({});
        const walk = async (/** @type {any[]} */ items) => { for (const it of items) {
          try { let d = it.dest; if (typeof d === "string") d = await pdf.getDestination(d); if (Array.isArray(d)) o[(typeof d[0] === "object" ? await pdf.getPageIndex(d[0]) : d[0]) + 1] ??= it.title; } catch {}
          await walk(it.items || []);
        } };
        await walk((await pdf.getOutline()) || []);
      }
      if (outline[n]?.trim()) return outline[n].trim().slice(0, 80);
      const p = await pdf.getPage(n), mid = doc.notePdf ? (p.view[1] + p.view[3]) / 2 : -Infinity; // 노트 PDF는 위쪽 절반이 슬라이드
      /** @typedef {{ str: string, transform: number[] }} Item */
      const its = /** @type {Item[]} */ ((await p.getTextContent()).items).filter((i) => i.str.trim() && i.transform[5] >= mid), sz = (/** @type {Item} */ i) => Math.hypot(i.transform[2], i.transform[3]);
      if (!its.length) return undefined;
      const big = Math.max(...its.map(sz)), f = /** @type {Item} */ (its.find((i) => sz(i) >= big - 0.5));
      return its.filter((i) => sz(i) >= big - 0.5 && Math.abs(i.transform[5] - f.transform[5]) < 2).map((i) => i.str).join("").replace(/\s+/g, " ").trim().slice(0, 80) || undefined;
    } catch { return undefined; }
  })();
  return titles[n];
}
/** @param {number} n @param {"next" | "prev"} [move] */
async function show(n, move) {
  if (deck) return deck.go(n, move); // 웹 슬라이드(#97): 장이 바뀌면 onDeck이 받음
  if (!doc.pdf) return;
  doc.target = Math.min(Math.max(1, n), doc.pdf.numPages);
  if (doc.rendering) return; // 렌더 중 요청은 target만 갱신, 끝나면 루프가 이어서 처리
  doc.rendering = true;
  const d = doc.pdf;
  try {
    do {
      const pdf = d, page = doc.target, notePdf = doc.notePdf;
      const p = await pdf.getPage(page);
      const base = p.getViewport({ scale: 1 });
      const scale = Math.min(innerWidth / base.width, innerHeight / (notePdf ? base.height / 2 : base.height)) * devicePixelRatio;
      const vp = p.getViewport({ scale });
      const h = notePdf ? vp.height / 2 : vp.height; // 노트 페이지는 위쪽 절반만 표시
      // Keep the last complete frame visible until the requested page is ready.
      const frame = document.createElement("canvas");
      frame.width = Math.max(1, Math.floor(vp.width)); frame.height = Math.max(1, Math.floor(h));
      const [annotations, nt] = await Promise.all([
        p.getAnnotations({ intent: "display" }).catch(() => []),
        doc.pptx ? doc.pptx[page - 1] || "" : notePdf ? pdfNotes(p).catch(() => undefined) : undefined,
        p.render({ canvasContext: frame.getContext("2d"), viewport: vp }).promise,
      ]);
      if (d !== doc.pdf) break;
      if (page !== doc.target || notePdf !== doc.notePdf) continue;
      const c = $("c");
      c.width = frame.width; c.height = frame.height;
      c.style.width = vp.width / devicePixelRatio + "px"; c.style.height = h / devicePixelRatio + "px";
      c.getContext("2d").drawImage(frame, 0, 0);
      frame.width = frame.height = 0;
      if (page !== doc.page) { trail.length = 0; onPtr({ t: "ptr" }); }
      doc.page = page; turn(page);
      try { showLinks(annotations, vp, vp.width, h); } catch { $("links").replaceChildren(); }
      $("info").textContent = `${page} / ${pdf.numPages}`;
      const next = nextStart(page);
      doc.curNt = nt;
      doc.cur = { notes: mix(nt, page - 1) };
      // Give notes and page number priority over a slow thumbnail.
      const preview = Promise.all([thumbC(next).catch(() => undefined), chTitle(next)]);
      const current = doc.cur;
      /** @type {number | undefined} */ let timeout;
      const result = await Promise.race([preview, new Promise(resolve => { timeout = setTimeout(() => resolve(null), 100); })]);
      clearTimeout(timeout);
      if (d !== doc.pdf) break;
      if (result) {
        const [thumb, title] = await preview;
        Object.assign(current, { thumb, title });
      } else {
        void preview.then(([thumb, title]) => {
          if (doc.cur !== current || d !== doc.pdf || page !== doc.target || next !== nextStart(page)) return;
          Object.assign(current, { thumb, title }); sendState();
        });
      }
      if (page === doc.target && notePdf === doc.notePdf) break;
    } while (d === doc.pdf);
  } catch (e) { if (d === doc.pdf) { doc.target = doc.page; err(e); } }
  doc.rendering = false;
  if (d !== doc.pdf) return show(doc.target);
  sendState();
  if (nextStart(doc.page) < (doc.pdf?.numPages ?? 0)) thumbC(nextStart(nextStart(doc.page))).catch(() => {}); // 다음 넘김에 쓸 미리보기를 미리 만들어 둠(#102)
}
// 폰이 요청한 장들의 썸네일(#33): 메인 렌더가 끝난 뒤 차례로 만들어 보냄. 합계 65,000자에서 자르고 빠진 장은 폰이 다시 요청
/** @type {Map<string, Promise<string | undefined>>} */ const tcache = new Map(); let tq = Promise.resolve();
// 썸네일은 문서·노트 모드·폭별로 한 번만 그림(#102). 오래된 것부터 버려 메모리 상한
const thumbC = async (/** @type {number} */ n, w = 320) => {
  const k = `${+doc.notePdf}:${w}:${n}`;
  if (tcache.has(k)) return tcache.get(k);
  const d = doc.pdf;
  const img = /** @type {Promise<string | undefined>} */ (thumb(d, n, doc.notePdf, w));
  tcache.set(k, img);
  img.catch(() => { if (tcache.get(k) === img) tcache.delete(k); });
  if (tcache.size > 400) tcache.delete(/** @type {string} */ (tcache.keys().next().value));
  return img;
};
const sendThumbs = (/** @type {{ from: number, n: number, big?: true }} */ m) => {
  const session = doc.session;
  return (tq = tq.then(async () => {
    while (doc.rendering) await new Promise((r) => setTimeout(r, 50));
    if (session !== doc.session || !doc.pdf || net.ws?.readyState !== 1) return;
    const w = m.big ? 320 : 160, list = []; let len = 0;
    for (let n = m.from; n < m.from + m.n && n <= doc.pdf.numPages; n++) {
      const img = await thumbC(n, w).catch(() => undefined); // 한 장 실패(시간 초과 등)로 묶음 전체를 버리지 않음. 폰이 3초 뒤 다시 요청
      if (session !== doc.session) return;
      if (!img) continue;
      if (len + img.length > 65000) break;
      len += img.length; list.push({ page: n, img });
    }
    if (list.length) send({ t: "thumbs", list });
  }).catch(() => {}));
};
// 폰 레이저 포인터(#35, 효과 #68): 좌표는 canvas 기준 0~1. s = dot(점)·spot(스포트라이트)·trail(잔상). 2초 동안 소식이 없으면(끄기를 잃어도) 숨김
/** @type {ReturnType<typeof setTimeout> | undefined} */ let ptrT;
let lift = true, raf = 0;
/** 잔상: 최근 0.6초의 점들 @type {{ x: number, y: number, t: number, brk: boolean }[]} */ const trail = [];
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
function onPtr(/** @type {Parameters<typeof hooks.onPtr>[0]} */ m) {
  const d = $("ptr"), sp = $("spot"); clearTimeout(ptrT);
  const s = m.s === "spot" || m.s === "trail" ? m.s : "dot";
  if (doc.black || typeof m.x !== "number" || typeof m.y !== "number") { d.style.display = sp.style.display = "none"; lift = true; if (doc.black) trail.length = 0; return; }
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
const setBlack = (/** @type {boolean} */ on) => { doc.black = on; if (on) onPtr({ t: "ptr" }); $("black").style.display = on ? "block" : "none"; sendState(); };
Object.assign(hooks, { show, setBlack, sendThumbs, onPtr, armRec, clock, timer, finish, aiReq, matchAsk });

$("npm").onchange = () => { doc.notePdf = $("npm").checked; doc.grp = null; show(doc.target); calcGroups(); };
// 전체화면 버튼은 들어간 뒤엔 '전체화면 끝내기'로 바뀜(Esc·브라우저 메뉴로 나와도 fullscreenchange로 맞춤)
const fsEl = () => document.fullscreenElement || /** @type {any} */ (document).webkitFullscreenElement;
$("full").onclick = async () => {
  const el = document.documentElement, d = /** @type {any} */ (document);
  try { await (fsEl() ? (document.exitFullscreen ? document.exitFullscreen() : d.webkitExitFullscreen?.()) : (el.requestFullscreen ? el.requestFullscreen() : /** @type {any} */ (el).webkitRequestFullscreen?.())); } catch {}
};
const fsSync = () => {
  const on = !!fsEl(), b = $("full"), k = on ? "fullExit" : "full";
  b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", tr(k));
  const lb = b.querySelector("span"); if (lb) lb.textContent = tr(k);
  b.querySelector("path")?.setAttribute("d", on ? "M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" : "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5");
};
document.addEventListener("fullscreenchange", fsSync); document.addEventListener("webkitfullscreenchange", fsSync);
let opening = false;
$("file").onchange = async () => {
  const selected = Array.from(/** @type {FileList} */ ($("file").files));
  $("file").value = "";
  if (!selected.length || opening) return;
  opening = true; $("file").setAttribute("aria-busy", "true");
  $("msg").className = "load"; $("msg").textContent = tr("opening"); $("msg").style.display = "block";
  const cue = selected.find(f => /\.cue$/i.test(f.name));
  let failure;
  try {
    if (cue && selected.length !== 1) throw new Error(tr("cueInvalid"));
    const project = cue ? await readProject(cue) : undefined;
    const files = project?.files ?? selected;
    const pdf = files.find(f => /\.pdf$/i.test(f.name));
    const pptx = files.find(f => /\.pptx$/i.test(f.name));
    const script = files.find(f => /\.(txt|md|docx)$/i.test(f.name));
    const imgs = files.filter(f => /\.(png|jpe?g|webp)$/i.test(f.name));
    if (!pdf && !pptx && !imgs.length) return err(new Error(tr("nopdf")), tr("nopdf"));
    const src = { files: pdf ? [pdf] : pptx ? [pptx] : imgs, project: project?.manifest };
    /** @type {import("./state.js").Notes | null} */
    let notes = project?.notes ?? null;
    const bytes = await pptx?.arrayBuffer();
    if (!project && bytes) notes = await pptxNotes(bytes);
    if (!project && !pptx && script) {
      failure = tr("scriptFail");
      const text = /\.docx$/i.test(script.name) ? await docxText(await script.arrayBuffer()) : await script.text();
      notes = Object.assign(scriptNotes(text), { script: true });
      failure = undefined;
    }
    if (pdf) await open({ ...src, data: await pdf.arrayBuffer() }, notes);
    else if (bytes) {
      failure = tr("pptxFail");
      const d = await (await import("./pptx-doc.js")).openPptx(bytes);
      await open({ ...src, doc: d }, notes);
      if (d.lossy) { toast(tr("pptxLossy"), false, 9000); $("toast").className = "warn"; }
    } else {
      failure = tr("imgFail");
      const { openImages, orderImages } = await import("./img-doc.js");
      // Keep the original slide order even if the presenting PC uses a different locale.
      if (!project) src.files = orderImages(imgs);
      await open({ ...src, doc: await openImages(src.files, true) }, notes);
    }
  } catch (e) {
    const message = cue ? tr("cueInvalid") : failure || tr("readFail");
    if (doc.pdf) toast(message);
    else err(e, message);
  } finally {
    opening = false; $("file").removeAttribute("aria-busy");
  }
};
// 발표 중 바는 마우스를 움직일 때만 보이고 3초 뒤 숨김
/** @type {ReturnType<typeof setTimeout> | undefined} */ let hideT;
function poke() { document.body.classList.add("show"); clearTimeout(hideT); hideT = setTimeout(() => document.body.classList.remove("show"), 3000); }
addEventListener("mousemove", poke);
for (const ev of ["dragover", "dragleave", "drop"]) $("drop").addEventListener(ev, (/** @type {DragEvent} */ e) => {
  e.preventDefault(); $("drop").classList.toggle("over", ev === "dragover");
  if (ev === "drop" && e.dataTransfer?.files.length) { $("file").files = e.dataTransfer.files; $("file").dispatchEvent(new Event("change")); }
});
addEventListener("keydown", (e) => {
  if (!doc.pdf || document.querySelector("dialog[open]")) return;
  if (e.key.toLowerCase() === "t" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) timer("start");
  if (e.key === "Escape" && $("qr").style.display === "block") $("qrclose").click();
  if (["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key)) { e.preventDefault(); show(doc.target + 1, "next"); }
  else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) { e.preventDefault(); show(doc.target - 1, "prev"); }
  else if (e.key === "Home" || e.key === "End") { e.preventDefault(); show(e.key === "Home" ? 1 : doc.pdf.numPages); }
  else if (e.code === "KeyB" || e.key.toLowerCase() === "b" || e.key === ".") setBlack(!doc.black); // 클리커의 화면 가리기 버튼은 '.'을 보냄
});
/** @type {ReturnType<typeof setTimeout> | undefined} */ let rzT;
addEventListener("resize", () => { clearTimeout(rzT); rzT = setTimeout(() => show(doc.target), 150); }); // 창 크기를 끌며 바꿀 때 state가 초당 한도(30)를 넘지 않게(#87)
const q = new URLSearchParams(location.search).get("pdf");
$("mine").hidden = !demo;
$("mine").onclick = () => { // 샘플 체험 뒤 내 PDF로: 방을 닫고 첫 화면으로. 전환율 집계용 표시를 남김
  net.room = null; send({ t: "end" });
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
  const first = !doc.pdf; doc.pdf = /** @type {import("./state.js").Doc} */ ({ numPages: s.total }); doc.target = doc.page = s.page; // 장 수만: show가 먼저 deck으로 빠지므로 getPage를 부르지 않음
  turn(doc.page);
  doc.curNt = s.notes; doc.cur = { notes: s.notes };
  $("info").textContent = `${doc.page} / ${s.total}`;
  if (first) { $("msg").style.display = "none"; document.body.classList.add("has-pdf"); $("qrw").hidden = false; poke(); makeRoom(); }
  sendState();
};
$("wf").onsubmit = (/** @type {Event} */ e) => {
  e.preventDefault();
  const u = deckUrl($("wu").value);
  if (!u) return err(null, tr("webHttps"));
  deck?.stop(); doc.pdf?.destroy?.().catch(() => {}); doc.pdf = null; doc.pptx = doc.aiNotes = doc.grp = null; doc.notePdf = false; doc.fp = ""; resetRec();
  document.body.classList.add("web"); $("msg").className = "load"; $("msg").textContent = tr("opening"); $("msg").style.display = "block";
  $("projectBtn").hidden = true;
  doc.session = newSession();
  doc.minutes = undefined;
  loadHistory();
  deck = webDeck(u, $("deckf"), onDeck, (k) => { if (!doc.pdf) { deck?.stop(); deck = null; document.body.classList.remove("web"); err(null, tr(k)); } });
};
$("embc").textContent = `<script src="${location.origin}/embed.js"></script>`;
$("embcp").onclick = async () => { const b = $("embcp"); try { await navigator.clipboard.writeText($("embc").textContent); b.textContent = tr("copied"); } catch { b.textContent = tr("copyFail"); } setTimeout(() => (b.textContent = tr("embCopy")), 2000); };
for (const b of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("dialog [data-close]"))) b.onclick = () => b.closest("dialog")?.close();
// 언어 전환(첫 화면 버튼): 정적 글자는 i18n.js가 바꾸고, JS가 쓰는 글자는 각 모듈의 langchange에서 다시 쓴다
$("lang").onclick = () => setLang(lang() === "ko" ? "en" : "ko");
