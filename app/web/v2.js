// UI v2 시안 전용: 원본 JS가 채우는 글자를 읽어 칸·링·롤링으로 보여 주고, 도구 막대·QR 창·알림·시트의 움직임을 맡음. 원본 동작은 바꾸지 않음
(() => {
  const $ = (/** @type {string} */ id) => document.getElementById(id);
  const en = () => document.documentElement.lang === "en";
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  // 움직임 토큰은 CSS 변수 한 곳에서 읽음
  const css = getComputedStyle(document.documentElement), tok = (/** @type {string} */ k) => css.getPropertyValue(k).trim();
  const ms = (/** @type {string} */ k) => parseFloat(tok(k)) || 0;
  const EO = tok("--ease-out"), EIO = tok("--ease-in-out"), SPR = tok("--spring"), TF = ms("--t-fast"), TB = ms("--t-base"), TS = ms("--t-slow");
  const watch = (/** @type {Node} */ n, /** @type {() => void} */ f) => new MutationObserver(f).observe(n, { childList: true, characterData: true, subtree: true });
  /** 6칸 코드. 새로 들어온 숫자는 아래에서 칸으로 안착(붙여넣기는 20ms 간격 차례로), 지운 숫자는 짧게 빠짐 */
  const boxes = (/** @type {HTMLElement} */ w, /** @type {string} */ s, cur = -1) => {
    const old = [...w.children].map((b) => b.textContent).join("");
    let k = 0;
    w.replaceChildren(...[...Array(6)].map((_, i) => {
      const b = Object.assign(document.createElement("span"), { textContent: s[i] || "", className: (s[i] ? "on" : "") + (i === cur ? " cur" : "") });
      if (s[i] && s[i] !== old[i]) { b.classList.add("pop"); b.style.animationDelay = k++ * 20 + "ms"; }
      else if (!s[i] && old[i]) { b.classList.add("del"); b.dataset.o = old[i]; }
      return b;
    }));
  };
  // 쓰는 말이 두 언어인 v2 전용 글(원본 i18n.js는 건드리지 않음)
  const V2 = /** @type {Record<string, [string, string]>} */ ({
    tipPpt: ["PPT는 PDF로 내보내면 돼요", "Export PowerPoint as PDF"], how: ["방법", "How"], tipLocal: ["파일은 이 PC 밖으로 안 나가요", "Files never leave this PC"], more: ["자세히", "Details"],
    webHelp: ["주소와 페이지는 이 브라우저가 직접 불러와요. Cue 서버는 거치지 않아요.", "This browser loads the deck directly, not through Cue's server."],
    webMore: ["다른 도구로 만든 슬라이드라면", "Slides made with other tools"],
    d1a: ["주민 발표회", "Town meeting"], d1b: ["우리 동네 분리수거 개선안", "Fixing recycling on our street"], d1c: ["2026 · 3팀", "2026 · Team 3"],
    d2a: ["현재 재활용률", "Recycling rate today"], d2b: ["전국 평균보다 9%p 낮아요", "9 points below the national average"],
    d3a: ["배출 시간대별 혼입률", "Contamination by drop-off time"], d3b: ["아침", "AM"], d3c: ["낮", "Noon"], d3d: ["밤", "Night"],
    dlive: ["연결됨", "Connected"], d4a: ["제안", "Proposal"], d4b: ["밤 수거함 1곳 추가", "Add one night bin"], d4c: ["질문 받겠습니다", "Questions?"],
    dn1: ["인사하고 오늘 주제를 한 문장으로", "Greet, then state the topic in one line"], dn2: ["32%를 먼저 말하고 잠깐 멈추기", "Say 32% first, then pause"],
    dn3: ["밤 막대를 레이저로 짚으며 설명", "Point at the night bar with the laser"], dn4: ["제안 한 줄 읽고 질문 받기", "Read the proposal, take questions"],
  });
  const v2t = () => { for (const e of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("[data-v2]"))) e.textContent = V2[e.dataset.v2 || ""]?.[en() ? 1 : 0] ?? e.textContent; };
  v2t(); addEventListener("langchange", v2t);
  /** 주요 버튼이 같은 자리에서 진행 상태로 바뀜: 글자 사라짐 → 둥글게 줄며 얇은 원호 → 완료 체크 또는 실패 흔들림 → 원래대로 */
  const morph = (/** @type {HTMLElement} */ b, /** @type {"busy" | "ok" | "bad" | ""} */ m) => {
    b.classList.toggle("mph", m === "busy" || m === "ok"); b.classList.toggle("mok", m === "ok");
    if (m === "ok") setTimeout(() => morph(b, ""), still() ? 0 : 700);
    if (m === "bad" && !still()) b.animate([{ transform: "none" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "none" }], { duration: TS, easing: EIO });
  };
  // ===== 폰 =====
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
  if (st && notes && cb) {
    let prev = "", prevNotes = /** @type {string | null} */ (null);
    const opt = { childList: true, characterData: true, subtree: true };
    const mo = new MutationObserver(() => {
      mo.disconnect();
      const m = /^(\d+) \/ \d+$/.exec(st.textContent || ""), txt = notes.textContent || "";
      st.classList.toggle("num", !!m);
      if (m && st.firstChild?.nodeType === 3) {
        const n = Object.assign(document.createElement("span"), { className: "n", textContent: m[1] });
        const moved = prev && prev !== m[1];
        if (moved) { n.dataset.o = prev; n.classList.add(+m[1] > +prev ? "up" : "dn"); }
        st.firstChild.replaceWith(n);
        if (moved && prevNotes !== null && prevNotes !== txt && !still()) swap(prevNotes, +m[1] > +prev);
        prev = m[1];
      }
      prevNotes = txt;
      mo.observe(st, opt); mo.observe(notes, opt);
    });
    const swap = (/** @type {string} */ old, /** @type {boolean} */ up) => {
      const g = Object.assign(document.createElement("div"), { className: "ghost", textContent: old });
      g.setAttribute("aria-hidden", "true"); g.style.fontSize = getComputedStyle(notes).fontSize;
      notes.before(g);
      const d = up ? -1 : 1;
      g.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateY(${d * 8}px)` }], { duration: TB * 0.7, easing: EO, fill: "forwards" }).finished.then(() => g.remove(), () => g.remove());
      notes.animate([{ opacity: 0, transform: `translateY(${-d * 8}px)` }, { opacity: 1, transform: "none" }], { duration: TB, easing: EO, delay: TB * 0.25, fill: "backwards" });
    };
    mo.observe(st, opt); mo.observe(notes, opt);
  }
  if (pgb && cb) new MutationObserver(() => {
    const a = +(pgb.getAttribute("aria-valuenow") || 0), b = +(pgb.getAttribute("aria-valuemax") || 1);
    pgb.style.setProperty("--p", String(b ? Math.min(a / b, 1) : 0));
  }).observe(pgb, { attributes: true, attributeFilter: ["aria-valuenow", "aria-valuemax"] });
  // 시트: 손가락으로 1:1 끌어내리고, 놓을 때 속도(또는 끈 거리)로 닫힘 판정. 원본의 쓸어내리기 처리기보다 먼저 받음
  if (cb) {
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
  }

  // 폰 흐름: 접속 직후 상태 글 롤링 → 컨트롤 섬이 올라오고 → 큰 장 번호가 이어서. 레이저 시트는 섬에서 커져 나옴. 마지막 장 도달은 짧은 진동 2회
  const cs = $("cs"), conn = $("conn"), isl = $("R"), pd = $("pd");
  if (cs && conn && isl && st && cb) {
    let last = cs.textContent;
    watch(cs, () => { if (cs.textContent === last) return; last = cs.textContent; if (!still()) cs.animate([{ opacity: 0, transform: "translateY(60%)" }, { opacity: 1, transform: "none" }], { duration: TB, easing: EO }); });
    new MutationObserver(() => {
      if (document.body.classList.contains("live") || !/on|bad/.test(conn.className)) return;
      document.body.classList.add("live");
      if (!still()) st.animate([{ opacity: 0, transform: "translateY(8px) scale(.98)" }, { opacity: 1, transform: "none" }], { duration: TS, delay: TB, easing: EO, fill: "backwards" });
    }).observe(conn, { attributes: true, attributeFilter: ["class"] });
    let lastTot = "";
    watch(st, () => { const m = /^(\d+) \/ (\d+)$/.exec(st.textContent || ""); if (!m) return; const k = m[1] + "/" + m[2]; if (m[1] === m[2] && k !== lastTot && lastTot && !localStorage.vo) navigator.vibrate?.([10, 60, 10]); lastTot = k; });
    if (pd) new MutationObserver(() => {
      if (!pd.open || still()) return;
      const r = isl.getBoundingClientRect(), q = pd.getBoundingClientRect();
      pd.animate([{ transform: `translate(${r.left - q.left}px,${r.top - q.top}px) scale(${r.width / q.width},${r.height / q.height})`, borderRadius: "32px" }, { transform: "none", borderRadius: "28px 28px 0 0" }], { duration: TS, easing: EO });
      for (const c of pd.children) /** @type {HTMLElement} */ (c).animate([{ opacity: 0 }, { opacity: 1 }], { duration: TB, delay: TF, easing: EO, fill: "backwards" });
    }).observe(pd, { attributes: true, attributeFilter: ["open"] });
  }

  // ===== PC =====
  const code = $("code"), kb = $("codebx"), info = $("info"), ring = $("ring");
  if (code && kb) watch(code, () => boxes(kb, (code.textContent || "").replace(/\D/g, "")));
  if (info && ring) watch(info, () => {
    const [a, b] = (info.textContent || "").split("/").map(Number);
    ring.style.setProperty("--p", String(b ? Math.min(a / b, 1) : 0));
  });

  /** 4px 넘게 움직여야 드래그(그 전에 떼면 클릭). 위치는 누른 점 기준이라 판정 순간에 튀지 않음
   * @param {HTMLElement} h @param {(dx: number, dy: number) => void} move @param {(vx: number, vy: number) => void} end 속도 px/ms @param {() => void} [down] */
  const drag = (h, move, end, down = () => {}) => {
    let x0 = 0, y0 = 0, on = false, id = -1; /** @type {[number, number, number][]} */ let s = [];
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

  // 도구 막대: 로고 = 손잡이. 끌면 1:1로 따라오고, 놓으면 던진 속도를 이어받아 가까운 가장자리에 붙음(위·아래면 가로). 누르면 접기/펼치기
  const bar = $("bar"), grip = $("grip");
  if (bar && grip) {
    const M = 16, K = "v2bar";
    /** @type {{ e: string, t: number }} */ let pos = { e: "l", t: 0.5 };
    try { const p = JSON.parse(localStorage[K]); if (["l", "r", "t", "b"].includes(p.e) && p.t >= 0 && p.t <= 1) pos = p; } catch {}
    const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(v, Math.max(a, b)));
    let ox = 0, oy = 0, raf = 0; // 위치 보정(transform). left/top은 붙은 자리만
    const off = (/** @type {number} */ x, /** @type {number} */ y) => { ox = x; oy = y; bar.style.transform = x || y ? `translate3d(${x}px,${y}px,0)` : ""; };
    const place = () => {
      bar.dataset.e = pos.e;
      const W = innerWidth, H = innerHeight, { width: w, height: h } = bar.getBoundingClientRect(), side = pos.e === "l" || pos.e === "r";
      const x = side ? (pos.e === "l" ? M : W - w - M) : clamp(pos.t * W - w / 2, M, W - w - M);
      const y = side ? clamp(pos.t * H - h / 2, M, H - h - M) : pos.e === "t" ? M : H - h - M;
      bar.style.left = x + "px"; bar.style.top = y + "px";
    };
    /** 보정값을 0으로 스프링(초기 속도 px/ms 이어받음). rAF로 transform만 바꿈 */
    const spring = (vx = 0, vy = 0) => {
      cancelAnimationFrame(raf);
      if (still()) return off(0, 0);
      const k = 380, c = 2 * Math.sqrt(k) * 0.8; let x = ox, y = oy, ux = vx * 1000, uy = vy * 1000, t = performance.now();
      bar.style.willChange = "transform";
      const step = (/** @type {number} */ now) => {
        const dt = Math.min(0.032, (now - t) / 1000); t = now;
        ux += (-k * x - c * ux) * dt; x += ux * dt; uy += (-k * y - c * uy) * dt; y += uy * dt;
        if (Math.abs(x) < 0.4 && Math.abs(y) < 0.4 && Math.abs(ux) < 8 && Math.abs(uy) < 8) { off(0, 0); bar.style.willChange = ""; return; }
        off(x, y); raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    /** 보이는 자리를 유지한 채 새 자리로 옮기고 스프링으로 붙임(FLIP) */
    const moveTo = (/** @type {{ e: string, t: number }} */ p, vx = 0, vy = 0) => {
      const a = bar.getBoundingClientRect();
      pos = p; try { localStorage[K] = JSON.stringify(pos); } catch {}
      place(); const b = bar.getBoundingClientRect();
      off(ox + a.left - b.left, oy + a.top - b.top); spring(vx, vy);
    };
    drag(grip, (dx, dy) => { off(bx + dx, by + dy); }, (vx, vy) => {
      bar.classList.remove("drag");
      const r = bar.getBoundingClientRect(), W = innerWidth, H = innerHeight;
      const cx = clamp(r.left + r.width / 2 + vx * 140, 0, W), cy = clamp(r.top + r.height / 2 + vy * 140, 0, H); // 던진 방향으로 조금 더 간 자리 기준
      const d = { l: cx, r: W - cx, t: cy, b: H - cy };
      const e = /** @type {"l" | "r" | "t" | "b"} */ (["l", "r", "t", "b"].reduce((a, k) => (d[/** @type {"l"} */ (k)] < d[/** @type {"l"} */ (a)] ? k : a)));
      moveTo({ e, t: e === "l" || e === "r" ? cy / H : cx / W }, vx, vy);
    }, () => { cancelAnimationFrame(raf); bx = ox; by = oy; bar.classList.add("drag"); });
    let bx = 0, by = 0;
    grip.addEventListener("pointerup", () => { if (!grip.dataset.drag) { bar.classList.remove("drag"); if (ox || oy) spring(); } });
    grip.addEventListener("keydown", (e) => { // 화살표: 붙은 가장자리를 따라 옮기거나 다른 가장자리로. 발표 넘김 키로 새지 않게 막음
      const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!k) return;
      e.preventDefault(); e.stopPropagation();
      const side = pos.e === "l" || pos.e === "r", along = side ? k[1] : k[0], across = side ? k[0] : k[1];
      moveTo(along ? { e: pos.e, t: clamp(pos.t + along * 0.05, 0, 1) } : { e: side ? (across < 0 ? "l" : "r") : (across < 0 ? "t" : "b"), t: pos.t });
    });

    // 접기/펼치기(FLIP): 모양은 clip-path, 로고는 transform, 아이콘은 opacity·scale. 진행 중 다시 누르면 그 자리에서 반대로
    /** @type {{ a: Animation[], min: boolean, g: number } | null} */ let cur = null;
    const kids = () => /** @type {HTMLElement[]} */ ([...bar.children]).filter((c) => c !== grip && getComputedStyle(c).display !== "none");
    const label = () => {
      const min = bar.classList.contains("min");
      grip.setAttribute("aria-label", en() ? "Collapse/expand toolbar" : "툴바 접기/펼치기");
      grip.setAttribute("aria-expanded", String(!min));
      const lb = grip.querySelector(".lb"); if (lb) lb.textContent = en() ? (min ? "Click to expand · drag to move" : "Click to collapse · drag to move") : (min ? "누르면 펼치기 · 끌어서 옮기기" : "누르면 접기 · 끌어서 옮기기");
    };
    const inset = (/** @type {DOMRect} */ o, /** @type {DOMRect} */ i) => `inset(${i.top - o.top}px ${o.right - i.right}px ${o.bottom - i.bottom}px ${i.left - o.left}px round 28px)`;
    const gt = (/** @type {DOMRect} */ from, /** @type {DOMRect} */ to) => `translate(${to.left + to.width / 2 - from.left - from.width / 2}px,${to.top + to.height / 2 - from.top - from.height / 2}px) scale(${to.width / from.width})`;
    const finish = (/** @type {NonNullable<typeof cur>} */ c, /** @type {number} */ g) => Promise.all(c.a.map((a) => a.finished)).then(() => {
      if (cur !== c || c.g !== g) return;
      bar.classList.toggle("min", c.min); place();
      for (const a of c.a) a.cancel();
      bar.classList.remove("anim"); bar.style.willChange = ""; cur = null; label();
    }, () => {});
    const toggle = () => {
      if (cur) { cur.min = !cur.min; cur.g++; for (const a of cur.a) a.reverse(); finish(cur, cur.g); label(); return; }
      cancelAnimationFrame(raf); off(0, 0);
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
        a.push(grip.animate([{ transform: "none" }, { transform: gt(Ge, Gd) }], o));
      } else {
        const D = bar.getBoundingClientRect(), Gd = grip.getBoundingClientRect();
        bar.classList.remove("min"); place(); const E = bar.getBoundingClientRect(), Ge = grip.getBoundingClientRect();
        const o = { duration: 340, easing: "cubic-bezier(.2,.9,.25,1.15)", fill: /** @type {FillMode} */ ("both") };
        a.push(bar.animate([{ clipPath: inset(E, D) }, { clipPath: "inset(0px 0px 0px 0px round 28px)" }], o));
        a.push(grip.animate([{ transform: gt(Ge, Gd) }, { transform: "none" }], o));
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
    addEventListener("resize", place);
    new ResizeObserver(() => { if (!cur) place(); }).observe(bar);
    label(); place();
  }

  // QR 창: 손잡이로 1:1 옮기고, 접으면 제목·상태·버튼만 남김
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

  // 알림: x로 바로 닫거나 옆으로 밀어 닫기. 원본이 글자를 통째로 바꾸므로 닫기 버튼은 그때마다 다시 붙임
  const t = $("toast");
  if (t && qr) {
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
    if (!b || !sEl || !qr) continue;
    new MutationObserver(() => {
      if (b.getAttribute("aria-busy") === "true") return morph(b, "busy");
      if (!b.classList.contains("mph")) return;
      setTimeout(() => { const t = sEl.textContent || ""; const no = bad.some((k) => t.startsWith(window.tr(k).slice(0, 6))); morph(b, no ? "" : "ok"); if (no) morph(b, "bad"); });
    }).observe(b, { attributes: true, attributeFilter: ["aria-busy"] });
  }

  // PC 흐름: 파일을 열면 카드 자리에서 발표 화면이 커져 나오고 첫 화면 글은 먼저 흐려짐
  const homeEl = $("home"), cv = $("c"), cg = /** @type {HTMLCanvasElement | null} */ ($("cg")), card = /** @type {HTMLElement | null} */ (document.querySelector(".card"));
  if (homeEl && cv && card) {
    /** @type {{ r: DOMRect, t: number } | null} */ let launch = null;
    const mark = () => { launch = { r: card.getBoundingClientRect(), t: Date.now() }; };
    $("file")?.addEventListener("change", mark); $("wf")?.addEventListener("submit", mark); addEventListener("drop", mark, true);
    new MutationObserver(() => {
      const on = document.body.classList.contains("has-pdf");
      if (!on || !launch || Date.now() - launch.t > 20000 || still()) { if (on) launch = null; return; }
      const from = launch.r; launch = null;
      homeEl.classList.add("leaving");
      homeEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: TB * 0.7, easing: EO, fill: "forwards" }).finished.then(() => { homeEl.classList.remove("leaving"); homeEl.getAnimations().forEach((a) => a.cancel()); });
      requestAnimationFrame(() => {
        const tg = document.body.classList.contains("web") ? $("deckf") : cv; if (!tg) return;
        const to = tg.getBoundingClientRect(); if (!to.width) return;
        tg.animate([{ transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px,${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${from.width / to.width})`, opacity: 0.6, borderRadius: "28px" }, { transform: "none", opacity: 1, borderRadius: "0px" }], { duration: TS, easing: EO });
      });
    }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }
  // 장 넘김: 0.2초 크로스페이드. 그리기 시작(캔버스 크기 다시 정함) 때 지난 장을 덮고, 다 그리면 걷어 냄
  if (cv && cg && info) {
    let has = false;
    const copy = () => { cg.width = cv.width; cg.height = cv.height; cg.style.width = cv.style.width; cg.style.height = cv.style.height; cg.getContext("2d")?.drawImage(/** @type {HTMLCanvasElement} */ (cv), 0, 0); has = true; };
    new MutationObserver(() => { if (has && !still() && document.body.classList.contains("has-pdf")) { cg.getAnimations().forEach((a) => a.cancel()); cg.style.opacity = "1"; } }).observe(cv, { attributes: true, attributeFilter: ["style", "width", "height"] });
    watch(info, () => {
      if (cg.style.opacity !== "1") return void requestAnimationFrame(copy);
      cg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: EO }).finished.then(() => { cg.style.opacity = "0"; copy(); }, () => {});
      cg.style.opacity = "0";
    });
  }
  // QR 등장: 무늬가 가운데서 바깥으로(300ms). 폰이 붙으면 QR 창이 줄며 연결 점 자리로 흡수되고 점이 한 번 커졌다 돌아옴
  const qimg = $("qrimg"), peer = $("peer");
  if (qr && qimg && peer && bar) {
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
  }

  // 웹 슬라이드 한 줄: 좁으면 속성 경계에서 끊기게 <wbr>(글자 내용은 그대로라 복사 값 같음). 복사되면 체크
  const embc = $("embc"), embcp = $("embcp");
  if (embc && embcp) {
    const brk = () => { // 끊는 자리는 src= 앞 하나뿐: 두 조각을 각각 nowrap으로 묶음
      const t = embc.textContent || "", i = t.indexOf(" src=");
      if (embc.querySelector(".nw") || i < 0) return;
      const nw = (/** @type {string} */ x) => Object.assign(document.createElement("span"), { className: "nw", textContent: x });
      embc.replaceChildren(nw(t.slice(0, i + 1)), document.createElement("wbr"), nw(t.slice(i + 1)));
    };
    watch(embc, brk); brk();
    watch(embcp, () => { embcp.classList.toggle("done", embcp.textContent === window.tr("copied")); embcp.title = window.tr("embCopy"); });
    embcp.title = window.tr("embCopy");
  }

  const hm = $("home");
  if (hm && qr) hm.addEventListener("scroll", () => document.body.classList.toggle("scrolled", hm.scrollTop > 24), { passive: true });

  // 첫 화면: 창 어디에 끌어 놓아도 파일 받기(놓기 칸으로 넘김). 끌고 들어오면 카드 강조, 데모는 흐려짐
  const drop = $("drop"), file = /** @type {HTMLInputElement | null} */ ($("file"));
  if (drop && file && qr) {
    const home = () => !document.body.classList.contains("has-pdf");
    addEventListener("dragover", (e) => { if (!home() || drop.contains(/** @type {Node} */ (e.target))) return; e.preventDefault(); drop.classList.add("over"); });
    addEventListener("dragleave", (e) => { if (!e.relatedTarget) drop.classList.remove("over"); });
    addEventListener("drop", (e) => {
      if (!home() || drop.contains(/** @type {Node} */ (e.target))) return;
      e.preventDefault(); drop.classList.remove("over");
      if (e.dataTransfer?.files.length) { file.files = e.dataTransfer.files; file.dispatchEvent(new Event("change")); }
    });
  }

  // 동작 데모: 4장 발표를 12초에 한 바퀴. 한 번에 하나만 움직이고(원인 → 결과), 나머지는 멈춤
  // 폰 '다음' 누름 → 약 150ms 뒤(중계 지연) 화면 넘김 280ms·장 번호 롤링 → 노트 교체 → (그래프 장) 레이저가 밤 막대를 짚음 → 처음으로 페이드
  const demo = /** @type {HTMLElement | null} */ (document.querySelector(".demo"));
  if (demo && !still()) {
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
        const s2 = scr.getBoundingClientRect(), vp = /** @type {HTMLElement} */ (scr.firstElementChild).getBoundingClientRect();
        const inS = getComputedStyle(scr).display !== "none" && e.clientX >= vp.left && e.clientX <= vp.right && e.clientY >= vp.top && e.clientY <= vp.bottom;
        if (inS !== onScr) { onScr = inS; lzm.style.opacity = inS ? "1" : "0"; if (!inS) { lx = ly = -1; } }
        mx = e.clientX - vp.left; my = e.clientY - vp.top; void s2;
        kick();
      }, { passive: true });
      demo.addEventListener("pointerenter", () => { over = true; sync(); });
      demo.addEventListener("pointerleave", () => { over = false; onScr = false; lzm.style.opacity = "0"; lx = ly = -1; sync(); });
    }
    sync();
  }

  // 대화상자 본문 스크롤: 위·아래에 더 있으면 1px 구분선
  for (const db of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(".db"))) {
    const edge = () => { db.classList.toggle("st", db.scrollTop > 0); db.classList.toggle("sb", db.scrollTop + db.clientHeight < db.scrollHeight - 1); };
    db.addEventListener("scroll", edge, { passive: true });
    new ResizeObserver(edge).observe(db);
    new MutationObserver(edge).observe(db, { childList: true, subtree: true });
  }
  void TS;
})();
