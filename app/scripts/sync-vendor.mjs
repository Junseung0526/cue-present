// node_modules의 라이브러리를 web/vendor/로 복사(#53). `--check`는 복사 없이 같은지만 비교(CI용)
import { copyFileSync, readFileSync } from "node:fs";
const MAP = [
  ["pdfjs-dist/build/pdf.min.mjs", "pdf.min.mjs"],
  ["pdfjs-dist/build/pdf.worker.min.mjs", "pdf.worker.min.mjs"],
  ["jszip/dist/jszip.min.js", "jszip.min.js"],
  ["qrcode-generator/qrcode.js", "qrcode.js"],
  // 브라우저 안 OCR(#95). AI 대본에서 글자 없는 장이 있을 때만 불러옴. 한국어·영어 traineddata(tessdata_fast)는 npm에 없어 tesseract/에 직접 둠
  ["tesseract.js/dist/tesseract.esm.min.js", "tesseract/tesseract.esm.min.js"],
  ["tesseract.js/dist/worker.min.js", "tesseract/worker.min.js"],
  ["tesseract.js-core/tesseract-core-simd-lstm.js", "tesseract/tesseract-core-simd-lstm.js"],
  ["tesseract.js-core/tesseract-core-simd-lstm.wasm", "tesseract/tesseract-core-simd-lstm.wasm"],
  ["@aiden0z/pptx-renderer/dist/aiden0z-pptx-renderer.browser.es.js", "pptx-renderer.mjs"], // PPTX 단독 열기(#96), JSZip·ECharts 포함
  ["modern-screenshot/dist/index.mjs", "modern-screenshot.mjs"],
];
const check = process.argv.includes("--check");
let bad = 0;
for (const [from, to] of MAP) {
  const src = new URL(`../node_modules/${from}`, import.meta.url), dst = new URL(`../web/vendor/${to}`, import.meta.url);
  if (!check) copyFileSync(src, dst);
  else if (!readFileSync(src).equals(readFileSync(dst))) { console.error(`vendor 불일치: ${to} (npm run vendor 로 다시 복사)`); bad = 1; }
}
process.exit(bad);
