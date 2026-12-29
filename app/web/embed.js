// @ts-check
// Cue 연결 스크립트(#97). 웹 슬라이드 HTML에 한 줄: <script src="https://<Cue 주소>/embed.js"></script>
// Cue 화면 안(iframe)에서 열렸을 때만 동작하고, 이 스크립트를 준 Cue 출처하고만 postMessage로 주고받는다.
// 받음 {cue:1, t:"next"|"prev"|"go", page}, 보냄 {cue:1, t:"state", page, total, notes}
(() => {
  const me = /** @type {HTMLScriptElement | null} */ (document.currentScript);
  if (!me || parent === window) return;
  const CUE = new URL(me.src).origin, w = /** @type {any} */ (window);
  const rv = () => (w.Reveal?.isReady?.() ? w.Reveal : null);
  const marp = () => document.querySelectorAll("svg[data-marpit-svg]");
  const stage = () => document.querySelectorAll("#stage > section");
  const position = () => location.hash.match(/^#\/(\d+)\/(\d+)$/);
  const txt = (/** @type {Element | null | undefined} */ e) => e?.textContent?.trim() || "";
  /** 지금 장 번호·전체 장 수·노트. reveal.js는 API로, 그 밖엔 주소의 #번호와 장(section) 수로 */
  function state() {
    const r = rv();
    if (r) return { page: r.getSlidePastCount() + 1, total: r.getTotalSlides(), notes: r.getSlideNotes?.() || "" };
    // #/장/단계에서는 단계만 바뀌어도 리모컨에 응답해야 한다.
    const pos = position(), slides = stage();
    if (pos && slides.length) {
      const page = Math.min(slides.length, Math.max(1, +pos[1]));
      return { page, total: slides.length, step: pos[2], notes: txt(slides[page - 1].querySelector("aside.notes")) };
    }
    const secs = document.querySelectorAll(".slides > section, body > section, [data-slide]");
    const total = Math.max(1, marp().length || secs.length), page = Math.min(total, Math.max(1, +(location.hash.match(/(\d+)$/)?.[1] || 1)));
    const notes = marp().length ? [...document.querySelectorAll(`.bespoke-marp-note[data-index="${page - 1}"]`)].map(txt).join("\n") : txt(secs[page - 1]?.querySelector("aside.notes"));
    return { page, total, notes };
  }
  let last = "";
  const send = () => { const s = state(), j = JSON.stringify(s); if (j !== last) { last = j; parent.postMessage({ cue: 1, t: "state", ...s, notes: s.notes.slice(0, 8000) }, CUE); } };
  // 덱의 키보드 처리를 그대로 쓰도록 방향키를 흉내 냄
  const key = (/** @type {boolean} */ fwd) => { const k = fwd ? "ArrowRight" : "ArrowLeft"; (document.activeElement || document.body).dispatchEvent(new KeyboardEvent("keydown", { key: k, code: k, bubbles: true, cancelable: true })); };
  addEventListener("message", (e) => {
    if (e.source !== parent || e.origin !== CUE) return; // Cue 화면이 보낸 것만
    const m = e.data, r = rv();
    if (m?.cue !== 1) return;
    if (m.t === "next") r ? r.next() : key(true);
    else if (m.t === "prev") r ? r.prev() : key(false);
    else if (m.t === "go" && Number.isInteger(m.page)) {
      if (r) { const s = r.getSlides()[m.page - 1]; if (s) { const i = r.getIndices(s); r.slide(i.h, i.v); } }
      else if (position() && stage().length) {
        if (m.page >= 1 && m.page <= stage().length) location.hash = `#/${m.page}/1`;
      } else for (let d = m.page - state().page, i = 0; i < Math.min(Math.abs(d), 1000); i++) key(d > 0);
    }
    setTimeout(send, 50);
  });
  addEventListener("hashchange", send);
  setInterval(send, 1000); // 덱 안에서 바뀐 것도 놓치지 않게(바뀌었을 때만 보냄)
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", send); else send();
})();
