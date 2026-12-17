// AI 발표 대본: OpenAI 호환 /chat/completions(학과 서버 Gemma 4)를 부른다. 입력·응답은 저장하거나 로그로 남기지 않는다
// Worker 의존이 없어 node 테스트(test/script.test.mjs)에서 가짜 fetch로 바로 검사한다

export const MAX_SLIDES = 60, MAX_CHARS = 2000, MAX_TOTAL = 30000, MAX_IMG = 60000;
// 본문 상한(바이트): 글자 한도(한글 UTF-8 3바이트) + 장마다 그림 1장(#74). JSON 여유 포함
export const MAX_BODY = MAX_TOTAL * 4 + MAX_SLIDES * (MAX_IMG + 200) + 10000;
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

const SYS = {
  ko: "너는 발표 대본 작가다. 슬라이드마다 발표자가 그대로 읽을 수 있는 한국어 대본을 30~60초 분량(약 150~300자)으로 쓴다. 슬라이드 글자와 기존 노트, 함께 온 슬라이드 그림의 내용만 쓰고 사실을 지어내지 않는다. 글자가 없는 장은 그림을 읽고 쓴다. 장 사이가 자연스럽게 이어지게 한다. 다른 말 없이 JSON 배열만 답한다: [{\"n\": 장 번호, \"script\": \"대본\"}]",
  en: "You write presentation scripts. For each slide, write a script the presenter can read aloud, 30 to 60 seconds long (about 75 to 150 words), in English. Use only the slide text, existing notes and any attached slide images; do not invent facts. For slides without text, read the image. Make the slides flow into each other. Reply with only a JSON array and nothing else: [{\"n\": slide number, \"script\": \"script\"}]",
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

/** @param {any} env @param {string} l @param {Slide[]} slides @param {typeof fetch} f @param {boolean} [img] 그림을 넣을지 */
async function writeChunk(env, l, slides, f, img = true) {
  const pics = img && slides.some((s) => s.img);
  // 글자만으로 보낼 땐 글자·노트가 모두 빈 장은 뺌: 내용 없이 보내면 모델이 인사말 같은 일반 대본을 지어냄(#74)
  if (!pics) { slides = slides.filter((s) => s.text.trim() || s.note.trim()); if (!slides.length) throw new Error("no text"); }
  const txt = (/** @type {Slide} */ s) => `[${s.n}]\n${l === "en" ? "Slide text" : "슬라이드 글자"}: ${s.text || "-"}\n${l === "en" ? "Notes" : "노트"}: ${s.note || "-"}`;
  // 그림이 있으면 OpenAI 호환 멀티파트: 장 글자 다음에 그 장 그림, 끝에 형식 지시를 한 번 더(그림이 끼면 형식을 잊고 말로 답함)
  const user = pics ? [...slides.flatMap((s) => [{ type: "text", text: txt(s) }, ...(s.img ? [{ type: "image_url", image_url: { url: s.img } }] : [])]),
    { type: "text", text: l === "en" ? "Read each slide image above and reply with only the JSON array." : "위 슬라이드 그림을 읽고 JSON 배열만 답한다." }] : slides.map(txt).join("\n\n");
  /** @type {Record<string, string>} */ const h = { "Content-Type": "application/json" };
  if (env.AI_KEY) h.Authorization = `Bearer ${env.AI_KEY}`;
  const r = await f(apiBase(env.AI_BASE_URL) + "/chat/completions", {
    method: "POST", headers: h, signal: AbortSignal.timeout(90000),
    body: JSON.stringify({ model: env.AI_MODEL || "yc-gemma-4-26b-a4b", temperature: 0.6, max_tokens: 4096, messages: [{ role: "system", content: SYS[l] }, { role: "user", content: user }] }),
  });
  if (!r.ok) {
    // 학과 서버 모델이 그림 입력을 받지 않으면 400: 글자만으로 다시(서버에서 그림 입력을 켜면 그대로 동작)
    if (pics && r.status >= 400 && r.status < 500 && r.status !== 401 && r.status !== 429) { console.warn("ai img rejected", r.status); return writeChunk(env, l, slides, f, false); }
    throw new Error("upstream " + r.status);
  }
  const t = await r.text();
  if (t.length > MAX_RESP) throw new Error("too large"); // shortcut: 다 읽은 뒤 길이 검사. 업스트림이 학과 서버라 스트림으로 끊을 필요까진 없음
  const c = /** @type {any} */ (JSON.parse(t))?.choices?.[0]?.message?.content;
  if (typeof c !== "string") throw new Error("no content");
  try { return parseScripts(c, new Set(slides.map((s) => s.n))); } catch (e) {
    if (pics) return writeChunk(env, l, slides, f, false); // 그림을 넣어 형식이 깨지면 글자만으로 한 번 더
    throw e;
  }
}

/** 장을 10장씩 나눠 동시에 요청하고 성공한 묶음만 합친다. 모두 실패하면 throw
 * @param {any} env @param {string} lang @param {Slide[]} slides
 * @param {typeof fetch} f */
export async function writeScripts(env, lang, slides, f = fetch) {
  const l = lang === "en" ? "en" : "ko", parts = [];
  for (let i = 0; i < slides.length; i += CHUNK) parts.push(slides.slice(i, i + CHUNK));
  const rs = await Promise.allSettled(parts.map((p) => writeChunk(env, l, p, f)));
  const out = rs.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  if (!out.length) throw /** @type {PromiseRejectedResult} */ (rs[0]).reason;
  return out;
}
