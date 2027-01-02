// 노트 추출·썸네일 (브라우저 ES 모듈). JSZip은 전역 또는 인자로 받는다.

// 첫 페이지가 세로면 노트 페이지 PDF로 간주
export async function isNotePdf(pdf) {
  const v = (await pdf.getPage(1)).getViewport({ scale: 1 });
  return v.height > v.width;
}

// 아래 절반의 텍스트를 줄(y 같은 값) 단위로 이어붙임
export async function pdfNotes(page) {
  const [, y0, , y1] = page.view, mid = (y0 + y1) / 2;
  const rows = new Map();
  for (const it of (await page.getTextContent()).items) {
    it.str = it.str.replace(/\u0001/g, " "); // 크롬 PDF의 공백 글리프
    if (!it.str.trim() || it.transform[5] >= mid) continue;
    const y = Math.round(it.transform[5]);
    (rows.get(y) || rows.set(y, []).get(y)).push(it);
  }
  return [...rows].sort((a, b) => b[0] - a[0])
    .map(([, r]) => r.sort((a, b) => a.transform[4] - b.transform[4]).reduce((s, i, k) => {
      const p = r[k - 1], gap = p ? i.transform[4] - (p.transform[4] + p.width) : 0;
      return s + (k && gap > 0.15 * Math.abs(i.transform[3]) ? " " : "") + i.str; // 글자 간격이 좁으면 붙임(한글은 글자마다 따로 나옴)
    }, "")).join("\n");
}

const xml = (s) => new DOMParser().parseFromString(s, "application/xml");
const tag = (n, name) => [...n.getElementsByTagNameNS("*", name)];
const resolve = (target, dir) => new URL(target, "http://x/" + dir).pathname.slice(1);

// 슬라이드 XML의 글자(글상자·도형·표의 a:t). 문단마다 줄바꿈, 쪽 번호·날짜·바닥글 자리는 뺌(#95)
// DOMParser 없이 문자열로 처리해 node 단위 테스트(test/notes.test.mjs)에서 바로 검사
const ENT = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const unent = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ENT[n] ?? m);
export const slideText = (s) => s.replace(/<p:sp\b[^>]*>(?:(?!<\/p:sp>)[\s\S])*?<p:ph [^>]*type="(?:sldNum|dt|ftr)"[\s\S]*?<\/p:sp>/g, "")
  .split(/<\/a:p>/).map((p) => [...p.matchAll(/<a:t(?: [^>]*)?>([^<]*)<\/a:t>/g)].map((m) => m[1]).join(""))
  .filter((t) => t.trim()).map(unent).join("\n");

// 대본 파일(#96): DOCX 본문 문단 글자(빈 문단은 빈 줄로 남김). 장 나누기는 scriptNotes가 함
export async function docxText(buf, JSZip = globalThis.JSZip) {
  const f = (await JSZip.loadAsync(buf)).file("word/document.xml");
  if (!f) throw new Error("not docx");
  return (await f.async("string")).split(/<\/w:p>|<w:p\/>/).map((p) => unent([...p.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join(""))).join("\n");
}

// 대본 글을 장별 노트 배열로(#96). 장 경계: 빈 줄 둘 이상, '---' 줄, 번호만 있는 줄("# 1", "1.", "슬라이드 1"). 번호 줄은 노트에서 뺌
export function scriptNotes(text) {
  const out = [[]]; let blanks = 0;
  const cut = (force) => { if (force ? out.length > 1 || out[0].length : out.at(-1).length) out.push([]); blanks = 0; };
  for (const l of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (/^\s*-{3,}\s*$/.test(l) || /^\s*(?:#{1,6}\s*)?(?:slide|page|슬라이드|장)?\s*\d{1,4}\s*(?:[.):]|장|페이지)?\s*$/i.test(l)) cut(true);
    else if (!l.trim()) blanks++;
    else { if (blanks >= 2) cut(false); else if (blanks && out.at(-1).length) out.at(-1).push(""); blanks = 0; out.at(-1).push(l.trim()); }
  }
  const r = out.map((c) => c.join("\n"));
  while (r.length > 1 && !r.at(-1)) r.pop();
  return r;
}

// 대본 장 매칭(#110): 장별 노트를 문단(빈 줄로 나뉜 덩어리)으로 펴고, 장마다 시작 문단 번호(1부터)를 셈
// shortcut: 문단이 장 수보다 적으면 줄 단위로 펴서 이어 붙일 때 줄바꿈이 빈 줄이 됨, 신고가 오면 구분자를 문단마다 기억
export function scriptParas(notes, n) {
  const go = (re) => { const paras = [], starts = []; for (const c of notes) { starts.push(paras.length + 1); paras.push(...c.split(re).filter((p) => p.trim())); } return { paras, starts }; };
  const r = go(/\n\n/);
  return r.paras.length < n ? go(/\n+/) : r;
}
// 시작 문단 번호대로 원문 문단을 그대로 이어 붙여 장별 노트로
export const joinParas = (paras, starts) => starts.map((s, i) => paras.slice(s - 1, (starts[i + 1] ?? paras.length + 1) - 1).join("\n\n"));

// 장 순서대로 노트 문자열 배열 (노트 없으면 ""). 같은 순서의 슬라이드 글자는 배열의 .slides(#95)
export async function pptxNotes(buf, JSZip = globalThis.JSZip) {
  const z = await JSZip.loadAsync(buf);
  const text = (p) => z.file(p).async("string");
  const pres = xml(await text("ppt/presentation.xml"));
  const prels = new Map(tag(xml(await text("ppt/_rels/presentation.xml.rels")), "Relationship")
    .map((r) => [r.getAttribute("Id"), r.getAttribute("Target")]));
  const out = [], slides = [];
  for (const s of tag(pres, "sldId")) {
    const slide = resolve(prels.get(s.getAttribute("r:id")), "ppt/");
    slides.push(z.file(slide) ? slideText(await text(slide)) : "");
    const rp = slide.replace(/([^/]+)$/, "_rels/$1.rels");
    const nrel = z.file(rp) && tag(xml(await text(rp)), "Relationship").find((r) => r.getAttribute("Type").endsWith("/notesSlide"));
    if (!nrel) { out.push(""); continue; }
    const doc = xml(await text(resolve(nrel.getAttribute("Target"), slide.replace(/[^/]+$/, ""))));
    out.push(tag(doc, "sp").filter((sp) => tag(sp, "ph")[0]?.getAttribute("type") === "body")
      .flatMap((sp) => tag(sp, "p").map((p) => tag(p, "t").map((t) => t.textContent).join(""))).join("\n"));
  }
  out.slides = slides;
  return out;
}

// n장을 가로 w(기본 320)px JPEG dataURL로. 노트 페이지면 위 절반만. 너무 크면 undefined
export async function thumb(pdf, n, note, w = 320) {
  if (n < 1 || n > pdf.numPages) return;
  const d = (await render(pdf, n, note, w, 10000)).toDataURL("image/jpeg", 0.6); // 한 장이 끝나지 않아도 뒤 썸네일 줄이 막히지 않게 10초 제한
  return d.length <= 60000 ? d : undefined;
}

// n장을 가로 w px 캔버스로. 노트 페이지면 위 절반만 (썸네일·OCR 공용). ms를 주면 그 안에 못 그리면 거부
// (CI에서 getPage·render가 드물게 끝나지 않아 썸네일 줄 전체가 멈춘 적이 있어 페이지 읽기부터 통째로 제한)
export async function render(pdf, n, note, w, ms = 0) {
  /** @type {any} */ let task;
  const go = (async () => {
    const p = await pdf.getPage(n);
    const base = p.getViewport({ scale: 1 });
    // Cap very tall previews without distorting the page or creating a huge canvas.
    const vp = p.getViewport({ scale: Math.min(w / base.width, 4096 / base.height) });
    const c = document.createElement("canvas");
    c.width = vp.width; c.height = note ? vp.height / 2 : vp.height;
    // intent print: pdf.js는 화면용(display)이면 requestAnimationFrame마다 조금씩 그려, PC 탭이 뒤에 있으면(초당 1번) 썸네일 1장에 1초씩 걸림
    task = p.render({ canvasContext: c.getContext("2d"), viewport: vp, intent: "print" });
    await task.promise;
    return c;
  })();
  if (!ms) return go;
  go.catch(() => {}); // 시간 초과 뒤 늦게 실패해도 처리 안 된 거부로 남지 않게
  /** @type {ReturnType<typeof setTimeout> | undefined} */ let t;
  const late = new Promise((_, no) => (t = setTimeout(() => { task?.cancel?.(); no(new Error("render timeout")); }, ms)));
  try { return await Promise.race([go, late]); } finally { clearTimeout(t); }
}

// OCR 결과 정리(#95): 그림·선·도형 가장자리를 글자로 잘못 읽은 조각을 버림.
// 낱말: 문자·숫자가 없거나 절반 미만, 홑자모(ㅋㄱ·ㆍ), 영문 한 글자면 버림. 줄: 남은 문자·숫자가 2개 미만이면 버림
const ocrWord = (w) => { const m = (w.match(/[\p{L}\p{N}]/gu) || []).length; return m >= 0.5 * w.length && m > 0 && !/[\u3130-\u318F]/.test(w) && !/^[A-Za-z]$/.test(w); };
export const ocrClean = (t) => t.split("\n").map((l) => l.split(/\s+/).filter(ocrWord).join(" "))
  .filter((l) => (l.match(/[\p{L}\p{N}]/gu) || []).length >= 2).join("\n");

// 단계 묶음(#37): 이웃한 장이 같은 크기이고 뒤 장 글자가 앞 장 글자로 시작하면 한 묶음. 묶음 시작 장 번호 배열
// shortcut: 글자 접두 비교라 그림만 바뀌는 단계는 못 묶음, 오탐 신고가 오면 제목 줄 비교로 바꿈
export async function groups(pdf, note) {
  const starts = [1];
  let previous = "", size = "";
  for (let n = 1; n <= pdf.numPages; n++) {
    const p = await pdf.getPage(n), [x0, y0, x1, y1] = p.view, mid = note ? (y0 + y1) / 2 : -Infinity;
    const text = (await p.getTextContent()).items.filter(i => i.transform && i.transform[5] >= mid).map(i => i.str).join("").replace(/\s+/g, "");
    const current = (x1 - x0) + "x" + (y1 - y0);
    if (n > 1 && !(size === current && previous && text.startsWith(previous))) starts.push(n);
    previous = text; size = current;
    if (n % 12 === 0) await new Promise(resolve => setTimeout(resolve, 0));
  }
  return starts;
}
