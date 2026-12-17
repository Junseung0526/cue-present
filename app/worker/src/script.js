// AI 발표 대본: OpenAI 호환 /chat/completions(학과 서버 Gemma 4)를 부른다. 입력·응답은 저장하거나 로그로 남기지 않는다
// Worker 의존이 없어 node 테스트(test/script.test.mjs)에서 가짜 fetch로 바로 검사한다

export const MAX_SLIDES = 60, MAX_CHARS = 2000, MAX_TOTAL = 30000, MAX_IMG = 60000, MAX_CTX = 4, CTX_CHARS = 300, MAX_DECK = 1000;
// 본문 상한(바이트): 글자 한도(한글 UTF-8 3바이트) + 장마다 그림 1장(#74) + 참고 장(ctx, #82). JSON 여유 포함
export const MAX_BODY = MAX_TOTAL * 4 + MAX_SLIDES * (MAX_IMG + 200) + MAX_CTX * (CTX_CHARS * 4 + 100) + 10000;
const IMG = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;

/** @param {any} env */
export const aiOn = (env) => typeof env.AI_BASE_URL === "string" && /^https?:\/\//.test(env.AI_BASE_URL) && !!env.AI_LIMIT; // 속도 제한 바인딩이 빠지면 끈다(fail-closed)

/** 요청 본문의 slides 검사. 맞으면 정리된 배열, 틀리면 null
 * @param {any} s @returns {Slide[] | null} */
/** @typedef {{ n: number, text: string, note: string, img?: string }} Slide */
export function checkSlides(s) {
  if (!Array.isArray(s) || !s.length || s.length > MAX_SLIDES) return null;
  let total = 0;
  const out = [], ns = new Set();
  for (const x of s) {
    if (!x || !Number.isInteger(x.n) || x.n < 1 || x.n > 10000 || ns.has(x.n)) return null;
    ns.add(x.n);
    const text = x.text ?? "", note = x.note ?? "";
    if (typeof text !== "string" || typeof note !== "string" || text.length > MAX_CHARS || note.length > MAX_CHARS) return null;
    if (x.img !== undefined && (typeof x.img !== "string" || x.img.length > MAX_IMG || !IMG.test(x.img))) return null; // 글자 없는 장의 그림(#74)
    total += text.length + note.length;
    out.push(x.img ? { n: x.n, text, note, img: x.img } : { n: x.n, text, note });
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
  ko: "너는 발표 대본 작가다. 지정한 장마다 발표자가 그대로 읽을 수 있는 한국어 대본을 쓴다. 분량은 장 내용에 맞춘다: 글자가 적은 장은 1~2문장, 내용이 많은 장도 60초(약 300자)를 넘기지 않는다. 슬라이드 글자와 기존 노트, 함께 온 슬라이드 그림의 내용만 쓰고 사실을 지어내지 않는다. 글자가 없는 장은 그림을 읽고 쓴다. 근거가 부족한 장은 그 장 내용을 지어내지 말고 있는 글자만 짧게 말한다. 인사는 발표의 첫 장에서만, 마무리는 발표의 마지막 장에서만 한다. 장마다 인사하거나 '다음으로 넘어가겠습니다' 같은 상투적인 말로 시작하지 말고, 앞 장 내용에서 자연스럽게 이어지게 한다. 개요·앞 장은 흐름을 잡는 데만 쓰고 그 장의 대본은 쓰지 않는다. 다른 말 없이 JSON 배열만 답한다: [{\"n\": 장 번호, \"script\": \"대본\"}]",
  en: "You write presentation scripts. For each requested slide, write a script in English the presenter can read aloud. Match the length to the slide content: 1 to 2 sentences for light slides, never more than 60 seconds (about 150 words) for dense ones. Use only the slide text, existing notes and any attached slide images; do not invent facts. For slides without text, read the image. If a slide gives too little to go on, do not invent its content; briefly mention only the text it has. Greet only on the first slide of the deck and close only on the final slide of the deck. Do not open every slide with a greeting or filler like 'Moving on to the next slide'; flow naturally from the previous slide. Use the outline and previous slide only for flow; do not write scripts for them. Reply with only a JSON array and nothing else: [{\"n\": slide number, \"script\": \"script\"}]",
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

/** @param {any} env @param {"ko"|"en"} l @param {Slide[]} slides @param {typeof fetch} f @param {string} head 개요·첫끝 안내 @param {boolean} [img] 그림을 넣을지 */
async function writeChunk(env, l, slides, f, head, img = true) {
  const pics = img && slides.some((s) => s.img);
  // 글자만으로 보낼 땐 글자·노트가 모두 빈 장은 뺌: 내용 없이 보내면 모델이 인사말 같은 일반 대본을 지어냄(#74)
  if (!pics) { slides = slides.filter((s) => s.text.trim() || s.note.trim()); if (!slides.length) throw new Error("no text"); }
  const txt = (/** @type {Slide} */ s) => `[${s.n}]\n${l === "en" ? "Slide text" : "슬라이드 글자"}: ${s.text || "-"}\n${l === "en" ? "Notes" : "노트"}: ${s.note || "-"}`;
  // 그림이 있으면 OpenAI 호환 멀티파트: 장 글자 다음에 그 장 그림, 끝에 형식 지시를 한 번 더(그림이 끼면 형식을 잊고 말로 답함)
  const user = pics ? [{ type: "text", text: head }, ...slides.flatMap((s) => [{ type: "text", text: txt(s) }, ...(s.img ? [{ type: "image_url", image_url: { url: s.img } }] : [])]),
    { type: "text", text: l === "en" ? "Read each slide image above and reply with only the JSON array." : "위 슬라이드 그림을 읽고 JSON 배열만 답한다." }] : [head, ...slides.map(txt)].join("\n\n");
  /** @type {Record<string, string>} */ const h = { "Content-Type": "application/json" };
  if (env.AI_KEY) h.Authorization = `Bearer ${env.AI_KEY}`;
  const r = await f(apiBase(env.AI_BASE_URL) + "/chat/completions", {
    method: "POST", headers: h, signal: AbortSignal.timeout(90000),
    body: JSON.stringify({ model: env.AI_MODEL || "yc-gemma-4-26b-a4b", temperature: 0.6, max_tokens: 4096, messages: [{ role: "system", content: SYS[l] }, { role: "user", content: user }] }),
  });
  if (!r.ok) {
    // 학과 서버 모델이 그림 입력을 받지 않으면 400: 글자만으로 다시(서버에서 그림 입력을 켜면 그대로 동작)
    if (pics && r.status >= 400 && r.status < 500 && r.status !== 401 && r.status !== 429) { console.warn("ai img rejected", r.status); return writeChunk(env, l, slides, f, head, false); }
    throw new Error("upstream " + r.status);
  }
  const t = await r.text();
  if (t.length > MAX_RESP) throw new Error("too large"); // shortcut: 다 읽은 뒤 길이 검사. 업스트림이 학과 서버라 스트림으로 끊을 필요까진 없음
  const c = /** @type {any} */ (JSON.parse(t))?.choices?.[0]?.message?.content;
  if (typeof c !== "string") throw new Error("no content");
  try { return parseScripts(c, new Set(slides.map((s) => s.n))); } catch (e) {
    if (pics) return writeChunk(env, l, slides, f, head, false); // 그림을 넣어 형식이 깨지면 글자만으로 한 번 더
    throw e;
  }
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
