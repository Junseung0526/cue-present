// node_modules의 라이브러리를 web/vendor/로 복사(#53). `--check`는 복사 없이 같은지만 비교(CI용)
import { copyFileSync, readFileSync } from "node:fs";
const MAP = [
  ["pdfjs-dist/build/pdf.min.mjs", "pdf.min.mjs"],
  ["pdfjs-dist/build/pdf.worker.min.mjs", "pdf.worker.min.mjs"],
  ["jszip/dist/jszip.min.js", "jszip.min.js"],
  ["qrcode-generator/qrcode.js", "qrcode.js"],
];
const check = process.argv.includes("--check");
let bad = 0;
for (const [from, to] of MAP) {
  const src = new URL(`../node_modules/${from}`, import.meta.url), dst = new URL(`../web/vendor/${to}`, import.meta.url);
  if (!check) copyFileSync(src, dst);
  else if (!readFileSync(src).equals(readFileSync(dst))) { console.error(`vendor 불일치: ${to} (npm run vendor 로 다시 복사)`); bad = 1; }
}
process.exit(bad);
