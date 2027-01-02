// PPTX 단독 열기(#96): 브라우저 안에서 장을 그려 pdf.js 문서와 같은 모양(numPages·getPage·render·getTextContent)으로 내놓는다.
// 렌더는 @aiden0z/pptx-renderer(HTML/SVG) → modern-screenshot으로 canvas. 파일은 PC 밖으로 나가지 않는다.
import { buildPresentation, parseZip, renderSlide, RECOMMENDED_ZIP_LIMITS } from "./vendor/pptx-renderer.mjs";
import { domToCanvas } from "./vendor/modern-screenshot.mjs";

const xml = (s) => new DOMParser().parseFromString(s, "application/xml");
const tag = (n, name) => [...n.getElementsByTagNameNS("*", name)];
// 그대로 그리기 어려운 요소: 차트·SmartArt·동영상·소리·OLE·수식·애니메이션
const LOSSY = /<c:chart\b|drawingml\/2006\/diagram|<p:video|<a:videoFile|<a:audioFile|<p14:media|<p:oleObj|<m:oMath|<p:anim/;

// 장 하나의 글자를 문단 단위 pdf.js textContent 모양으로. y는 PDF처럼 아래가 0
function textItems(s, h) {
  const items = [];
  for (const sp of [...tag(s, "sp"), ...tag(s, "graphicFrame")]) {
    const off = tag(sp, "off")[0], y = h - (Number(off?.getAttribute("y")) || 0) / 9525;
    const ph = tag(sp, "ph")[0]?.getAttribute("type") || "";
    for (const p of tag(sp, "p")) {
      const str = tag(p, "t").map((t) => t.textContent).join("");
      if (!str.trim()) continue;
      const sz = Number(tag(p, "rPr")[0]?.getAttribute("sz")) / 100 || (/title|ctrTitle/i.test(ph) ? 40 : 18); // 크기가 레이아웃에서 오면 제목 40·본문 18로 봄
      items.push({ str, width: str.length * sz * 0.6, transform: [sz, 0, 0, sz, (Number(off?.getAttribute("x")) || 0) / 9525, y] });
    }
  }
  return items;
}

export async function openPptx(buf) {
  const files = await parseZip(buf, RECOMMENDED_ZIP_LIMITS);
  const pres = buildPresentation(files), W = pres.width, H = pres.height;
  if (!pres.slides.length || !Number.isFinite(W * H) || W <= 0 || H <= 0) throw new Error("Invalid slide dimensions");
  const lossyPages = pres.slides.flatMap((slide, i) => LOSSY.test(files.slides.get(slide.slidePath) || "") ? [i + 1] : []);
  const slides = pres.slides.map((s) => xml(files.slides.get(s.slidePath) ?? "<x/>"));
  const fp = [...new Uint8Array(await crypto.subtle.digest("SHA-1", buf))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const viewport = (scale) => ({ width: W * scale, height: H * scale, scale });
  const getPage = async (n) => {
    const slide = pres.slides[n - 1];
    if (!slide) throw new Error("Invalid page request");
    return {
      pageNumber: n, view: [0, 0, W, H],
      getViewport: ({ scale }) => viewport(scale),
      getAnnotations: async () => [],
      getTextContent: async () => ({ items: textItems(slides[n - 1], H) }),
      render: ({ canvasContext: ctx, viewport: vp }) => ({ promise: (async () => {
        const stage = document.createElement("div"), charts = new Set();
        stage.style.cssText = "position:fixed;left:-100000px;top:0;pointer-events:none"; // 화면 밖에서 배치만
        document.body.append(stage);
        let h;
        try {
          h = renderSlide(pres, slide, { chartInstances: charts, externalMedia: "block" });
          stage.append(h.element); await h.ready;
          // Resolve font metrics before taking the snapshot, including late Korean fallback fonts.
          h.element.getBoundingClientRect();
          await document.fonts.ready;
          await Promise.all([...h.element.querySelectorAll("img")].filter(img => img.src.startsWith("data:")).map(img => img.decode().catch(() => {})));
          // 차트는 그려지는 애니메이션이 끝나야 막대가 보임
          await Promise.all([...charts].map((c) => new Promise((r) => { c.on("finished", r); setTimeout(r, 1500); })));
          const c = await domToCanvas(h.element, { scale: vp.width / W, width: W, height: H });
          ctx.drawImage(c, 0, 0, vp.width, vp.height);
        } finally { stage.remove(); h?.dispose(); }
      })() }),
    };
  };
  return {
    numPages: pres.slides.length, fingerprints: [fp], getPage,
    getOutline: async () => null, getDestination: async () => null, getPageIndex: async () => 0,
    lossy: lossyPages.length > 0, lossyPages, noNote: true, // 열 때 한 번 안내용
  };
}
