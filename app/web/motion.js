// @ts-check
// 공용 움직임 헬퍼: 움직임 토큰(css/tokens.css)을 읽고, 줄인 움직임 설정을 한 곳에서 봄. 칸 숫자 안착, 버튼 진행 변형, 장 번호 롤링, FLIP, 시트 끌어내리기, 대화상자 스크롤 구분선
export const $ = (/** @type {string} */ id) => document.getElementById(id);
export const en = () => document.documentElement.lang === "en";
export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// 기본값은 tokens.css와 같음: 스타일시트가 늦게 붙어 변수가 비어 있어도 animate()가 빈 easing으로 실패하지 않게
const css = getComputedStyle(document.documentElement), tok = (/** @type {string} */ k, /** @type {string} */ d) => css.getPropertyValue(k).trim() || d;
const ms = (/** @type {string} */ k, /** @type {number} */ d) => parseFloat(tok(k, "")) || d;
export const EO = tok("--ease-out", "cubic-bezier(.16,1,.3,1)"), EIO = tok("--ease-in-out", "cubic-bezier(.65,0,.35,1)"), SPR = tok("--spring", "cubic-bezier(.2,.9,.25,1.12)"), TF = ms("--t-fast", 140), TB = ms("--t-base", 240), TS = ms("--t-slow", 380);
/** 글자·자식이 바뀌면 f */
export const watch = (/** @type {Node} */ n, /** @type {() => void} */ f) => new MutationObserver(f).observe(n, { childList: true, characterData: true, subtree: true });

/** 6칸 코드. 새로 들어온 숫자는 아래에서 칸으로 안착(붙여넣기는 20ms 간격 차례로), 지운 숫자는 짧게 빠짐 */
export const boxes = (/** @type {HTMLElement} */ w, /** @type {string} */ s, cur = -1) => {
  const old = [...w.children].map((b) => b.textContent).join("");
  let k = 0;
  w.replaceChildren(...[...Array(6)].map((_, i) => {
    const b = Object.assign(document.createElement("span"), { textContent: s[i] || "", className: (s[i] ? "on" : "") + (i === cur ? " cur" : "") });
    if (s[i] && s[i] !== old[i]) { b.classList.add("pop"); b.style.animationDelay = k++ * 20 + "ms"; }
    else if (!s[i] && old[i]) { b.classList.add("del"); b.dataset.o = old[i]; }
    return b;
  }));
};

/** 버튼이 같은 자리에서 진행 상태로 바뀜: 글자 사라짐 → 둥글게 줄며 얇은 원호 → 완료 체크 또는 실패 흔들림 → 원래대로 */
export const morph = (/** @type {HTMLElement} */ b, /** @type {"busy" | "ok" | "bad" | ""} */ m) => {
  b.classList.toggle("mph", m === "busy" || m === "ok"); b.classList.toggle("mok", m === "ok");
  if (m === "ok") setTimeout(() => morph(b, ""), still() ? 0 : 700);
  if (m === "bad" && !still()) b.animate([{ transform: "none" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "none" }], { duration: TS, easing: EIO });
};

/** FLIP: 가운데를 맞추고 폭 비율로 줄이고 늘려 a 자리의 요소가 b 자리처럼 보이게 하는 transform */
export const toward = (/** @type {DOMRect} */ a, /** @type {DOMRect} */ b) => `translate(${b.left + b.width / 2 - a.left - a.width / 2}px,${b.top + b.height / 2 - a.top - a.height / 2}px) scale(${b.width / a.width})`;

/** "3 / 12"처럼 바뀌는 글의 앞 숫자를 span.n으로 감싸 롤링(CSS). el이나 also가 바뀔 때마다 after(이전 숫자, 지금 숫자). 숫자가 그대로면 이전은 "" */
export const roll = (/** @type {HTMLElement} */ el, /** @type {Node[]} */ also, /** @type {(from: string, to: string) => void} */ after) => {
  let prev = "";
  const opt = { childList: true, characterData: true, subtree: true };
  const run = () => {
    mo.disconnect();
    const m = /^(\d+) \/ \d+$/.exec(el.textContent || "");
    el.classList.toggle("num", !!m);
    let from = "", to = "";
    if (m && el.firstChild?.nodeType === 3) {
      const n = Object.assign(document.createElement("span"), { className: "n", textContent: m[1] });
      if (prev && prev !== m[1]) { n.dataset.o = from = prev; n.classList.add(+m[1] > +prev ? "up" : "dn"); }
      el.firstChild.replaceWith(n);
      prev = to = m[1];
    }
    after(from, to);
    for (const n of [el, ...also]) mo.observe(n, opt);
  };
  const mo = new MutationObserver(run);
  run();
};

/** 시트: 손가락으로 1:1 끌어내리고, 놓을 때 속도(또는 끈 거리)로 닫힘 판정. 원본의 쓸어내리기 처리기보다 먼저 받음(capture) */
export const sheets = () => {
  /** @type {{ d: HTMLDialogElement, y0: number, dy: number, s: [number, number][] } | null} */ let sw = null;
  const pick = (/** @type {Event} */ e) => /** @type {Element} */ (e.target).closest?.("dialog[open]");
  document.addEventListener("touchstart", (e) => {
    const d = /** @type {HTMLDialogElement | null} */ (pick(e)); if (!d) return;
    e.stopPropagation(); sw = null;
    const db = d.querySelector(".db");
    if ((db && db.scrollTop > 0) || /** @type {Element} */ (e.target).closest("#air, #pw, input, [data-noswipe]")) return;
    sw = { d, y0: e.touches[0].clientY, dy: 0, s: [[performance.now(), 0]] };
  }, { capture: true, passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!pick(e)) return; e.stopPropagation(); if (!sw) return;
    sw.dy = Math.max(0, e.touches[0].clientY - sw.y0);
    sw.s.push([performance.now(), sw.dy]); if (sw.s.length > 6) sw.s.shift();
    sw.d.classList.add("held"); sw.d.style.transform = `translateY(${sw.dy}px)`;
  }, { capture: true, passive: true });
  const end = (/** @type {TouchEvent} */ e) => {
    if (!pick(e)) return; e.stopPropagation(); const s = sw; sw = null; if (!s || !s.dy) return;
    const [t0, y0] = s.s.find(([t]) => performance.now() - t < 100) || s.s[0], v = (s.dy - y0) / Math.max(1, performance.now() - t0); // px/ms
    const h = s.d.offsetHeight;
    s.d.classList.remove("held");
    if (v > 0.5 || s.dy > h * 0.35) {
      const dur = still() ? 0 : Math.max(TF, Math.min(TB, (h - s.dy) / Math.max(v, 1.2)));
      s.d.classList.add("swiped");
      s.d.animate([{ transform: `translateY(${s.dy}px)` }, { transform: `translateY(${h + 24}px)` }], { duration: dur, easing: EO, fill: "forwards" }).finished.then(() => {
        s.d.close(); s.d.style.transform = "";
        requestAnimationFrame(() => { s.d.getAnimations().forEach((a) => a.cancel()); s.d.classList.remove("swiped"); });
      });
    } else {
      s.d.animate([{ transform: `translateY(${s.dy}px)` }, { transform: "none" }], { duration: still() ? 0 : TB, easing: SPR });
      s.d.style.transform = "";
    }
  };
  document.addEventListener("touchend", end, { capture: true, passive: true });
  document.addEventListener("touchcancel", end, { capture: true, passive: true });
};

/** 대화상자 본문 스크롤: 위·아래에 더 있으면 1px 구분선 */
export const edges = () => {
  for (const db of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(".db"))) {
    const edge = () => { db.classList.toggle("st", db.scrollTop > 0); db.classList.toggle("sb", db.scrollTop + db.clientHeight < db.scrollHeight - 1); };
    db.addEventListener("scroll", edge, { passive: true });
    new ResizeObserver(edge).observe(db);
    new MutationObserver(edge).observe(db, { childList: true, subtree: true });
  }
};
