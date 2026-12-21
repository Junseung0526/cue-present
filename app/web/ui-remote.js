// @ts-check
// 폰 화면 장식 진입점(remote.js 다음): 원본 JS가 채우는 글자·상태를 읽어 칸·롤링·진행 막대·시트 움직임으로 보여 줌. 원본 동작은 바꾸지 않음
import { $, EO, SPR, TB, TF, TS, boxes, edges, morph, roll, sheets, still, watch } from "./motion.js";

// 연결 코드 입력: 6칸. 포커스 받으면 칸이 갈라짐(FLIP), 제출하면 버튼이 진행 상태로
const ci = /** @type {HTMLInputElement | null} */ ($("ci")), cb = $("cibx");
if (ci && cb) {
  const draw = () => boxes(cb, ci.value.replace(/\D/g, "").slice(0, 6), document.activeElement === ci ? Math.min(ci.value.length, 5) : -1);
  const split = (/** @type {boolean} */ on) => {
    if (cb.classList.contains("split") === on) return;
    const a = [...cb.children].map((c) => c.getBoundingClientRect());
    cb.classList.toggle("split", on);
    if (still()) return;
    [...cb.children].forEach((c, i) => {
      const r = c.getBoundingClientRect();
      c.animate([{ transform: `translateX(${a[i].left - r.left}px) scaleX(${a[i].width / r.width})` }, { transform: "none" }], { duration: TB, easing: on ? SPR : EO, composite: "add" });
    });
  };
  ci.addEventListener("input", draw); ci.addEventListener("focus", () => { draw(); split(true); }); ci.addEventListener("blur", () => { draw(); split(!!ci.value); });
  draw(); split(document.activeElement === ci || !!ci.value);
  const go = /** @type {HTMLElement | null} */ (document.querySelector("#cf button")), ce = $("ce");
  if (go && ce) {
    $("cf")?.addEventListener("submit", () => { if (ci.checkValidity()) morph(go, "busy"); });
    watch(ce, () => { if (ce.textContent) { morph(go, ""); morph(go, "bad"); } });
  }
}

// 장 넘김: 숫자 롤링(CSS), 진행 막대(scaleX), 노트 교체(지난 글은 위로 사라지고 새 글이 아래에서)를 같은 타이밍으로
const st = $("st"), notes = $("notes"), pgb = $("pg");
if (st && notes) {
  /** @type {string | null} */ let prevNotes = null;
  const swap = (/** @type {string} */ old, /** @type {boolean} */ up) => {
    const g = Object.assign(document.createElement("div"), { className: "ghost", textContent: old });
    g.setAttribute("aria-hidden", "true"); g.style.fontSize = getComputedStyle(notes).fontSize;
    notes.before(g);
    const d = up ? -1 : 1;
    g.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateY(${d * 8}px)` }], { duration: TB * 0.7, easing: EO, fill: "forwards" }).finished.then(() => g.remove(), () => g.remove());
    notes.animate([{ opacity: 0, transform: `translateY(${-d * 8}px)` }, { opacity: 1, transform: "none" }], { duration: TB, easing: EO, delay: TB * 0.25, fill: "backwards" });
  };
  roll(st, [notes], (from, to) => {
    const txt = notes.textContent || "";
    if (from && prevNotes !== null && prevNotes !== txt && !still()) swap(prevNotes, +to > +from);
    prevNotes = txt;
  });
}
if (pgb) {
  const fill = () => {
    const a = +(pgb.getAttribute("aria-valuenow") || 0), b = +(pgb.getAttribute("aria-valuemax") || 1);
    // 장마다 한 칸씩 구분하되, 좁은 칸이 너무 많으면 연속 막대로 표시한다.
    pgb.style.setProperty("--step", b > 1 && b <= 36 ? (100 / b) + "%" : "100%");
    st?.classList.toggle("long", a >= 100 || b >= 1000);
    pgb.style.setProperty("--p", String(b ? Math.min(a / b, 1) : 0));
  };
  new MutationObserver(fill).observe(pgb, { attributes: true, attributeFilter: ["aria-valuenow", "aria-valuemax"] }); fill();
}
sheets();

// 폰 흐름: 접속 직후 상태 글 롤링 → 컨트롤 섬이 올라오고 → 큰 장 번호가 이어서. 레이저 시트는 섬에서 커져 나옴. 마지막 장 도달은 짧은 진동 2회
const cs = $("cs"), conn = $("conn"), isl = $("R"), pd = $("pd");
if (cs && conn && isl && st) {
  let last = cs.textContent;
  watch(cs, () => { if (cs.textContent === last) return; last = cs.textContent; if (!still()) cs.animate([{ opacity: 0, transform: "translateY(60%)" }, { opacity: 1, transform: "none" }], { duration: TB, easing: EO }); });
  const live = () => {
    if (document.body.classList.contains("live") || !/on|bad/.test(conn.className)) return;
    document.body.classList.add("live");
    if (!still()) st.animate([{ opacity: 0, transform: "translateY(8px) scale(.98)" }, { opacity: 1, transform: "none" }], { duration: TS, delay: TB, easing: EO, fill: "backwards" });
  };
  new MutationObserver(live).observe(conn, { attributes: true, attributeFilter: ["class"] }); live();
  let lastTot = "";
  watch(st, () => { const m = /^(\d+) \/ (\d+)$/.exec(st.textContent || ""); if (!m) return; const k = m[1] + "/" + m[2]; if (m[1] === m[2] && k !== lastTot && lastTot && !localStorage.vo) navigator.vibrate?.([10, 60, 10]); lastTot = k; });
  if (pd) new MutationObserver(() => {
    if (!(/** @type {HTMLDialogElement} */ (pd).open) || still()) return;
    const r = isl.getBoundingClientRect(), q = pd.getBoundingClientRect();
    pd.animate([{ transform: `translate(${r.left - q.left}px,${r.top - q.top}px) scale(${r.width / q.width},${r.height / q.height})`, borderRadius: "32px" }, { transform: "none", borderRadius: "28px 28px 0 0" }], { duration: TS, easing: EO });
    for (const c of pd.children) /** @type {HTMLElement} */ (c).animate([{ opacity: 0 }, { opacity: 1 }], { duration: TB, delay: TF, easing: EO, fill: "backwards" });
  }).observe(pd, { attributes: true, attributeFilter: ["open"] });
}
edges();
