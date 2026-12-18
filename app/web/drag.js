// @ts-check
// 끌기 공용: 손잡이로 1:1 끌기(던진 속도 계산), 가장자리에 붙는 떠 있는 요소(위치 기억, 스프링으로 안착). 툴바·QR 창·알림이 같이 씀
import { still } from "./motion.js";

/** 4px 넘게 움직여야 드래그(그 전에 떼면 클릭). 위치는 누른 점 기준이라 판정 순간에 튀지 않음
 * @param {HTMLElement} h @param {(dx: number, dy: number) => void} move @param {(vx: number, vy: number) => void} end 속도 px/ms @param {() => void} [down] */
export const drag = (h, move, end, down = () => {}) => {
  let x0 = 0, y0 = 0, on = false, id = -1;
  /** @type {[number, number, number][]} */ let s = [];
  h.addEventListener("pointerdown", (e) => {
    const b = /** @type {Element} */ (e.target).closest("button");
    if (e.button || (b && b !== h)) return;
    x0 = e.clientX; y0 = e.clientY; on = false; id = e.pointerId; s = [[performance.now(), 0, 0]]; h.setPointerCapture(id); down();
  });
  h.addEventListener("pointermove", (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (!on && Math.hypot(dx, dy) >= 4) { on = true; h.dataset.drag = "1"; }
    if (!on) return;
    s.push([performance.now(), dx, dy]); if (s.length > 6) s.shift();
    move(dx, dy);
  });
  const up = (/** @type {PointerEvent} */ e) => {
    if (e.pointerId !== id) return; id = -1;
    if (!on) return;
    const now = performance.now(), [t0, ax, ay] = s.find(([t]) => now - t < 80) || s[0], dt = Math.max(1, now - t0);
    end((e.clientX - x0 - ax) / dt, (e.clientY - y0 - ay) / dt);
    setTimeout(() => delete h.dataset.drag);
  };
  h.addEventListener("pointerup", up); h.addEventListener("pointercancel", up);
  h.addEventListener("click", (e) => { if (h.dataset.drag) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
};

/** @typedef {"l" | "r" | "t" | "b"} Edge */
/** 창 가장자리에 붙는 떠 있는 요소. 자리는 { e: 가장자리, t: 그 가장자리를 따라 0~1 }로 localStorage[key]에 기억.
 * 끌면 1:1로 따라오고, 놓으면 던진 속도를 이어받아 가까운 가장자리에 붙음(위·아래면 data-e로 가로 배치). 화살표로도 옮김
 * @param {HTMLElement} el @param {HTMLElement} grip @param {string} key */
export const dock = (el, grip, key, M = 16) => {
  /** @type {{ e: Edge, t: number }} */ let pos = { e: "l", t: 0.5 };
  try { const p = JSON.parse(localStorage[key]); if (["l", "r", "t", "b"].includes(p.e) && p.t >= 0 && p.t <= 1) pos = p; } catch {}
  const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(v, Math.max(a, b)));
  let ox = 0, oy = 0, bx = 0, by = 0, raf = 0; // 위치 보정(transform). left/top은 붙은 자리만
  const off = (/** @type {number} */ x, /** @type {number} */ y) => { ox = x; oy = y; el.style.transform = x || y ? `translate3d(${x}px,${y}px,0)` : ""; };
  const place = () => {
    el.dataset.e = pos.e;
    const W = innerWidth, H = innerHeight, { width: w, height: h } = el.getBoundingClientRect(), side = pos.e === "l" || pos.e === "r";
    const x = side ? (pos.e === "l" ? M : W - w - M) : clamp(pos.t * W - w / 2, M, W - w - M);
    const y = side ? clamp(pos.t * H - h / 2, M, H - h - M) : pos.e === "t" ? M : H - h - M;
    el.style.left = x + "px"; el.style.top = y + "px";
  };
  /** 보정값을 0으로 스프링(초기 속도 px/ms 이어받음). rAF로 transform만 바꿈 */
  const spring = (vx = 0, vy = 0) => {
    cancelAnimationFrame(raf);
    if (still()) return off(0, 0);
    const k = 380, c = 2 * Math.sqrt(k) * 0.8; let x = ox, y = oy, ux = vx * 1000, uy = vy * 1000, t = performance.now();
    el.style.willChange = "transform";
    const step = (/** @type {number} */ now) => {
      const dt = Math.min(0.032, (now - t) / 1000); t = now;
      ux += (-k * x - c * ux) * dt; x += ux * dt; uy += (-k * y - c * uy) * dt; y += uy * dt;
      if (Math.abs(x) < 0.4 && Math.abs(y) < 0.4 && Math.abs(ux) < 8 && Math.abs(uy) < 8) { off(0, 0); el.style.willChange = ""; return; }
      off(x, y); raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };
  /** 보이는 자리를 유지한 채 새 자리로 옮기고 스프링으로 붙임(FLIP) */
  const moveTo = (/** @type {{ e: Edge, t: number }} */ p, vx = 0, vy = 0) => {
    const a = el.getBoundingClientRect();
    pos = p; try { localStorage[key] = JSON.stringify(pos); } catch {}
    place(); const b = el.getBoundingClientRect();
    off(ox + a.left - b.left, oy + a.top - b.top); spring(vx, vy);
  };
  drag(grip, (dx, dy) => { off(bx + dx, by + dy); }, (vx, vy) => {
    el.classList.remove("drag");
    const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    const cx = clamp(r.left + r.width / 2 + vx * 140, 0, W), cy = clamp(r.top + r.height / 2 + vy * 140, 0, H); // 던진 방향으로 조금 더 간 자리 기준
    const d = { l: cx, r: W - cx, t: cy, b: H - cy };
    const e = /** @type {Edge[]} */ (["l", "r", "t", "b"]).reduce((a, k) => (d[k] < d[a] ? k : a));
    moveTo({ e, t: e === "l" || e === "r" ? cy / H : cx / W }, vx, vy);
  }, () => { cancelAnimationFrame(raf); bx = ox; by = oy; el.classList.add("drag"); });
  grip.addEventListener("pointerup", () => { if (!grip.dataset.drag) { el.classList.remove("drag"); if (ox || oy) spring(); } });
  grip.addEventListener("keydown", (e) => { // 화살표: 붙은 가장자리를 따라 옮기거나 다른 가장자리로. 발표 넘김 키로 새지 않게 막음
    const k = /** @type {Record<string, [number, number]>} */ ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] })[e.key];
    if (!k) return;
    e.preventDefault(); e.stopPropagation();
    const side = pos.e === "l" || pos.e === "r", along = side ? k[1] : k[0], across = side ? k[0] : k[1];
    moveTo(along ? { e: pos.e, t: clamp(pos.t + along * 0.05, 0, 1) } : { e: side ? (across < 0 ? "l" : "r") : (across < 0 ? "t" : "b"), t: pos.t });
  });
  addEventListener("resize", place);
  /** 움직이던 스프링을 멈추고 보정 없이 붙은 자리로 */
  const reset = () => { cancelAnimationFrame(raf); off(0, 0); };
  return { place, reset };
};
