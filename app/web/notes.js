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

// 장 순서대로 노트 문자열 배열 (노트 없으면 "")
export async function pptxNotes(buf, JSZip = globalThis.JSZip) {
  const z = await JSZip.loadAsync(buf);
  const text = (p) => z.file(p).async("string");
  const pres = xml(await text("ppt/presentation.xml"));
  const prels = new Map(tag(xml(await text("ppt/_rels/presentation.xml.rels")), "Relationship")
    .map((r) => [r.getAttribute("Id"), r.getAttribute("Target")]));
  const out = [];
  for (const s of tag(pres, "sldId")) {
    const slide = resolve(prels.get(s.getAttribute("r:id")), "ppt/");
    const rp = slide.replace(/([^/]+)$/, "_rels/$1.rels");
    const nrel = z.file(rp) && tag(xml(await text(rp)), "Relationship").find((r) => r.getAttribute("Type").endsWith("/notesSlide"));
    if (!nrel) { out.push(""); continue; }
    const doc = xml(await text(resolve(nrel.getAttribute("Target"), slide.replace(/[^/]+$/, ""))));
    out.push(tag(doc, "sp").filter((sp) => tag(sp, "ph")[0]?.getAttribute("type") === "body")
      .flatMap((sp) => tag(sp, "p").map((p) => tag(p, "t").map((t) => t.textContent).join(""))).join("\n"));
  }
  return out;
}

// n장을 가로 w(기본 320)px JPEG dataURL로. 노트 페이지면 위 절반만. 너무 크면 undefined
export async function thumb(pdf, n, note, w = 320) {
  if (n < 1 || n > pdf.numPages) return;
  const p = await pdf.getPage(n);
  const base = p.getViewport({ scale: 1 });
  const vp = p.getViewport({ scale: w / base.width });
  const c = document.createElement("canvas");
  c.width = vp.width; c.height = note ? vp.height / 2 : vp.height;
  await p.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
  const d = c.toDataURL("image/jpeg", 0.6);
  return d.length <= 60000 ? d : undefined;
}
