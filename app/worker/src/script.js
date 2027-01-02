// AI 발표 대본: OpenAI 호환 /chat/completions(학과 서버 Gemma 4)를 부른다. 입력·응답은 저장하거나 로그로 남기지 않는다
// Worker 의존이 없어 node 테스트(test/script.test.mjs)에서 가짜 fetch로 바로 검사한다

export const MAX_SLIDES = 60, MAX_CHARS = 2000, MAX_TOTAL = 30000, MAX_CTX = 4, CTX_CHARS = 300, MAX_DECK = 1000;
// 본문 상한(바이트): 글자 한도(한글 UTF-8 3바이트) + 장마다 번호 등 JSON 여유 + 참고 장(ctx, #82). 그림은 받지 않음(#95)
export const MAX_BODY = MAX_TOTAL * 4 + MAX_SLIDES * 200 + MAX_CTX * (CTX_CHARS * 4 + 100) + 10000;

/** @param {any} env */
export const aiOn = (env) => typeof env.AI_BASE_URL === "string" && /^https?:\/\//.test(env.AI_BASE_URL) && !!env.AI_LIMIT; // 속도 제한 바인딩이 빠지면 끈다(fail-closed)

/** 요청 본문의 slides 검사. 맞으면 정리된 배열, 틀리면 null
 * @param {any} s @returns {Slide[] | null} */
/** @typedef {{ n: number, text: string, note: string }} Slide */
export function checkSlides(s) {
  if (!Array.isArray(s) || !s.length || s.length > MAX_SLIDES) return null;
  let total = 0;
  const out = [], ns = new Set();
  for (const x of s) {
    if (!x || !Number.isInteger(x.n) || x.n < 1 || x.n > 10000 || ns.has(x.n)) return null;
    ns.add(x.n);
    const text = x.text ?? "", note = x.note ?? "";
    if (typeof text !== "string" || typeof note !== "string" || text.length > MAX_CHARS || note.length > MAX_CHARS) return null;
    total += text.length + note.length;
    out.push({ n: x.n, text, note }); // 예전 화면이 보내던 img 같은 다른 필드는 버림(#95)
  }
  return total > MAX_TOTAL ? null : out;
}

/** 요청의 total(발표 전체 장 수)·ctx(앞뒤 참고 장, 대본은 안 씀) 검사. 맞으면 정리된 값, 틀리면 null(#82)
 * @param {any} total @param {any} ctx @param {Slide[]} slides @returns {{ total: number, ctx: Ctx[] } | null} */
/** @typedef {{ n: number, text: string }} Ctx */
export function checkOpts(total, ctx, slides) {
  if (ctx === undefined) ctx = [];
  if (!Array.isArray(ctx) || ctx.length > MAX_CTX) return null;
  const ns = new Set(slides.map((s) => s.n)), c = [];
  for (const x of ctx) {
    if (!x || !Number.isInteger(x.n) || x.n < 1 || x.n > 10000 || ns.has(x.n) || typeof x.text !== "string" || x.text.length > CTX_CHARS) return null;
    ns.add(x.n); c.push({ n: x.n, text: x.text });
  }
  const maxN = Math.max(...ns);
  if (total === undefined) return { total: Math.max(slides.length, maxN), ctx: c };
  if (!Number.isInteger(total) || total < 1 || total > MAX_DECK || total < maxN) return null;
  return { total, ctx: c };
}

const OUTLINE = 3000; // 개요 글자 상한: 장이 많으면 장마다 자르는 길이를 줄여 모든 장 번호가 들어가게
/** 발표 개요(장 번호 + 앞부분)와 이번 묶음의 첫·끝 장 안내. 묶음마다 따로 보내도 흐름이 이어지게(#82)
 * @param {"ko"|"en"} l @param {Slide[]} chunk @param {Ctx[]} all 요청의 모든 장 + 참고 장 @param {number} total */
function header(l, chunk, all, total) {
  const en = l === "en", one = (/** @type {string} */ t) => t.replace(/\s+/g, " ").trim();
  const sorted = [...all].sort((a, b) => a.n - b.n), cut = Math.min(60, Math.floor(OUTLINE / sorted.length) - 8);
  const outline = sorted.map((s) => `${s.n}. ${one(s.text).slice(0, cut) || "-"}`).join("\n");
  const ns = chunk.map((s) => s.n), first = ns.includes(1), last = ns.includes(total);
  const prev = all.find((s) => s.n === ns[0] - 1);
  const lines = en ? [
    `The deck has ${total} slides in total. Write scripts only for slides: ${ns.join(", ")}.`,
    first ? "Slide 1 is the opening slide of the deck: start it with a brief greeting." : "None of these is the first slide: do not greet.",
    last ? `Slide ${total} is the final slide of the deck: end it with a short closing.` : "None of these is the final slide: do not close or thank the audience.",
    "Deck outline (context only):", outline,
    ...(prev ? [`Previous slide ${prev.n} (context only): ${one(prev.text).slice(0, CTX_CHARS) || "-"}`] : []),
  ] : [
    `발표는 모두 ${total}장이다. 대본을 쓸 장: ${ns.join(", ")}.`,
    first ? "1장은 발표의 첫 장이니 짧게 인사하고 시작한다." : "이번 장들엔 첫 장이 없으니 인사하지 않는다.",
    last ? `${total}장은 발표의 마지막 장이니 짧게 마무리한다.` : "이번 장들엔 마지막 장이 없으니 마무리 인사를 하지 않는다.",
    "발표 개요(흐름 참고용):", outline,
    ...(prev ? [`앞 장 ${prev.n}(참고용): ${one(prev.text).slice(0, CTX_CHARS) || "-"}`] : []),
  ];
  return lines.join("\n") + "\n\n---";
}

const SYS = {
  ko: "너는 발표 대본 작가다. 지정한 장마다 발표자가 그대로 읽을 수 있는 한국어 대본을 쓴다. 분량은 장 내용에 맞춘다: 글자가 적은 장은 1~2문장, 내용이 많은 장도 60초(약 300자)를 넘기지 않는다. 슬라이드 글자와 기존 노트의 내용만 쓰고 사실을 지어내지 않는다. 숫자와 단위, 고유명사, 추정과 확정의 구분을 그대로 유지한다. 목록은 자연스러운 구어체로 풀어 쓰고 같은 연결어를 반복하지 않는다. 근거가 부족한 장은 그 장 내용을 지어내지 말고 있는 글자만 짧게 말한다. 인사는 발표의 첫 장에서만, 마무리는 발표의 마지막 장에서만 한다. 장마다 인사하거나 '다음으로 넘어가겠습니다' 같은 상투적인 말로 시작하지 말고, 앞 장 내용에서 자연스럽게 이어지게 한다. 개요·앞 장은 흐름을 잡는 데만 쓰고 그 장의 대본은 쓰지 않는다. 다른 말 없이 JSON 배열만 답한다: [{\"n\": 장 번호, \"script\": \"대본\"}]",
  en: "You write presentation scripts. For each requested slide, write a script in English the presenter can read aloud. Match the length to the slide content: 1 to 2 sentences for light slides, never more than 60 seconds (about 150 words) for dense ones. Use only the slide text and existing notes; do not invent facts. Preserve numbers, units, names and uncertainty. Turn lists into spoken sentences and vary transitions. If a slide gives too little to go on, do not invent its content; briefly mention only the text it has. Greet only on the first slide of the deck and close only on the final slide of the deck. Do not open every slide with a greeting or filler like 'Moving on to the next slide'; flow naturally from the previous slide. Use the outline and previous slide only for flow; do not write scripts for them. Reply with only a JSON array and nothing else: [{\"n\": slide number, \"script\": \"script\"}]",
};

/** 모델 답에서 JSON 배열을 뽑는다(코드펜스·앞뒤 말 허용). 요청한 장 번호만 남긴다
 * @param {string} text @param {Set<number>} want @returns {{ n: number, script: string }[]} */
export function parseScripts(text, want) {
  const a = text.indexOf("[");
  if (a < 0) throw new Error("no json array");
  let arr;
  try { arr = JSON.parse(text.slice(a, text.lastIndexOf("]") + 1)); } catch { // 배열 뒤에 ']'가 든 말이 붙은 경우: 앞에서부터 짝이 맞는 ']'까지
    for (let i = a, d = 0, q = false, esc = false; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') q = false; continue; }
      if (ch === '"') q = true; else if (ch === "[") d++; else if (ch === "]" && --d === 0) { arr = JSON.parse(text.slice(a, i + 1)); break; }
    }
  }
  if (!Array.isArray(arr)) throw new Error("not array");
  const seen = new Set(), out = [];
  for (const x of arr) {
    const n = x?.n;
    if (!Number.isInteger(n) || !want.has(n) || seen.has(n) || typeof x.script !== "string" || !x.script.trim()) continue;
    seen.add(n); out.push({ n, script: x.script.trim().slice(0, 3000) });
  }
  if (!out.length) throw new Error("empty");
  return out;
}

/** 주소 정리: 키·슬라이드가 평문으로 가지 않게 https로, OpenAI 호환 경로(/v1)가 빠졌으면 붙임
 * @param {string} u */
export const apiBase = (u) => { const b = u.trim().replace(/^http:\/\//i, "https://").replace(/\/+$/, ""); return /\/v\d+$/.test(b) ? b : b + "/v1"; };

const CHUNK = 10, MAX_RESP = 200000; // 한 번에 10장씩 나눠 동시에 요청: 60장을 한 번에 보내면 max_tokens에서 JSON이 잘림

/** @param {any} env @param {"ko"|"en"} l @param {Slide[]} slides @param {typeof fetch} f @param {string} head 개요·첫끝 안내 */
async function writeChunk(env, l, slides, f, head) {
  // 글자·노트가 모두 빈 장은 뺌: 내용 없이 보내면 모델이 인사말 같은 일반 대본을 지어냄(#74)
  slides = slides.filter((s) => s.text.trim() || s.note.trim()); if (!slides.length) throw new Error("no text");
  const txt = (/** @type {Slide} */ s) => `[${s.n}]\n${l === "en" ? "Slide text" : "슬라이드 글자"}: ${s.text || "-"}\n${l === "en" ? "Notes" : "노트"}: ${s.note || "-"}`;
  const user = [head, ...slides.map(txt)].join("\n\n");
  /** @type {Record<string, string>} */ const h = { "Content-Type": "application/json" };
  if (env.AI_KEY) h.Authorization = `Bearer ${env.AI_KEY}`;
  const r = await f(apiBase(env.AI_BASE_URL) + "/chat/completions", {
    method: "POST", headers: h, signal: AbortSignal.timeout(90000),
    body: JSON.stringify({ model: env.AI_MODEL || "yc-gemma-4-26b-a4b", temperature: 0.6, max_tokens: 4096, messages: [{ role: "system", content: SYS[l] }, { role: "user", content: user }] }),
  });
  if (!r.ok) throw new Error("upstream " + r.status);
  const t = await r.text();
  if (t.length > MAX_RESP) throw new Error("too large"); // shortcut: 다 읽은 뒤 길이 검사. 업스트림이 학과 서버라 스트림으로 끊을 필요까진 없음
  const c = /** @type {any} */ (JSON.parse(t))?.choices?.[0]?.message?.content;
  if (typeof c !== "string") throw new Error("no content");
  return parseScripts(c, new Set(slides.map((s) => s.n)));
}

/** 장을 10장씩 나눠 동시에 요청하고 성공한 묶음만 합친다. 모두 실패하면 throw
 * @param {any} env @param {string} lang @param {Slide[]} slides
 * @param {typeof fetch} f @param {{ total?: number, ctx?: Ctx[] }} [o] checkOpts 결과(없으면 요청 장만으로)
 * 개요·앞 장은 묶음을 나누기 전 전체 장으로 만들어 묶음마다 넣음: 묶음끼리 흐름이 끊기고 묶음마다 인사하던 문제(#82) */
export async function writeScripts(env, lang, slides, f = fetch, o = {}) {
  const l = lang === "en" ? "en" : "ko", parts = [], all = [...slides, ...(o.ctx || [])];
  const total = o.total || Math.max(slides.length, ...all.map((s) => s.n));
  for (let i = 0; i < slides.length; i += CHUNK) parts.push(slides.slice(i, i + CHUNK));
  const rs = await Promise.allSettled(parts.map((p) => writeChunk(env, l, p, f, header(l, p, all, total))));
  const out = rs.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  if (!out.length) throw /** @type {PromiseRejectedResult} */ (rs[0]).reason;
  return out;
}

// 대본 파일 AI 매칭(#110): 문단 번호 경계만 받는다. 문장은 만들지 않고, 웹이 원문 문단을 그대로 이어 붙임
export const MAX_PARAS = 400, PARA_CHARS = 2000, PARAS_TOTAL = 20000, MATCH_SLIDES = 120, MATCH_SLIDE_CHARS = 200; // 합계는 MAX_TOTAL 안이라 MAX_BODY로 충분

/** 매칭 요청의 paras(대본 문단)·slides(장별 슬라이드 글자) 검사. 맞으면 정리된 값, 틀리면 null
 * @param {any} paras @param {any} slides @returns {{ paras: string[], slides: string[] } | null} */
export function checkMatch(paras, slides) {
  if (!Array.isArray(paras) || !paras.length || paras.length > MAX_PARAS || !Array.isArray(slides) || !slides.length || slides.length > MATCH_SLIDES) return null;
  if (!paras.every((p) => typeof p === "string" && p.length <= PARA_CHARS) || !slides.every((s) => typeof s === "string" && s.length <= MATCH_SLIDE_CHARS)) return null;
  return paras.reduce((a, p) => a + p.length, 0) > PARAS_TOTAL ? null : { paras: [...paras], slides: [...slides] };
}

/** 장마다 시작 문단 번호(1부터): 길이 n, 첫 값 1, 줄지 않음, 1~p 안
 * @param {any} a @param {number} n @param {number} p @returns {a is number[]} */
export const okStarts = (a, n, p) => Array.isArray(a) && a.length === n && a[0] === 1 && a.every((x, i) => Number.isInteger(x) && x <= p && (!i || x >= a[i - 1]));

/** 문단 수 비례 배분(모델 답이 틀릴 때 대체) @param {number} n @param {number} p */
export const evenStarts = (n, p) => Array.from({ length: n }, (_, i) => Math.floor((i * p) / n) + 1);

const MSYS = {
  ko: "너는 발표 대본을 슬라이드에 나누는 도구다. 대본 문단과 장별 슬라이드 글자를 보고, 각 장의 대본이 시작하는 문단 번호를 정한다. 문장을 쓰거나 고치지 않는다. 다른 말 없이 장 수만큼의 정수 JSON 배열만 답한다. 첫 값은 1, 뒤 값은 앞 값보다 작지 않고, 문단 수를 넘지 않는다.",
  en: "You split a talk script across slides. Given numbered script paragraphs and each slide's text, decide the paragraph number where each slide's script starts. Do not write or change any sentences. Reply with only a JSON array of integers, one per slide and nothing else. The first value is 1, each value is not smaller than the previous one, and none exceeds the paragraph count.",
};

/** 모델에 경계를 묻고 검증한다. 업스트림 실패·틀린 답이면 비례 배분으로 대체하고 fallback: true
 * @param {any} env @param {string} lang @param {{ paras: string[], slides: string[] }} m @param {typeof fetch} f
 * @returns {Promise<{ starts: number[], fallback: boolean, why?: string }>} why: 고정 문구만(로그용, 내용 없음) */
export async function matchParas(env, lang, { paras, slides }, f = fetch) {
  const l = lang === "en" ? "en" : "ko", n = slides.length, p = paras.length, en = l === "en";
  const user = [
    en ? `Slides: ${n}. Paragraphs: ${p}. Reply with ${n} integers.` : `장 수: ${n}. 문단 수: ${p}. 정수 ${n}개로 답한다.`,
    en ? "Slide text:" : "슬라이드 글자:", ...slides.map((s, i) => `[${i + 1}] ${s.replace(/\s+/g, " ").trim() || "-"}`),
    en ? "Script paragraphs:" : "대본 문단:", ...paras.map((s, i) => `(${i + 1}) ${s.replace(/\s+/g, " ").trim()}`),
  ].join("\n");
  try {
    /** @type {Record<string, string>} */ const h = { "Content-Type": "application/json" };
    if (env.AI_KEY) h.Authorization = `Bearer ${env.AI_KEY}`;
    const r = await f(apiBase(env.AI_BASE_URL) + "/chat/completions", {
      method: "POST", headers: h, signal: AbortSignal.timeout(90000),
      body: JSON.stringify({ model: env.AI_MODEL || "yc-gemma-4-26b-a4b", temperature: 0, max_tokens: 2048, messages: [{ role: "system", content: MSYS[l] }, { role: "user", content: user }] }),
    });
    if (!r.ok) throw new Error("upstream " + r.status);
    const t = await r.text();
    if (t.length > MAX_RESP) throw new Error("too large");
    const c = /** @type {any} */ (JSON.parse(t))?.choices?.[0]?.message?.content;
    if (typeof c !== "string") throw new Error("no content");
    const m = c.match(/\[[\d\s,]*\]/); // 숫자 배열 하나만
    const a = m && JSON.parse(m[0]);
    if (!okStarts(a, n, p)) throw new Error("bad starts");
    return { starts: a, fallback: false };
  } catch (e) {
    const why = /^(upstream \d+|too large|no content|bad starts)$/.test(/** @type {any} */ (e)?.message) ? /** @type {any} */ (e).message : "other";
    return { starts: evenStarts(n, p), fallback: true, why };
  }
}
