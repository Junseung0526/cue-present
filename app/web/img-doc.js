// 이미지 묶음 열기(#96): PNG/JPG/WebP 여러 장을 파일 이름 순(자연 정렬)으로 한 장씩. pdf.js 문서와 같은 모양(numPages·getPage·render)
// 글자가 없어서(getTextContent 빈 목록) AI 대본은 기존 OCR 경로를 탐. 파일은 PC 밖으로 나가지 않는다.
export function orderImages(files) {
  return [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
}
export async function openImages(files, ordered = false) {
  const fs = ordered ? files : orderImages(files);
  const key = new TextEncoder().encode(fs.map((f) => `${f.name}|${f.size}|${f.lastModified}`).join("\n"));
  const fp = [...new Uint8Array(await crypto.subtle.digest("SHA-1", key))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const getPage = async (n) => {
    const f = fs[n - 1];
    if (!f) throw new Error("Invalid page request");
    const bm = await createImageBitmap(f), W = bm.width, H = bm.height; // 쪽마다 그릴 때 다시 풀지 않게 이 쪽 객체가 들고 있음
    return {
      pageNumber: n, view: [0, 0, W, H],
      getViewport: ({ scale }) => ({ width: W * scale, height: H * scale, scale }),
      getAnnotations: async () => [],
      getTextContent: async () => ({ items: [] }),
      render: ({ canvasContext: ctx, viewport: vp }) => ({ promise: Promise.resolve(ctx.drawImage(bm, 0, 0, vp.width, vp.height)) }),
    };
  };
  await getPage(1); // 첫 장이 깨졌으면 여기서 실패
  return { numPages: fs.length, fingerprints: [fp], getPage, getOutline: async () => null, getDestination: async () => null, getPageIndex: async () => 0, noNote: true }; // noNote: 세로 그림을 노트 PDF로 오인하지 않음
}
