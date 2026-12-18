// @ts-check
// PC 첫 화면 동작 데모: 4장 발표를 12초에 한 바퀴. 한 번에 하나만 움직이고(원인 → 결과), 나머지는 멈춤
// 폰 '다음' 누름 → 약 150ms 뒤(중계 지연) 화면 넘김 280ms·장 번호 롤링 → 노트 교체 → (그래프 장) 레이저가 밤 막대를 짚음 → 처음으로 페이드
import { EO, SPR, TB, still } from "./motion.js";

export const demo = () => {
  const demo = /** @type {HTMLElement | null} */ (document.querySelector(".demo"));
  if (!demo || still()) return;
  const q = (/** @type {string} */ c) => /** @type {HTMLElement} */ (demo.querySelector(c));
  const L = 12000, N = 4, at = (/** @type {number} */ t) => t / L, ST = 3000, FD = 280;
  const press = [0, 1, 2].map((k) => k * ST + 700), flip = press.map((t) => t + 150), R0 = 11300, R1 = 11550, R2 = 11850;
  /** 장 i일 때 값 v(i). 넘김마다 FD 동안 바뀌고, 끝에서 흐려졌다가 첫 장으로 */
  const steps = (/** @type {(i: number) => Keyframe} */ v) => /** @type {Keyframe[]} */ ([
    { offset: 0, ...v(0), opacity: 1 },
    ...flip.flatMap((t, k) => [{ offset: at(t), ...v(k), opacity: 1, easing: EO }, { offset: at(t + FD), ...v(k + 1), opacity: 1 }]),
    { offset: at(R0), ...v(N - 1), opacity: 1, easing: EO }, { offset: at(R1), ...v(N - 1), opacity: 0 }, { offset: at(R1) + 1e-4, ...v(0), opacity: 0, easing: EO }, { offset: at(R2), ...v(0), opacity: 1 }, { offset: 1, ...v(0), opacity: 1 }]);
  const o = { duration: L, iterations: Infinity };
  const ps = /** @type {HTMLElement[]} */ ([...demo.querySelectorAll(".pt p")]);
  /** 노트 j: 장 j일 때만 보임. 들어올 땐 아래에서, 나갈 땐 위로 */
  const note = (/** @type {number} */ j) => {
    /** @type {Keyframe[]} */ const k = [{ offset: 0, opacity: j ? 0 : 1, transform: j ? "translateY(6px)" : "none" }];
    if (j) k.push({ offset: at(flip[j - 1] + 60), opacity: 0, transform: "translateY(6px)", easing: EO }, { offset: at(flip[j - 1] + 60 + TB), opacity: 1, transform: "none" });
    if (j < N - 1) k.push({ offset: at(flip[j] + 20), opacity: 1, transform: "none", easing: EO }, { offset: at(flip[j] + 20 + TB * 0.7), opacity: 0, transform: "translateY(-6px)" }, { offset: 1, opacity: j ? 0 : 1, transform: j ? "translateY(6px)" : "none" });
    else k.push({ offset: at(R0), opacity: 1, transform: "none", easing: EO }, { offset: at(R1), opacity: 0, transform: "none" }, { offset: 1, opacity: 0, transform: "translateY(6px)" });
    if (!j) { k.splice(k.length - 1, 1, { offset: at(R1), opacity: 0, transform: "translateY(6px)", easing: EO }, { offset: at(R2), opacity: 1, transform: "none" }, { offset: 1, opacity: 1, transform: "none" }); }
    return k;
  };
  // 레이저: 그래프 장(3장)에 머무는 동안 부드러운 곡선으로 와서 밤 막대 위에 잠깐 멈춤(화면 폭 cqw, 세로는 16:9라 0.5625배)
  const pts = [[22, 70], [40, 52], [58, 40], [72, 36]], LZ0 = flip[1] + FD + 450, LZ1 = flip[2] - 250, pt = (/** @type {number[]} */ [x, y]) => `translate(${x}cqw,${y * 0.5625}cqw)`;
  const lz = /** @type {Keyframe[]} */ ([{ offset: 0, opacity: 0, transform: pt(pts[0]) }, { offset: at(LZ0), opacity: 0, transform: pt(pts[0]), easing: EO },
    ...pts.map((p, i) => ({ offset: at(LZ0 + 120 + i * 260), opacity: 1, transform: pt(p), easing: "cubic-bezier(.45,0,.55,1)" })),
    { offset: at(LZ1 - 150), opacity: 1, transform: pt(pts[3]), easing: EO }, { offset: at(LZ1), opacity: 0, transform: pt(pts[3]) }, { offset: 1, opacity: 0, transform: pt(pts[3]) }]);
  const anims = [
    q(".nx").animate([{ offset: 0, transform: "none" }, ...press.flatMap((t) => [{ offset: at(t), transform: "none" }, { offset: at(t + 40), transform: "scale(.97)", easing: SPR }, { offset: at(t + 40 + TB), transform: "none" }]), { offset: 1, transform: "none" }], o),
    q(".sl").animate(steps((i) => ({ transform: `translateX(${-i * 25}%)` })), o),
    q(".pn .d i").animate(steps((i) => ({ transform: `translateY(${-i * 25}%)` })), o),
    q(".pg2 i").animate(steps((i) => ({ transform: `scaleX(${(i + 1) / N})` })), o),
    ...ps.map((p, j) => p.animate(note(j), o)),
    q(".lz").animate(lz, o),
  ];
  // 멈춤 조건: 화면 밖, 숨은 탭, 마우스 올림(그때는 레이저가 마우스를 따라감), 발표 중
  let seen = true, over = false;
  const sync = () => { const run = seen && !over && !document.hidden && !document.body.classList.contains("has-pdf"); for (const x of anims) run ? x.play() : x.pause(); };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); }).observe(demo);
  document.addEventListener("visibilitychange", sync);
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  /** @type {any} */ (window).__demo = anims; // 캡처·측정용(정해진 시점으로 옮겨 보기)
  if (matchMedia("(pointer: fine)").matches) {
    const stage = q(".stage"), scr = q(".scr"), lzm = q(".lzm");
    let tx = 0, ty = 0, rx = 0, ry = 0, mx = 0, my = 0, lx = -1, ly = -1, onScr = false, raf2 = 0;
    const tick = () => {
      rx += (tx - rx) * 0.08; ry += (ty - ry) * 0.08;
      stage.style.transform = `rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg)`;
      if (onScr) { lx = lx < 0 ? mx : lx + (mx - lx) * 0.3; ly = ly < 0 ? my : ly + (my - ly) * 0.3; lzm.style.transform = `translate(${lx}px,${ly}px)`; }
      raf2 = Math.abs(tx - rx) + Math.abs(ty - ry) > 0.01 || (onScr && Math.abs(mx - lx) + Math.abs(my - ly) > 0.3) ? requestAnimationFrame(tick) : 0;
    };
    const kick = () => { if (!raf2) raf2 = requestAnimationFrame(tick); };
    addEventListener("pointermove", (e) => {
      if (!seen || document.body.classList.contains("has-pdf")) return;
      const r = demo.getBoundingClientRect(), nx2 = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / (innerWidth / 2))), ny2 = Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 2) / (innerHeight / 2)));
      tx = -ny2 * 2.5; ty = nx2 * 2.5;
      const vp = /** @type {HTMLElement} */ (scr.firstElementChild).getBoundingClientRect();
      const inS = getComputedStyle(scr).display !== "none" && e.clientX >= vp.left && e.clientX <= vp.right && e.clientY >= vp.top && e.clientY <= vp.bottom;
      if (inS !== onScr) { onScr = inS; lzm.style.opacity = inS ? "1" : "0"; if (!inS) { lx = ly = -1; } }
      mx = e.clientX - vp.left; my = e.clientY - vp.top;
      kick();
    }, { passive: true });
    demo.addEventListener("pointerenter", () => { over = true; sync(); });
    demo.addEventListener("pointerleave", () => { over = false; onScr = false; lzm.style.opacity = "0"; lx = ly = -1; sync(); });
  }
  sync();
};
