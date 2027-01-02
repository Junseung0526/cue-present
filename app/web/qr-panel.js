// @ts-check
// PC QR 창: 손잡이로 1:1 옮기고 접기, 연결 코드 6칸, QR 무늬 등장, 폰이 붙으면 창이 연결 점 자리로 흡수
import { $, EIO, EO, TF, TS, boxes, en, still, watch } from "./motion.js";
import { drag } from "./drag.js";

export const qrPanel = () => {
  const qr = $("qr"), qg = $("qgrip"), qm = $("qmin"), code = $("code"), kb = $("codebx"), qimg = $("qrimg"), peer = $("peer"), bar = $("bar");
  if (!qr) return;
  if (code && kb) watch(code, () => boxes(kb, (code.textContent || "").replace(/\D/g, "")));
  if (qg && qm) {
    let qx = 0, qy = 0, sx = 0, sy = 0;
    // Keep the controls reachable after dragging, zooming or expanding a collapsed panel.
    const set = () => {
      if (!qr.offsetWidth) return;
      const mx = Math.max(0, (innerWidth - qr.offsetWidth) / 2 - 8);
      const my = Math.max(0, (innerHeight - qr.offsetHeight) / 2 - 8);
      qx = Math.max(-mx, Math.min(mx, qx));
      qy = Math.max(-my, Math.min(my, qy));
      qr.style.setProperty("--dx", qx + "px");
      qr.style.setProperty("--dy", qy + "px");
    };
    new ResizeObserver(set).observe(qr);
    addEventListener("resize", set);
    drag(qg, (dx, dy) => { qx = sx + dx; qy = sy + dy; qr.classList.add("drag"); set(); }, () => qr.classList.remove("drag"), () => { sx = qx; sy = qy; });
    qg.addEventListener("keydown", (e) => {
      const k = /** @type {Record<string, [number, number]>} */ ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] })[e.key];
      if (!k) return;
      e.preventDefault(); e.stopPropagation(); qx += k[0] * 24; qy += k[1] * 24; set();
    });
    const label = () => {
      const min = qr.classList.contains("min");
      qg.setAttribute("aria-label", en() ? "Move QR panel (drag or arrow keys)" : "QR 창 옮기기(끌거나 화살표)");
      qm.setAttribute("aria-label", min ? (en() ? "Expand QR panel" : "QR 창 펼치기") : (en() ? "Collapse QR panel" : "QR 창 접기"));
      qm.setAttribute("aria-expanded", String(!min));
    };
    qm.onclick = () => { qr.classList.toggle("min"); label(); };
    addEventListener("langchange", label); label();
  }
  // 등장: 무늬가 가운데서 바깥으로(300ms). 폰이 붙으면 QR 창이 줄며 연결 점 자리로 흡수되고 점이 한 번 커졌다 돌아옴
  if (!qimg || !peer || !bar) return;
  let shown = false;
  new MutationObserver(() => {
    const vis = qr.style.display === "block";
    if (vis && !shown && !still()) qimg.animate([{ clipPath: "circle(0% at 50% 50%)" }, { clipPath: "circle(72% at 50% 50%)" }], { duration: 300, easing: EO, delay: TF });
    if (!vis && shown && peer.className === "on" && !still()) {
      const dot = /** @type {HTMLElement} */ (bar.classList.contains("min") ? $("grip") : peer.querySelector(".dot"));
      bar.classList.add("peek");
      qr.classList.add("flying");
      const a = qr.getBoundingClientRect(), b = dot.getBoundingClientRect();
      qr.animate([{ translate: "0 0", scale: "1", opacity: 1 }, { translate: `${b.left + b.width / 2 - a.left - a.width / 2}px ${b.top + b.height / 2 - a.top - a.height / 2}px`, scale: "0.04", opacity: 0.2 }], { duration: TS, easing: EIO }).finished.then(() => {
        qr.classList.remove("flying");
        dot.animate([{ transform: "scale(1)" }, { transform: "scale(1.8)" }, { transform: "scale(1)" }], { duration: TS, easing: EO });
        setTimeout(() => bar.classList.remove("peek"), 1200);
      });
    }
    shown = vis;
  }).observe(qr, { attributes: true, attributeFilter: ["style"] });
};
