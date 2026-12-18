// @ts-check
// PC 화면 장식 진입점(app.js보다 먼저 실행): 원본 JS가 채우는 글자·상태를 읽어 움직임으로 보여 줌. 원본 동작은 바꾸지 않음
// 도구 막대(toolbar.js), QR 창(qr-panel.js), 첫 화면 데모(demo.js) + 알림 밀어 닫기, AI 버튼 진행, 화면 흐름, embed 한 줄, 창 어디든 파일 놓기
import { $, EO, TB, TF, TS, edges, en, morph, still, toward, watch } from "./motion.js";
import { drag } from "./drag.js";
import { toolbar } from "./toolbar.js";
import { qrPanel } from "./qr-panel.js";
import { demo } from "./demo.js";

toolbar();
qrPanel();

// 알림: x로 바로 닫거나 옆으로 밀어 닫기. 원본이 글자를 통째로 바꾸므로 닫기 버튼은 그때마다 다시 붙임
const t = $("toast");
if (t) {
  const x = Object.assign(document.createElement("button"), { type: "button", className: "x" });
  x.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>';
  const close = () => { t.style.display = "none"; };
  x.onclick = close;
  new MutationObserver(() => {
    x.setAttribute("aria-label", en() ? "Close notice" : "알림 닫기");
    if (!t.contains(x)) t.append(x);
    if (t.style.display !== "none") { t.style.translate = ""; t.style.opacity = ""; }
  }).observe(t, { childList: true, attributes: true, attributeFilter: ["style"] });
  drag(t, (dx) => { t.classList.add("drag"); t.style.translate = dx + "px 0"; t.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / 240)); }, (vx) => {
    t.classList.remove("drag");
    const dx = parseFloat(t.style.translate) || 0;
    if (Math.abs(dx) > 80 || Math.abs(vx) > 0.5) { t.style.translate = (Math.sign(dx || vx) * 480) + "px 0"; t.style.opacity = "0"; setTimeout(close, still() ? 0 : TF); }
    else { t.style.translate = ""; t.style.opacity = ""; }
  });
}

// AI 버튼(#ai 대본 만들기, #aim 장 매칭): 원본이 붙이는 aria-busy를 보고 진행 상태로 변형. 끝나면 상태 글로 성공·실패 판단
for (const [id, sid, bad] of /** @type {[string, string, string[]][]} */ ([["ai", "ais", ["aiFail", "aiBusy", "aiMany", "aiOff", "aiNoText", "aiNoPhone"]], ["aim", "mws", ["matchLong", "aiMany", "aiBusy", "aiNoPhone", "aiFail"]]])) {
  const b = $(id), sEl = $(sid);
  if (!b || !sEl) continue;
  new MutationObserver(() => {
    if (b.getAttribute("aria-busy") === "true") return morph(b, "busy");
    if (!b.classList.contains("mph")) return;
    setTimeout(() => { const s = sEl.textContent || ""; const no = bad.some((k) => s.startsWith(tr(k).slice(0, 6))); morph(b, no ? "" : "ok"); if (no) morph(b, "bad"); });
  }).observe(b, { attributes: true, attributeFilter: ["aria-busy"] });
}

// 화면 흐름: 파일을 열면 카드 자리에서 발표 화면이 커져 나오고 첫 화면 글은 먼저 흐려짐
const home = $("home"), cv = /** @type {HTMLCanvasElement | null} */ ($("c")), cg = /** @type {HTMLCanvasElement | null} */ ($("cg")), card = /** @type {HTMLElement | null} */ (document.querySelector(".card")), info = $("info");
if (home && cv && card) {
  /** @type {{ r: DOMRect, t: number } | null} */ let launch = null;
  const mark = () => { launch = { r: card.getBoundingClientRect(), t: Date.now() }; };
  $("file")?.addEventListener("change", mark); $("wf")?.addEventListener("submit", mark); addEventListener("drop", mark, true);
  new MutationObserver(() => {
    const on = document.body.classList.contains("has-pdf");
    if (!on || !launch || Date.now() - launch.t > 20000 || still()) { if (on) launch = null; return; }
    const from = launch.r; launch = null;
    home.classList.add("leaving");
    home.animate([{ opacity: 1 }, { opacity: 0 }], { duration: TB * 0.7, easing: EO, fill: "forwards" }).finished.then(() => { home.classList.remove("leaving"); home.getAnimations().forEach((a) => a.cancel()); });
    requestAnimationFrame(() => {
      const tg = document.body.classList.contains("web") ? $("deckf") : cv; if (!tg) return;
      const to = tg.getBoundingClientRect(); if (!to.width) return;
      tg.animate([{ transform: toward(to, from), opacity: 0.6, borderRadius: "28px" }, { transform: "none", opacity: 1, borderRadius: "0px" }], { duration: TS, easing: EO });
    });
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  home.addEventListener("scroll", () => document.body.classList.toggle("scrolled", home.scrollTop > 24), { passive: true });
}
// 장 넘김: 0.2초 크로스페이드. 그리기 시작(캔버스 크기 다시 정함) 때 지난 장을 덮고, 다 그리면 걷어 냄
if (cv && cg && info) {
  let has = false;
  const copy = () => { cg.width = cv.width; cg.height = cv.height; cg.style.width = cv.style.width; cg.style.height = cv.style.height; cg.getContext("2d")?.drawImage(cv, 0, 0); has = true; };
  new MutationObserver(() => { if (has && !still() && document.body.classList.contains("has-pdf")) { cg.getAnimations().forEach((a) => a.cancel()); cg.style.opacity = "1"; } }).observe(cv, { attributes: true, attributeFilter: ["style", "width", "height"] });
  watch(info, () => {
    if (cg.style.opacity !== "1") return void requestAnimationFrame(copy);
    cg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: EO }).finished.then(() => { cg.style.opacity = "0"; copy(); }, () => {});
    cg.style.opacity = "0";
  });
}

// 웹 슬라이드 한 줄: 좁으면 속성 경계에서 끊기게(글자 내용은 그대로라 복사 값 같음). 복사되면 체크
const embc = $("embc"), embcp = $("embcp");
if (embc && embcp) {
  const brk = () => { // 끊는 자리는 src= 앞 하나뿐: 두 조각을 각각 nowrap으로 묶음
    const s = embc.textContent || "", i = s.indexOf(" src=");
    if (embc.querySelector(".nw") || i < 0) return;
    const nw = (/** @type {string} */ x) => Object.assign(document.createElement("span"), { className: "nw", textContent: x });
    embc.replaceChildren(nw(s.slice(0, i + 1)), document.createElement("wbr"), nw(s.slice(i + 1)));
  };
  watch(embc, brk); brk();
  watch(embcp, () => { embcp.classList.toggle("done", embcp.textContent === tr("copied")); embcp.title = tr("embCopy"); });
  embcp.title = tr("embCopy");
}

// 첫 화면: 창 어디에 끌어 놓아도 파일 받기(놓기 칸으로 넘김). 끌고 들어오면 카드 강조, 데모는 흐려짐
const drop = $("drop"), file = /** @type {HTMLInputElement | null} */ ($("file"));
if (drop && file) {
  const onHome = () => !document.body.classList.contains("has-pdf");
  addEventListener("dragover", (e) => { if (!onHome() || drop.contains(/** @type {Node} */ (e.target))) return; e.preventDefault(); drop.classList.add("over"); });
  addEventListener("dragleave", (e) => { if (!e.relatedTarget) drop.classList.remove("over"); });
  addEventListener("drop", (e) => {
    if (!onHome() || drop.contains(/** @type {Node} */ (e.target))) return;
    e.preventDefault(); drop.classList.remove("over");
    if (e.dataTransfer?.files.length) { file.files = e.dataTransfer.files; file.dispatchEvent(new Event("change")); }
  });
}

demo();
edges();
