// UI v2 시안 전용: 원본 JS가 채우는 글자를 읽어 칸·링·롤링으로 보여 주고, 도구 막대·QR 창·알림을 옮기고 접게 함. 원본 동작은 바꾸지 않음
(() => {
  const $ = (/** @type {string} */ id) => document.getElementById(id);
  const en = () => document.documentElement.lang === "en";
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const watch = (/** @type {Node} */ n, /** @type {() => void} */ f) => new MutationObserver(f).observe(n, { childList: true, characterData: true, subtree: true });
  const boxes = (/** @type {HTMLElement} */ w, /** @type {string} */ s, cur = -1) => {
    const old = [...w.children].map((b) => b.textContent).join("");
    w.replaceChildren(...[...Array(6)].map((_, i) => Object.assign(document.createElement("span"), {
      textContent: s[i] || "", className: (s[i] ? "on" : "") + (i === cur ? " cur" : "") + (s[i] && s[i] !== old[i] && i === s.length - 1 ? " pop" : ""),
    })));
  };
  // 폰: 6자리 연결 코드 입력칸을 6칸으로
  const ci = /** @type {HTMLInputElement | null} */ ($("ci")), cb = $("cibx");
  if (ci && cb) {
    const draw = () => boxes(cb, ci.value.replace(/\D/g, "").slice(0, 6), document.activeElement === ci ? Math.min(ci.value.length, 5) : -1);
    for (const e of ["input", "focus", "blur"]) ci.addEventListener(e, draw);
    draw();
  }
  // 폰: 장 번호가 바뀌면 숫자가 위(이전 장이면 아래)로 밀려 바뀜. 지난 숫자는 ::before(글자 내용에 안 섞임)
  const st = $("st");
  if (st && cb) {
    let prev = "";
    const mo = new MutationObserver(() => {
      mo.disconnect();
      const m = /^(\d+) \/ \d+$/.exec(st.textContent || "");
      st.classList.toggle("num", !!m);
      if (m && st.firstChild?.nodeType === 3) {
        const n = Object.assign(document.createElement("span"), { className: "n", textContent: m[1] });
        if (prev && prev !== m[1]) { n.dataset.o = prev; n.classList.add(+m[1] > +prev ? "up" : "dn"); }
        st.firstChild.replaceWith(n); prev = m[1];
      }
      mo.observe(st, { childList: true, characterData: true, subtree: true });
    });
    mo.observe(st, { childList: true, characterData: true, subtree: true });
  }
  // PC: QR 아래 코드("123 456")를 6칸으로, 장 번호("3 / 12")로 진행 링
  const code = $("code"), kb = $("codebx"), info = $("info"), ring = $("ring");
  if (code && kb) watch(code, () => boxes(kb, (code.textContent || "").replace(/\D/g, "")));
  if (info && ring) watch(info, () => {
    const [a, b] = (info.textContent || "").split("/").map(Number);
    ring.style.setProperty("--p", String(b ? Math.min(a / b, 1) : 0));
  });

  /** 4px 넘게 움직여야 드래그. 그 전에 떼면 클릭으로 둠 @param {HTMLElement} h @param {(dx: number, dy: number, e: PointerEvent) => void} move @param {(dx: number, dy: number) => void} end */
  const drag = (h, move, end, start = () => {}) => {
    let x0 = 0, y0 = 0, on = false, id = -1;
    h.addEventListener("pointerdown", (e) => { const b = /** @type {Element} */ (e.target).closest("button"); if (e.button || (b && b !== h)) return; x0 = e.clientX; y0 = e.clientY; on = false; id = e.pointerId; h.setPointerCapture(id); });
    h.addEventListener("pointermove", (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - x0, dy = e.clientY - y0;
      if (!on && Math.hypot(dx, dy) >= 4) { on = true; h.dataset.drag = "1"; start(); }
      if (on) move(dx, dy, e);
    });
    const up = (/** @type {PointerEvent} */ e) => { if (e.pointerId !== id) return; id = -1; if (on) { end(e.clientX - x0, e.clientY - y0); setTimeout(() => delete h.dataset.drag); } };
    h.addEventListener("pointerup", up); h.addEventListener("pointercancel", up);
    h.addEventListener("click", (e) => { if (h.dataset.drag) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  };

  // PC 도구 막대: 손잡이(로고)로 어디든 끌고, 놓으면 가까운 가장자리에 붙음. 위·아래면 가로 막대. 위치는 기억
  const bar = $("bar"), grip = $("grip"), fold = $("fold");
  if (bar && grip && fold) {
    const M = 16, K = "v2bar";
    /** @type {{ e: string, t: number }} */ let pos = { e: "l", t: 0.5 };
    try { const p = JSON.parse(localStorage[K]); if ("lrtb".includes(p.e) && p.e.length === 1 && p.t >= 0 && p.t <= 1) pos = p; } catch {}
    const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(v, Math.max(a, b)));
    const place = () => {
      if (bar.classList.contains("drag")) return;
      bar.dataset.e = pos.e;
      const W = innerWidth, H = innerHeight, { width: w, height: h } = bar.getBoundingClientRect(), side = pos.e === "l" || pos.e === "r";
      const x = side ? (pos.e === "l" ? M : W - w - M) : clamp(pos.t * W - w / 2, M, W - w - M);
      const y = side ? clamp(pos.t * H - h / 2, M, H - h - M) : pos.e === "t" ? M : H - h - M;
      bar.style.left = x + "px"; bar.style.top = y + "px";
    };
    const save = () => { try { localStorage[K] = JSON.stringify(pos); } catch {} place(); };
    let bx = 0, by = 0;
    drag(grip, (dx, dy) => {
      bar.style.left = clamp(bx + dx, 0, innerWidth - 40) + "px"; bar.style.top = clamp(by + dy, 0, innerHeight - 40) + "px";
    }, () => {
      const r = bar.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, W = innerWidth, H = innerHeight;
      const d = { l: cx, r: W - cx, t: cy, b: H - cy };
      pos.e = /** @type {keyof typeof d} */ (Object.keys(d).reduce((a, k) => (d[/** @type {keyof typeof d} */ (k)] < d[/** @type {keyof typeof d} */ (a)] ? k : a)));
      pos.t = pos.e === "l" || pos.e === "r" ? cy / H : cx / W;
      bar.classList.remove("drag"); save();
    }, () => { const r = bar.getBoundingClientRect(); bx = r.left; by = r.top; bar.classList.add("drag"); });
    grip.addEventListener("pointerup", () => bar.classList.remove("drag"));
    grip.addEventListener("keydown", (e) => { // 화살표: 붙은 가장자리를 따라 옮기거나 다른 가장자리로. 발표 넘김 키로 새지 않게 막음
      const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!k) return;
      e.preventDefault(); e.stopPropagation();
      const side = pos.e === "l" || pos.e === "r", along = side ? k[1] : k[0], across = side ? k[0] : k[1];
      if (along) pos.t = clamp(pos.t + along * 0.05, 0, 1);
      else pos.e = side ? (across < 0 ? "l" : "r") : (across < 0 ? "t" : "b");
      save();
    });
    const label = () => {
      grip.setAttribute("aria-label", en() ? "Toolbar handle: drag or use arrow keys to move" + (bar.classList.contains("min") ? ", press to expand" : "") : "도구 막대 손잡이. 끌거나 화살표로 옮기기" + (bar.classList.contains("min") ? ", 누르면 펼치기" : ""));
      fold.setAttribute("aria-label", en() ? "Collapse toolbar (H)" : "도구 막대 접기 (H)");
      const lb = fold.querySelector(".lb"); if (lb) lb.textContent = en() ? "Collapse · H" : "접기 · H";
    };
    const setMin = (/** @type {boolean} */ on) => { bar.classList.toggle("min", on); label(); place(); (on ? grip : fold).focus({ preventScroll: true }); };
    fold.onclick = () => setMin(true);
    grip.onclick = () => { if (bar.classList.contains("min")) setMin(false); };
    addEventListener("keydown", (e) => {
      const t = /** @type {HTMLElement} */ (e.target);
      if (e.key.toLowerCase() !== "h" || e.ctrlKey || e.metaKey || e.altKey || t.closest("input,textarea,[contenteditable]") || document.querySelector("dialog[open]") || !document.body.classList.contains("has-pdf")) return;
      setMin(!bar.classList.contains("min"));
    });
    addEventListener("langchange", label);
    addEventListener("resize", place);
    new ResizeObserver(place).observe(bar);
    bar.classList.add("drag"); label(); place(); requestAnimationFrame(() => requestAnimationFrame(() => bar.classList.remove("drag")));
  }

  // PC QR 창: 손잡이로 옮기고, 접으면 제목·상태·버튼만 남김
  const qr = $("qr"), qg = $("qgrip"), qm = $("qmin");
  if (qr && qg && qm) {
    let qx = 0, qy = 0, sx = 0, sy = 0;
    const set = () => { qr.style.setProperty("--dx", qx + "px"); qr.style.setProperty("--dy", qy + "px"); };
    drag(qg, (dx, dy) => { qx = sx + dx; qy = sy + dy; qr.classList.add("drag"); set(); }, () => qr.classList.remove("drag"), () => { sx = qx; sy = qy; });
    qg.addEventListener("keydown", (e) => {
      const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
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

  // 대화상자 본문 스크롤: 위·아래에 더 있으면 1px 구분선. 폰은 본문을 내린 상태에서 끌어내려 닫기가 먼저 걸리지 않게
  for (const db of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(".db"))) {
    const edge = () => { db.classList.toggle("st", db.scrollTop > 0); db.classList.toggle("sb", db.scrollTop + db.clientHeight < db.scrollHeight - 1); };
    db.addEventListener("scroll", edge, { passive: true });
    new ResizeObserver(edge).observe(db);
    new MutationObserver(edge).observe(db, { childList: true, subtree: true });
    db.addEventListener("touchstart", (e) => { if (db.scrollTop > 0) e.stopPropagation(); }, { passive: true });
  }

  // PC 알림: x로 바로 닫거나 옆으로 밀어 닫기. 원본이 글자를 통째로 바꾸므로 닫기 버튼은 그때마다 다시 붙임
  const t = $("toast");
  if (t && qr) {
    const x = Object.assign(document.createElement("button"), { type: "button", className: "x" });
    x.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>';
    const close = () => { t.style.display = "none"; t.style.translate = ""; t.style.opacity = ""; };
    x.onclick = close;
    new MutationObserver(() => {
      x.setAttribute("aria-label", en() ? "Close notice" : "알림 닫기");
      if (!t.contains(x)) t.append(x);
      if (t.style.display !== "none") { t.style.translate = ""; t.style.opacity = ""; }
    }).observe(t, { childList: true, attributes: true, attributeFilter: ["style"] });
    drag(t, (dx) => { t.classList.add("drag"); t.style.translate = dx + "px 0"; t.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / 240)); }, (dx) => {
      t.classList.remove("drag");
      if (Math.abs(dx) > 80) { t.style.translate = (dx > 0 ? 1 : -1) * (still() ? 0 : 480) + "px 0"; t.style.opacity = "0"; setTimeout(close, still() ? 0 : 240); }
      else { t.style.translate = ""; t.style.opacity = ""; }
    });
  }
})();
