// @ts-check
// 웹 슬라이드 주소로 발표(#97). 덱을 iframe에 띄우고 도구에 맞는 방법으로 넘긴다.
// 주소와 페이지는 이 브라우저가 직접 불러오고 Cue 서버는 거치지 않는다.
// - embed.js(연결 스크립트)가 있으면 그쪽이 보내는 장 번호·노트를 그대로 씀(가장 정확)
// - 아니면 덱 HTML을 읽어(CORS를 허용하는 곳만, GitHub Pages 등) reveal.js·Marp·Slidev를 알아보고 Cue가 장 번호를 셈
/** @typedef {{ page: number, total: number, notes?: string }} DeckState */

export const WAIT = 10000; // 이 시간 안에 아무것도 못 알아보면 막힌 사이트로 안내
const MAX = 1000;
const int = (/** @type {any} */ v) => Number.isInteger(v) && v >= 1 && v <= MAX;

/** https 주소만. Cue 자신의 출처는 안 됨(sandbox의 allow-same-origin이 Cue 권한이 돼 버리므로)
 * @param {string} raw @returns {URL | null} */
export function deckUrl(raw) {
  try { const u = new URL(raw.trim()); return u.protocol === "https:" && u.origin !== location.origin ? u : null; } catch { return null; }
}

/** 덱 HTML로 도구를 알아봄. DOMParser 문서는 스크립트를 돌리지 않고 그림도 불러오지 않는다
 * @param {string} html @returns {{ kind: "marp" | "reveal", total: number, notes: string[] } | { kind: "slidev", entry: string | null } | null} */
export function sniff(html) {
  const d = new DOMParser().parseFromString(html, "text/html"), txt = (/** @type {Element | null | undefined} */ e) => e?.textContent?.trim() || "";
  const marp = d.querySelectorAll("svg[data-marpit-svg]").length;
  if (marp) return { kind: "marp", total: marp, notes: Array.from({ length: marp }, (_, i) => [...d.querySelectorAll(`.bespoke-marp-note[data-index="${i}"]`)].map(txt).join("\n")) };
  const rv = [...d.querySelectorAll(".reveal .slides > section")];
  if (rv.length) return { kind: "reveal", total: rv.length, notes: rv.map((s) => s.getAttribute("data-notes") || txt(s.querySelector(":scope > aside.notes, :scope > section > aside.notes"))) };
  if (d.querySelector('meta[property="slidev:version"]')) return { kind: "slidev", entry: d.querySelector("script[type=module][src]")?.getAttribute("src") || null };
  return null;
}

/** Slidev는 장 수를 HTML에 두지 않아 번들 조각에서 센다(장마다 `no:번호`).
 * shortcut: 압축된 번들 모양에 기대므로 Slidev가 모양을 바꾸면 못 셈 → 그땐 연결 스크립트 안내로 넘어감
 * @param {URL} base 덱 주소 @param {string} entry @returns {Promise<number>} */
async function slidevTotal(base, entry) {
  const get = async (/** @type {string} */ p) => { const r = await fetch(new URL(p, base), { credentials: "omit" }); return r.ok ? r.text() : ""; };
  const main = await get(entry), chunk = main.match(/["'`]([^"'`]*slidev-[\w-]+\.js)["'`]/)?.[1];
  const src = chunk ? await get(new URL(chunk, new URL(entry, base)).href) : main;
  return Math.max(0, ...[...src.matchAll(/[,{]no:(\d+)\}/g)].map((m) => +m[1]));
}

/** @param {URL} u @param {HTMLIFrameElement} frame
 * @param {(s: DeckState) => void} onState 장이 바뀔 때마다 @param {(key: string) => void} onFail 못 띄울 때 안내 글자 키 */
export function webDeck(u, frame, onState, onFail) {
  /** @type {"embed" | "marp" | "reveal" | "slidev" | null} */ let mode = null;
  /** @type {DeckState} */ let st = { page: 1, total: 1 };
  /** @type {string[]} */ let notes = [];
  const set = (/** @type {DeckState} */ s) => { st = s; onState(s); };
  const at = (/** @type {number} */ n) => set({ page: n, total: st.total, notes: notes[n - 1] || undefined });
  // Slidev: /번호 경로(라우터가 hash 모드면 #/번호). Marp: #번호
  const sv = u.hash.startsWith("#/"), base = new URL(u.href), svb = new URL(u.href); base.hash = svb.hash = "";
  if (!sv) svb.pathname = svb.pathname.replace(/\/\d+$/, "/").replace(/([^/])$/, "$1/");
  const svUrl = (/** @type {number} */ n) => svb.href + (sv ? "#/" : "") + n;
  const start = (/** @type {number} */ total) => Math.min(total, +((mode === "slidev" ? (sv ? u.hash : u.pathname).match(/\/(\d+)$/) : u.hash.match(/^#(\d+)$/))?.[1] || 1) || 1);

  const onMsg = (/** @type {MessageEvent} */ e) => {
    if (e.source !== frame.contentWindow || e.origin !== u.origin) return; // 이 덱이 보낸 것만
    let m = e.data;
    if (typeof m === "string" && !mode) { // reveal.js postMessage 콜백: {namespace:"reveal",eventName:"callback",method,result}. HTML을 못 읽어도 알아볼 수 있음
      try { m = JSON.parse(m); } catch { return; }
      const r = m?.namespace === "reveal" && m.eventName === "callback" && (m.method === "getHorizontalSlides" ? m.result?.length : 0);
      if (!int(r)) return; // 요소 배열은 JSON에서 {}로 오지만 길이는 남음(세로 묶음은 한 장). 모양이 다르면 무시
      mode = "reveal"; clearTimeout(timer); clearInterval(poll); st.total = r; at(start(r)); return;
    }
    if (m?.cue !== 1 || m.t !== "state" || !int(m.page) || !int(m.total) || m.page > m.total) return;
    mode = "embed"; clearTimeout(timer);
    set({ page: m.page, total: m.total, notes: typeof m.notes === "string" && m.notes ? m.notes.slice(0, 8000) : undefined });
  };
  addEventListener("message", onMsg);
  // 덱 안을 눌러도 키보드·클리커 입력은 Cue가 받게: iframe은 pointer-events:none·tabindex=-1, 덱이 스스로 포커스를 가져가면 되돌림
  const onBlur = () => setTimeout(() => { if (document.activeElement === frame) { frame.blur(); focus(); } });
  addEventListener("blur", onBlur);
  const timer = setTimeout(() => mode || onFail("webFail"), WAIT);
  // postMessage를 켠 reveal.js 덱이면 답이 옴. 덱이 준비될 때까지 1초마다 물어봄(답이 없으면 그대로 두고 WAIT 뒤 안내)
  const poll = setInterval(() => mode ? clearInterval(poll) : frame.contentWindow?.postMessage(JSON.stringify({ method: "getHorizontalSlides" }), u.origin), 1000);
  frame.src = u.href;

  fetch(u.href, { credentials: "omit" }).then((r) => (r.ok ? r.text() : "")).then(async (h) => {
    const k = h && sniff(h);
    if (!k || mode) return;
    if (k.kind === "slidev") {
      const total = k.entry ? await slidevTotal(svb, k.entry).catch(() => 0) : 0;
      if (!int(total) || mode) return;
      mode = "slidev"; st.total = total;
    } else { mode = k.kind; notes = k.notes; st.total = Math.min(k.total, MAX); }
    clearTimeout(timer); at(start(st.total));
  }).catch(() => {}); // CORS를 막은 곳: 연결 스크립트만 기다림

  return {
    /** @param {number} n @param {"next" | "prev"} [move] 한 단계 이동과 장 번호 선택을 구분한다. */
    go(n, move) {
      n = Math.min(Math.max(1, n), st.total);
      if (!mode || n === st.page) return;
      if (mode === "embed") return frame.contentWindow?.postMessage({ cue: 1, t: move || "go", page: n }, u.origin);
      // reveal.js postMessage API(기본 켜짐). 세로 묶음은 한 장으로 셈
      if (mode === "reveal") frame.contentWindow?.postMessage(JSON.stringify({ method: "slide", args: [n - 1] }), u.origin);
      else frame.src = mode === "marp" ? base.href + "#" + n : svUrl(n); // Marp는 hash만 바뀌어 다시 불러오지 않음. Slidev 경로 모드는 장마다 다시 불러옴
      at(n);
    },
    stop() { clearTimeout(timer); clearInterval(poll); removeEventListener("message", onMsg); removeEventListener("blur", onBlur); frame.src = "about:blank"; },
  };
}
