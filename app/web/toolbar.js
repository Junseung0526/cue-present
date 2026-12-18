// @ts-check
// PC 도구 막대: 로고(#grip) = 손잡이. 끌면 가장자리에 붙고(drag.js), 누르거나 H로 접기/펼치기(FLIP). 진행 링은 장 번호 글을 읽어 채움
import { $, EIO, EO, en, still, toward, watch } from "./motion.js";
import { dock } from "./drag.js";

export const toolbar = () => {
  const bar = $("bar"), grip = $("grip"), info = $("info"), ring = $("ring");
  if (info && ring) watch(info, () => {
    const [a, b] = (info.textContent || "").split("/").map(Number);
    ring.style.setProperty("--p", String(b ? Math.min(a / b, 1) : 0));
  });
  if (!bar || !grip) return;
  const { place, reset } = dock(bar, grip, "bar");
  // 접기/펼치기: 모양은 clip-path, 로고는 transform, 아이콘은 opacity·scale. 진행 중 다시 누르면 그 자리에서 반대로
  /** @type {{ a: Animation[], min: boolean, g: number } | null} */ let cur = null;
  const kids = () => /** @type {HTMLElement[]} */ ([...bar.children]).filter((c) => c !== grip && getComputedStyle(c).display !== "none");
  const label = () => {
    const min = bar.classList.contains("min");
    grip.setAttribute("aria-label", en() ? "Collapse/expand toolbar" : "툴바 접기/펼치기");
    grip.setAttribute("aria-expanded", String(!min));
    const lb = grip.querySelector(".lb"); if (lb) lb.textContent = en() ? (min ? "Click to expand · drag to move" : "Click to collapse · drag to move") : (min ? "누르면 펼치기 · 끌어서 옮기기" : "누르면 접기 · 끌어서 옮기기");
  };
  const inset = (/** @type {DOMRect} */ o, /** @type {DOMRect} */ i) => `inset(${i.top - o.top}px ${o.right - i.right}px ${o.bottom - i.bottom}px ${i.left - o.left}px round 28px)`;
  const finish = (/** @type {NonNullable<typeof cur>} */ c, /** @type {number} */ g) => Promise.all(c.a.map((a) => a.finished)).then(() => {
    if (cur !== c || c.g !== g) return;
    bar.classList.toggle("min", c.min); place();
    for (const a of c.a) a.cancel();
    bar.classList.remove("anim"); bar.style.willChange = ""; cur = null; label();
  }, () => {});
  const toggle = () => {
    if (cur) { cur.min = !cur.min; cur.g++; for (const a of cur.a) a.reverse(); finish(cur, cur.g); label(); return; }
    reset();
    const toMin = !bar.classList.contains("min");
    if (still()) { bar.classList.toggle("min", toMin); place(); label(); return; }
    bar.classList.add("anim"); bar.style.willChange = "clip-path";
    /** @type {Animation[]} */ const a = [];
    if (toMin) {
      const E = bar.getBoundingClientRect(), Ge = grip.getBoundingClientRect(), ks = kids();
      bar.classList.add("min"); place(); const D = bar.getBoundingClientRect(), Gd = grip.getBoundingClientRect();
      bar.classList.remove("min"); place();
      const o = { duration: 260, delay: 100, easing: "cubic-bezier(.4,0,.2,1)", fill: /** @type {FillMode} */ ("both") };
      ks.forEach((k) => a.push(k.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.9)" }], { duration: 120, easing: EIO, fill: "both" })));
      a.push(bar.animate([{ clipPath: "inset(0px 0px 0px 0px round 28px)" }, { clipPath: inset(E, D) }], o));
      a.push(grip.animate([{ transform: "none" }, { transform: toward(Ge, Gd) }], o));
    } else {
      const D = bar.getBoundingClientRect(), Gd = grip.getBoundingClientRect();
      bar.classList.remove("min"); place(); const E = bar.getBoundingClientRect(), Ge = grip.getBoundingClientRect();
      const o = { duration: 340, easing: "cubic-bezier(.2,.9,.25,1.15)", fill: /** @type {FillMode} */ ("both") };
      a.push(bar.animate([{ clipPath: inset(E, D) }, { clipPath: "inset(0px 0px 0px 0px round 28px)" }], o));
      a.push(grip.animate([{ transform: toward(Ge, Gd) }, { transform: "none" }], o));
      kids().forEach((k, i) => a.push(k.animate([{ opacity: 0, transform: "scale(.9)" }, { opacity: 1, transform: "none" }], { duration: 180, delay: 300 + i * 25, easing: EO, fill: "both" })));
    }
    cur = { a, min: toMin, g: 0 }; finish(cur, 0); label();
  };
  grip.onclick = () => { if (document.body.classList.contains("has-pdf")) toggle(); };
  addEventListener("keydown", (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    if (e.key.toLowerCase() !== "h" || e.ctrlKey || e.metaKey || e.altKey || t.closest("input,textarea,[contenteditable]") || document.querySelector("dialog[open]") || !document.body.classList.contains("has-pdf")) return;
    toggle();
  });
  addEventListener("langchange", label);
  new ResizeObserver(() => { if (!cur) place(); }).observe(bar);
  label(); place();
};
