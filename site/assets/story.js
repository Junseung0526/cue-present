// 안내 사이트의 단계별 시연과 리모컨 체험.
// CSP: 외부 스크립트 파일만 쓴다(인라인 금지).
(function () {
  var reduce = matchMedia("(prefers-reduced-motion: reduce)");
  // 영문판(site/en/)도 같은 파일을 쓴다. html lang으로 화면 글자를 고르고, 에셋 경로는 이 스크립트 위치 기준
  var EN = document.documentElement.lang === "en", L = function (ko, en) { return EN ? en : ko; };
  var ASSET = (document.currentScript && document.currentScript.src || "assets/story.js").replace(/story\.js.*$/, "");

  // 시연 영상: 움직임 줄이기면 첫 화면(poster)에서 멈춤
  var v = document.getElementById("promo"), b = document.getElementById("promo-toggle");
  if (v && b) {
    var sync = function () { b.textContent = v.paused ? L("재생", "Play") : L("일시정지", "Pause"); };
    if (reduce.matches) { v.removeAttribute("autoplay"); v.pause(); }
    b.onclick = function () { v.paused ? v.play() : v.pause(); };
    v.onplay = v.onpause = sync; sync();
  }

  // 형광펜 획: 요소마다 페이지를 열 때 한 번 정한다(약 35%는 두 번 찍찍). 움직임 줄이기면 1획 그대로
  if (!reduce.matches) document.querySelectorAll(".hl").forEach(function (m) {
    var r = function (a, b) { return a + Math.random() * (b - a); }, st = m.style, two = Math.random() < 0.35, k1 = r(0.96, 1.02);
    var tilt = r(-1, 1);
    st.setProperty("--k1", k1.toFixed(3)); st.setProperty("--a1", (100 + tilt).toFixed(2) + "deg"); st.setProperty("--h1", r(33, 39).toFixed(1) + "%");
    if (two) {
      // 왕복: 둘째 획은 오른쪽에서 돌아오며 85~95% 길이, 3~6px 위, 기울기는 첫 획과 반대로 1~2도
      st.setProperty("--k2", (k1 * r(0.85, 0.95)).toFixed(3)); st.setProperty("--a2", (100 - (tilt >= 0 ? 1 : -1) * r(1, 2)).toFixed(2) + "deg");
      st.setProperty("--h2", r(30, 36).toFixed(1) + "%"); st.setProperty("--y2", "calc(92% - " + r(3, 6).toFixed(1) + "px)");
      m.dataset.strokes = 2;
    }
  });

  var stage = document.querySelector(".story .stage"), beats = document.querySelectorAll(".beat");
  if (!stage || !("IntersectionObserver" in window)) return;
  document.documentElement.classList.add("story-js");
  var q = function (s) { return stage.querySelector(s); };

  // 데모 덱(site/assets/sample/cue-demo.pptx)의 실제 제목·노트
  var T_KO = ["Cue 사용법을 1분 안에", "폰으로 넘기기", "노트 보기", "화면 가리기", "타이머와 리허설", "끝내기와 요약"];
  var N_KO = [
    "지금 폰에 보이는 이 글이 발표자 노트예요. 이 샘플은 실제 발표처럼 넘겨 보며 Cue의 핵심 기능을 1분 안에 익힐 수 있게 만들었습니다.",
    "교탁 앞 노트북에서 떨어져 걸어 다니면서도 폰으로 슬라이드를 넘길 수 있어요. PC 키보드의 방향키나 USB 클리커도 함께 쓸 수 있습니다.",
    "지금 읽고 계신 이 문장처럼, 원본 PPTX의 발표자 노트가 폰 화면에만 나타납니다. 청중에게 보이는 PC 화면에는 노트가 뜨지 않습니다.",
    "청중의 시선을 발표자에게 모으고 싶을 때 '화면 가리기'를 눌러 보세요. PC 화면이 검게 바뀌고, 다시 누르면 돌아옵니다.",
    "첫 장을 넘기는 순간 타이머가 흐르기 시작합니다. 목표 시간을 정해 두면 남은 시간과 진행 막대를 보며 페이스를 맞출 수 있어요.",
    "축하합니다, 1분 체험을 모두 마쳤습니다. 이제 내 발표 PDF와 원본 PPTX를 끌어다 놓고 똑같이 연결해 보세요."
  ];
  // 영문판: 영어 데모 덱(cue-demo-en) 장 이미지(slide-N-en)와 그 제목, 줄인 노트
  var T = EN ? ["Learn Cue in one minute", "Advance from your phone", "See your notes", "Black out the screen", "Timer and rehearsal", "Finish and summary"] : T_KO;
  var N = EN ? [
    "The text on your phone right now is your speaker note. This sample deck walks you through Cue in about a minute.",
    "Walk away from the laptop and keep advancing from your phone. Arrow keys and USB clickers work too.",
    "Like this sentence, notes from the original PPTX show only on your phone. The audience’s screen never shows them.",
    "Want the room’s eyes on you? Tap Black out. The screen goes dark; tap again to bring it back.",
    "The timer starts when you leave the first slide. Set a target and pace yourself with the time left and the progress bar.",
    "That’s the tour. Now drop in your own PDF and the original PPTX, and connect the same way."
  ] : N_KO;
  var GOAL = 300; // 폰에 넣어 둔 발표 시간 5분
  // 장면별 상태: pc 화면, 장, 폰 화면, 누르는 버튼, 경과 초, 신호 방향
  var S = {
    1: { pc: "home", ph: "off" },
    2: { pc: "qr", p: 1, ph: "cam" },
    3: { pc: "slide", p: 1, ph: "rm", t: 0, sig: "up" },
    4: { pc: "slide", p: 2, ph: "rm", t: 38, press: "next", sig: "to-pc" },
    5: { pc: "slide", p: 3, ph: "rm", t: 81, press: "next", sig: "to-pc" },
    6: { pc: "slide", p: 4, ph: "rm", t: 125, press: "bk", black: 1, sig: "to-pc" },
    7: { pc: "slide", p: 5, ph: "rm", t: 172, press: "next", sig: "to-pc" },
    8: { pc: "slide", p: 6, ph: "rm", t: 210, key: 1, sig: "to-ph" },
    9: { pc: "slide", p: 6, ph: "rm", t: 221, dlg: "notes" },
    10: { pc: "slide", p: 6, ph: "end", t: 262, dlg: "sum", sig: "to-pc" }
  };
  var mss = function (s) { return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  var pad = function (s) { return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };
  function restart(el, c) { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); }

  // 무대 하나(PC+폰)를 상태 s로 그린다. 이야기 무대와 '직접 눌러 보기'가 같이 쓴다
  function view(root) {
    var q = function (x) { return root.querySelector(x); }, shownT = 0, raf = 0;
    function setT(v) {
      shownT = v; q(".r-el").textContent = pad(v);
      q(".r-rem").textContent = v <= GOAL ? L("남음 ", "") + mss(GOAL - v) + L("", " left") : "+" + pad(v - GOAL) + L(" 초과", " over");
    }
    function count(to) { // 이전 값에서 새 값까지 세어 올림
      cancelAnimationFrame(raf); raf = 0;
      var from = shownT, t0 = performance.now(), dur = reduce.matches ? 0 : 700;
      (function step(now) {
        var k = dur ? Math.min(1, (now - t0) / dur) : 1;
        setT(Math.round(from + (to - from) * k));
        raf = k < 1 ? requestAnimationFrame(step) : 0;
      })(t0);
    }
    function show(s, fwd) {
      root.dataset.pc = s.pc; root.dataset.ph = s.ph;
      root.dataset.dlg = s.dlg || ""; root.dataset.black = s.black ? "1" : ""; root.dataset.key = s.key ? "1" : "";
      var p = s.p || 1, last = p === 6;
      root.querySelectorAll(".slides img").forEach(function (im) { im.classList.toggle("on", +im.dataset.p === p); im.classList.toggle("past", +im.dataset.p < p); });
      q(".pn").textContent = p;
      q(".r-pg i").style.transform = "scaleX(" + p / 6 + ")";
      if (q(".r-notes").textContent !== N[p - 1]) { q(".r-notes").textContent = N[p - 1]; if (fwd) restart(q(".r-notes"), "in"); }
      q(".r-end").textContent = last ? L("마지막 장", "Last slide") : p === 1 ? L("첫 장", "First") : "";
      q(".r-nx").classList.toggle("last", last);
      q(".r-next").textContent = last ? L("마지막 장", "Last slide") : L("다음", "Next");
      q(".r-next").classList.toggle("dis", last);
      q(".r-prev").classList.toggle("dis", p === 1);
      if (!last) { q(".r-th").src = ASSET + "story/slide-" + (p + 1) + (EN ? "-en" : "") + ".webp"; q(".r-nl").textContent = L("다음 장 ", "Next ") + (p + 1) + " / 6"; q(".r-nt").textContent = T[p]; }
      var gap = (p - 1) / 6 - (s.t || 0) / GOAL;
      q(".r-pace").textContent = (gap > 0.1 ? L("진도 빠름", "Ahead") : gap < -0.1 ? L("진도 늦음", "Behind") : L("진도 알맞음", "On pace"));
      q(".r-cs").textContent = s.ph === "end" ? L("종료", "Ended") : L("연결됨", "Connected");
      if (s.t !== undefined && s.count !== false) count(s.t);
      // 앞으로 갈 때만 누르는 엄지와 신호선을 보여 준다(뒤로 갈 땐 상태만 되돌림)
      root.dataset.press = fwd ? s.press || "" : "";
      root.dataset.sig = fwd ? s.sig || "" : "";
      if (fwd) restart(root, "act");
    }
    return { show: show, setT: setT };
  }

  // Each section owns a short stretch of ordinary document scroll. Moving the
  // playhead for a click also updates the native scroll position so the next
  // wheel or keyboard event continues from the visible slide.
  const wide = matchMedia("(min-width: 901px) and (min-height: 740px) and (prefers-reduced-motion: no-preference)");
  function timeline(section, count, render) {
    const scene = document.createElement("div");
    scene.className = "cinema-scene";
    scene.append(...section.childNodes);
    section.append(scene);
    section.style.setProperty("--steps", count - 1);
    let frame = 0;
    let previous = 0;
    const clamp = x => Math.max(0, Math.min(1, x));
    function measure() {
      const rect = section.getBoundingClientRect();
      const top = parseFloat(getComputedStyle(scene).top);
      return { offset: top - rect.top, span: rect.height - scene.offsetHeight };
    }
    function update() {
      frame = 0;
      if (!section.classList.contains("cinema")) return;
      const { offset, span } = measure();
      if (span <= 0) return;
      const progress = clamp(offset / span);
      if (previous === progress) return;
      previous = progress;
      const position = progress * (count - 1);
      const index = Math.round(position);
      scene.style.setProperty("--played", progress.toFixed(4));
      render(index);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    function adapt() {
      section.classList.toggle("cinema", wide.matches);
      previous = null;
      if (wide.matches) schedule();
    }
    wide.addEventListener("change", adapt);
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) {
        window.addEventListener("scroll", schedule, { passive: true });
        schedule();
      } else {
        window.removeEventListener("scroll", schedule);
      }
    });
    observer.observe(section);
    window.addEventListener("resize", schedule);
    adapt();
    return index => {
      if (wide.matches) {
        const { offset, span } = measure();
        window.scrollBy({ top: span * index / (count - 1) - offset, behavior: "instant" });
      }
      render(index);
    };
  }

  var V = view(stage), cur = 0;
  function go(n) {
    if (n === cur) return;
    var prev = cur; cur = n;
    stage.dataset.s = n;
    var cap = beats[n - 1].querySelector(".cap");
    q(".ct").innerHTML = cap.querySelector("h3").innerHTML; // 우리 마크업(형광펜 mark)만 들어 있음
    q(".cp").textContent = cap.querySelector("p").textContent;
    restart(q(".caption"), "swap");
    V.show(S[n], n > prev);
  }

  var controls = document.querySelector(".story-controls");
  var back = controls.querySelector(".back"), forward = controls.querySelector(".forward");
  function step(n) {
    if (n === cur) return;
    go(n);
    back.disabled = n === 1;
    forward.textContent = n === beats.length ? L("처음으로 ↺", "Replay ↺") : L("다음 →", "Next →");
    var status = controls.querySelector("span");
    status.textContent = n + " / " + beats.length;
    var description = document.createElement("span");
    description.className = "sr";
    description.textContent = beats[n - 1].textContent;
    status.append(description);
  }
  const seekStory = timeline(stage.closest(".story"), beats.length, index => step(index + 1));
  back.onclick = () => { if (cur > 1) seekStory(cur - 2); };
  forward.onclick = () => seekStory(cur === beats.length ? 0 : cur);
  controls.addEventListener("keydown", event => {
    if (event.key === "ArrowRight" && cur < beats.length) seekStory(cur);
    else if (event.key === "ArrowLeft" && cur > 1) seekStory(cur - 2);
    else return;
    event.preventDefault();
  });
  controls.hidden = false;
  step(1);

  (function () { // 이야기 무대 코드와 변수 이름(N, go 등)이 섞이지 않게 따로 둔다
  var deck = document.getElementById("deck");
  if (deck) {
    document.documentElement.classList.add("deck-on");
    var sls = deck.querySelectorAll(".sl"), N = sls.length, at = -1;
    var rm = deck.querySelector(".remote"), dq = function (c) { return rm.querySelector(c); };
    var dTitle = function (i) { return sls[i].querySelector("h1,h2").textContent; };
    var dLive = document.getElementById("deck-live"), dT0 = 0, dSeen = false;
    function dShow(i) {
      if (i === at) return;
      var fwd = i > at;
      sls.forEach(function (x, k) { x.classList.toggle("on", k === i); x.classList.toggle("past", k < i); x.classList.toggle("p1", k === i - 1); x.classList.toggle("n1", k === i + 1); x.classList.toggle("n2", k === i + 2); x.inert = k !== i; });
      dq(".rm-n").textContent = i + 1;
      dq(".rm-bar i").style.width = (i + 1) / N * 100 + "%";
      var note = dq(".rm-note"); note.textContent = sls[i].dataset.note; note.classList.remove("in"); void note.offsetWidth; note.classList.add("in");
      var nx = dq(".rm-nx");
      if (i < N - 1) { nx.style.visibility = ""; dq(".rm-th b").textContent = dq(".rm-nl b").textContent = dTitle(i + 1); dq(".rm-nl small").textContent = L("다음 장 ", "Next ") + (i + 2) + " / " + N; }
      else nx.style.visibility = "hidden";
      dq(".rm-prev").disabled = i === 0;
      dq(".rm-next").textContent = i === N - 1 ? L("다시 보기", "Replay") : L("다음", "Next");
      // 모바일은 슬라이드 안 본문·버튼을 숨기고 모니터 아래에 같은 내용을 보여 준다
      var cap = deck.querySelector(".deck-cap");
      if (cap) { cap.textContent = ""; sls[i].querySelectorAll(".sl-p,.actions").forEach(function (n) { cap.append(n.cloneNode(true)); }); }
      if (fwd && at >= 0) { var b = dq(".rm-next"); b.classList.add("tap"); setTimeout(function () { b.classList.remove("tap"); }, 160); }
      if (at >= 0) dLive.textContent = L(N + "장 중 " + (i + 1) + "장: ", "Slide " + (i + 1) + " of " + N + ": ") + dTitle(i);
      at = i;
    }
    const seekDeck = timeline(deck, N, dShow);
    function dGo(i) {
      if (i < 0 || i >= N) return false;
      seekDeck(i);
      return true;
    }
    dq(".rm-next").onclick = function () {
      if (at === N - 1) dT0 = Date.now();
      seekDeck((at + 1) % N);
    };
    dq(".rm-prev").onclick = function () { dGo(at - 1); };
    // 방향키는 무대에 포커스가 있을 때만. 첫·마지막 장 밖으로는 평소처럼 스크롤
    deck.addEventListener("keydown", function (e) {
      var d = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[e.key];
      if (!d && e.key === " " && !/^(BUTTON|A)$/.test(e.target.tagName)) d = e.shiftKey ? -1 : 1;
      if (d && dGo(at + d)) e.preventDefault();
    });
    new IntersectionObserver(function (es) { dSeen = es[0].isIntersecting; }).observe(deck);
    setInterval(function () {
      if (!dSeen || document.hidden) return;
      if (!dT0) dT0 = Date.now();
      var s = Math.floor((Date.now() - dT0) / 1000), r = Math.max(0, 300 - s);
      var mm = function (x) { return String(Math.floor(x / 60)).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0"); };
      dq(".rm-el").textContent = mm(s); dq(".rm-rem").textContent = L("남은 ", "") + mm(r).replace(/^0/, "") + L("", " left");
    }, 1000);
    dShow(0);
  }
  })();

  // 직접 눌러 보기: 이야기 무대의 기기를 복제해 진짜 버튼을 단다
  var tryBox = document.getElementById("try-stage");
  if (tryBox) {
    var dev = stage.querySelector(".devices").cloneNode(true);
    dev.querySelectorAll("img").forEach(function (im) { im.alt = ""; });
    var btn = function (sel, label) {
      var o = dev.querySelector(sel), n = document.createElement("button");
      n.type = "button"; n.className = o.className; n.textContent = o.textContent; n.setAttribute("aria-label", label);
      o.replaceWith(n); return n;
    };
    var bn = btn(".r-next", L("다음 장", "Next slide")), bp = btn(".r-prev", L("이전 장", "Previous slide")), bb = btn(".r-bk", L("화면 가리기", "Black out"));
    dev.querySelector(".pc").setAttribute("aria-hidden", "true");
    dev.querySelector(".ann-l").textContent = L("눌러 보세요", "Tap here");
    tryBox.append(dev);
    var TV = view(tryBox), st = { pc: "slide", ph: "rm", p: 1, t: 0, count: false }, t0 = 0, live = document.getElementById("try-live");
    var say = function () { live.textContent = st.p + " / 6 " + T[st.p - 1] + (st.black ? L(", 화면 가림", ", blacked out") : ""); };
    var move = function (d, how) {
      var np = Math.min(6, Math.max(1, st.p + d));
      if (np === st.p) return;
      if (!t0) t0 = Date.now();
      tryBox.classList.add("used");
      st.p = np; st.black = 0; st.press = how === "key" ? "" : d > 0 ? "next" : "prev"; st.sig = how === "key" ? "to-ph" : "to-pc"; st.key = how === "key" ? 1 : 0;
      TV.show(st, true); say();
    };
    bn.onclick = function () { move(1); };
    bp.onclick = function () { move(-1); };
    bb.onclick = function () { st.black = st.black ? 0 : 1; st.press = "bk"; st.sig = "to-pc"; st.key = 0; TV.show(st, true); say(); };
    // 발표 PC처럼 방향키·스페이스·B도 된다(이 영역에 포커스가 있을 때만)
    tryBox.parentNode.addEventListener("keydown", function (e) {
      if (e.target.tagName === "BUTTON" && (e.key === " " || e.key === "Enter")) return;
      if (["ArrowRight", "PageDown", " "].indexOf(e.key) > -1) { e.preventDefault(); move(1, "key"); }
      else if (["ArrowLeft", "PageUp"].indexOf(e.key) > -1) { e.preventDefault(); move(-1, "key"); }
      else if (e.key.toLowerCase() === "b") bb.onclick();
    });
    TV.show(st, false);
    new IntersectionObserver(function (es, o) { if (es[0].isIntersecting) { tryBox.classList.add("seen"); o.disconnect(); } }, { rootMargin: "0px 0px -30% 0px" }).observe(tryBox);
    setInterval(function () { if (t0) TV.setT(Math.floor((Date.now() - t0) / 1000)); }, 1000);
  }

  // 숫자: 화면에 들어오면 data-from에서 최종값(원래 글자)까지 센다
  if (!reduce.matches) {
    var co = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return; co.unobserve(e.target);
        var el = e.target, to = +el.textContent, from = +el.dataset.from, t0 = performance.now();
        (function f(now) { var k = Math.min(1, (now - t0) / 1200); el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); })(t0);
      });
    }, { rootMargin: "0px 0px -20% 0px" });
    document.querySelectorAll(".count").forEach(function (el) { co.observe(el); });
  }

  // 코드 복사 버튼(웹 슬라이드 연결 스크립트)
  document.querySelectorAll("button.copy").forEach(function (b) {
    var label = b.textContent;
    b.addEventListener("click", function () {
      var done = function (ok) { b.textContent = ok ? b.dataset.ok || "OK" : b.dataset.fail || "!"; setTimeout(function () { b.textContent = label; }, 2000); };
      navigator.clipboard.writeText(document.getElementById(b.dataset.copy).textContent).then(function () { done(true); }, function () { done(false); });
    });
  });

  // 지원하지 않는 브라우저(Safari·Firefox 일부)는 CSS 스크롤 타임라인 대신 여기서 처리
  if (window.CSS && CSS.supports("animation-timeline: view()")) return;
  if (!reduce.matches) {
    document.documentElement.classList.add("rv-js");
    var ro = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); ro.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -15% 0px" });
    document.querySelectorAll(".rv").forEach(function (el) { ro.observe(el); });
    var ho = new IntersectionObserver(function (es) { // 형광펜은 글이 화면 가운데쯤 오면 긋는다
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); ho.unobserve(e.target); } });
    }, { rootMargin: "-35% 0px -35% 0px" });
    document.querySelectorAll(".hl.sv").forEach(function (el) { ho.observe(el); });
  }
  var bar = document.querySelector(".readbar i"), tick = false;
  addEventListener("scroll", function () {
    if (tick) return; tick = true;
    requestAnimationFrame(function () {
      var h = document.documentElement.scrollHeight - innerHeight;
      bar.style.transform = "scaleX(" + (h > 0 ? scrollY / h : 0) + ")"; tick = false;
    });
  }, { passive: true });
})();

// 검색 결과는 화면에 있는 제목과 본문에서 만든다. 링크와 FAQ를 추가해도 별도 색인이 필요 없다.
(function () {
  const dialog = document.getElementById("guide-index");
  if (!dialog?.showModal) return;
  const trigger = document.querySelector(".find-guide");
  const input = dialog.querySelector("input");
  const results = dialog.querySelector("nav");
  const status = dialog.querySelector("[role=status]");
  const en = document.documentElement.lang === "en";
  const normalize = text => text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
  const items = [];
  function register(element, title) {
    const link = document.createElement("a");
    link.href = "#" + element.id;
    link.textContent = title.trim();
    link.addEventListener("click", () => {
      dialog.close();
      if (element.tagName === "DETAILS") element.open = true;
      element.tabIndex = -1;
      element.focus({ preventScroll: true });
    });
    items.push({ link, title: normalize(title), body: normalize(element.textContent) });
  }
  for (const section of document.querySelectorAll("main section[id]")) {
    const heading = section.querySelector("h2");
    if (!heading) continue;
    const title = heading.cloneNode(true);
    title.querySelector("small")?.remove();
    register(section, title.textContent);
  }
  document.querySelectorAll("#faq details").forEach((item, i) => {
    item.id ||= "question-" + (i + 1);
    register(item, item.querySelector("summary").textContent);
  });
  function revealQuestion() {
    const item = document.getElementById(location.hash.slice(1));
    if (item?.matches("#faq details")) item.open = true;
  }
  revealQuestion();
  window.addEventListener("hashchange", revealQuestion);
  function filter() {
    const words = normalize(input.value).split(" ");
    const matches = items.filter(item => words.every(word => item.body.includes(word)));
    const score = item => words.filter(word => item.title.includes(word)).length;
    matches.sort((a, b) => score(b) - score(a));
    results.replaceChildren(...matches.map(item => item.link));
    results.scrollTop = 0;
    status.textContent = matches.length
      ? (en ? matches.length + " topics" : "주제 " + matches.length + "개")
      : (en ? "No matches. Try a shorter keyword." : "결과가 없어요. 짧은 단어로 검색해 보세요.");
  }
  input.oninput = filter;
  input.onkeydown = event => {
    if (event.isComposing || !results.firstChild) return;
    if (event.key === "Enter") results.firstChild.click();
    if (event.key === "ArrowDown") results.firstChild.focus();
  };
  trigger.hidden = false;
  trigger.onclick = () => {
    input.value = "";
    filter();
    dialog.showModal();
    input.focus();
  };
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  };
})();

// Keep both screens on the same slide, including after a tab switch.
(() => {
  const product = document.querySelector(".product");
  if (!product || !window.IntersectionObserver) return;
  const button = product.querySelector(".sample-toggle");
  if (!button) return;
  const pages = product.querySelectorAll(".sample-page");
  const notes = product.querySelectorAll(".sample-note");
  const phone = product.querySelector(".phone-frame");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const en = document.documentElement.lang === "en";
  let paused = reduced.matches, visible = false, timer;
  const canvas = document.querySelector(".signal");
  const ctx = canvas?.getContext("2d");
  const controls = phone.querySelectorAll("button");
  let frame, last = 0, phase = 0, pulse = Infinity;
  // Draw behind the hardware. No layout reads on animation frames.
  function draw() {
    if (!ctx) return;
    const w = canvas.width, h = canvas.height;
    const compact = w < h;
    const t = phase / 1800;
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = "lighter";
    const wave = Math.sin(t) * .045;
    const ink = ctx.createLinearGradient(0, 0, w, 0);
    ink.addColorStop(0, "#246ae5");
    ink.addColorStop(.32, "#073baf");
    ink.addColorStop(.65, "#247cff");
    ink.addColorStop(1, "#589eff");
    ctx.strokeStyle = ink;
    for (let j = 0; j < 56; j++) {
      const f = j / 55;
      const y = compact ? .81 : .89;
      ctx.beginPath();
      ctx.moveTo(-.1*w, (y + .16*f + wave)*h);
      ctx.bezierCurveTo(.19*w, (y - .28*f + wave)*h, .41*w, (1.12 - .29*f)*h, .67*w, (.67 + .15*f - wave)*h);
      ctx.bezierCurveTo(.89*w, (.50 + .25*f - wave)*h, .86*w, (.04 + .6*f + wave)*h, 1.1*w, (.12 + .27*f)*h);
      ctx.globalAlpha = j === 0 ? .65 : .11 + .32 * (1-f)**4;
      ctx.lineWidth = (j === 0 ? 1.8 : 1.1) * Math.max(1, w / 1300);
      ctx.stroke();
    }
    const u = pulse / 850;
    if (u < 1) {
      const x = w * ((compact ? .84 : .91) - u * (compact ? .6 : .36));
      const y = h * ((compact ? .87 : .69) - .14 * Math.sin(Math.PI*u));
      const radius = Math.min(w,h) * .48;
      const glow = ctx.createRadialGradient(x,y,0,x,y,radius);
      glow.addColorStop(0, "#408bff");
      glow.addColorStop(1, "transparent");
      ctx.globalAlpha = .78 * Math.sin(Math.PI*u);
      ctx.fillStyle = glow;
      ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
    }
    ctx.globalAlpha = 1;
  }
  if (ctx) new ResizeObserver(([entry]) => {
    const {width,height} = entry.contentRect;
    const ratio = Math.min(devicePixelRatio, 1800 / width, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    draw();
  }).observe(canvas);
  function animate(now) {
    if (now - last >= 32) {
      const delta = Math.min(now - last, 60);
      phase += delta;
      pulse += delta;
      last = now;
      draw();
    }
    if ((visible && !paused || pulse < 850) && !document.hidden && !reduced.matches) frame = requestAnimationFrame(animate);
  }
  function show(index, direction = 1) {
    product.dataset.slide = index;
    pages.forEach((page, i) => { page.hidden = notes[i].hidden = i !== index; });
    phone.querySelector("b").textContent = index + 1;
    phone.style.setProperty("--part", (index + 1) / pages.length * 100 + "%");
    if (reduced.matches) return;
    pulse = 0;
    controls[direction > 0 ? 1 : 0]?.animate(
      [{ transform: "scale(1)" }, { transform: "scale(.92)" }, { transform: "scale(1)" }], 300);
    product.querySelector(".display-frame").animate([
      { boxShadow: "0 0 0 1px #767679, 0 2cqw 6cqw #0007" },
      { boxShadow: "0 0 0 1px #99d5ff, 0 0 5cqw #207cffaa", offset: .42 },
      { boxShadow: "0 0 0 1px #767679, 0 2cqw 6cqw #0007" }
    ], 850);
  }
  let index = 0, seconds = 0;
  function advance(direction) {
    index = (index + direction + pages.length) % pages.length;
    show(index, direction);
  }
  controls.forEach((control, i) => control.onclick = () => {
    paused = true;
    advance(i ? 1 : -1);
    sync();
  });
  function tick() {
    seconds = (seconds + 1) % 3600;
    phone.querySelector("time").textContent = [Math.floor(seconds / 60), seconds % 60]
      .map(n => String(n).padStart(2, "0")).join(":");
    if (seconds % 4 === 0) advance(1);
  }
  function sync() {
    clearInterval(timer);
    cancelAnimationFrame(frame);
    if (reduced.matches || !visible || document.hidden) { pulse = Infinity; draw(); }
    else if (ctx && (!paused || pulse < 850)) frame = requestAnimationFrame(animate);
    if (visible && !paused && !document.hidden) timer = setInterval(tick, 1000);
    button.toggleAttribute("data-paused", paused);
    button.textContent = paused ? (en ? "Play" : "재생") : (en ? "Pause" : "일시정지");
  }
  button.hidden = false;
  button.onclick = () => { paused = !paused; sync(); };
  reduced.addEventListener("change", () => { paused = reduced.matches; sync(); });
  document.addEventListener("visibilitychange", sync);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(product);
  sync();
})();

// Decorative echoes, and a hands-off preview until the reader takes control.
(() => {
  const root = document.documentElement;
  const setup = document.querySelector(".setup");
  if (!setup || !window.IntersectionObserver) return;
  const figure = setup.querySelector("figure");
  const echo = document.createElement("div");
  echo.className = "echo";
  echo.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 22; i++) {
    const ring = document.createElement("i");
    ring.style.animationDelay = -i * 6 / 22 + "s";
    ring.style.transform = "scale(" + (.16 + .84 * i / 22) + ")";
    echo.append(ring);
  }
  document.querySelector(".cta")?.append(echo);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const en = root.lang === "en";
  const play = document.createElement("a");
  play.className = "echo-play";
  play.href = "https://cue.cue-present.workers.dev/?demo=1&lang=" + (en ? "en" : "ko");
  play.title = en ? "Open sample presentation" : "샘플로 발표해 보기";
  play.setAttribute("aria-label", play.title);
  echo.parentElement?.append(play);
  const caption = document.createElement("figcaption");
  caption.setAttribute("aria-hidden", "true");
  figure.append(caption);
  const images = [...figure.querySelectorAll("img")];
  function label() {
    caption.textContent = images.find(img => getComputedStyle(img).display !== "none")?.alt || "";
  }
  setup.addEventListener("toggle", label, true);
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "guide-pause";
  document.body.append(toggle);
  let active = false, reading = false, paused = false, timer;
  function cycle() {
    clearTimeout(timer);
    label();
    setup.removeAttribute("data-cycle");
    if (reading || !active || paused || reduced.matches || document.hidden) return;
    // Only rotate the illustration. Leave the text and open choices alone.
    void figure.offsetWidth;
    setup.dataset.cycle = "";
    timer = setTimeout(() => {
      const i = images.findIndex(img => getComputedStyle(img).display !== "none");
      images.forEach((img, j) => { img.style.display = j === (i + 1) % images.length ? "block" : "none"; });
      cycle();
    }, 7000);
  }
  function stopPreview() {
    reading = true;
    figure.querySelectorAll("img").forEach(img => img.style.removeProperty("display"));
    cycle();
  }
  setup.addEventListener("focusin", stopPreview, { once: true });
  setup.addEventListener("pointerdown", stopPreview, { once: true });
  setup.addEventListener("click", stopPreview, { once: true });
  new IntersectionObserver(([entry]) => { active = entry.isIntersecting; cycle(); }, {threshold: .35}).observe(figure);
  let atIntro = true;
  new IntersectionObserver(([entry]) => {
    atIntro = entry.intersectionRatio > .25;
    toggle.hidden = atIntro || reduced.matches;
  }, {threshold:.25}).observe(document.querySelector(".launch"));
  function sync() {
    root.classList.toggle("guide-still", paused || reduced.matches);
    toggle.textContent = paused ? "▶" : "Ⅱ";
    toggle.title = paused ? (en ? "Resume effects" : "배경 효과 재생") : (en ? "Pause effects" : "배경 효과 정지");
    toggle.setAttribute("aria-label", toggle.title);
    toggle.hidden = atIntro || reduced.matches;
    cycle();
  }
  toggle.onclick = () => { paused = !paused; sync(); };
  reduced.addEventListener("change", sync);
  document.addEventListener("visibilitychange", cycle);
  sync();
})();
