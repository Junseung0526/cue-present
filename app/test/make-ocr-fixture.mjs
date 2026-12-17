// 글자가 그림 속에만 있는 PDF(OCR 테스트용, #95): node test/make-ocr-fixture.mjs
// 캔버스에 그린 글자라 PDF 글자 층이 없음. 1장 한국어, 2장 영어
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
const out = fileURLToPath(new URL("fixtures/ocr.pdf", import.meta.url));
const slides = [["분리수거 개선 제안", "재활용률 32%에서 50%로"], ["Sorting rules at home", "Color bins and QR guides"]];
const br = await chromium.launch({ executablePath: process.env.CHROME || (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : undefined) });
const p = await br.newPage();
await p.setContent(`<style>@page{size:960px 540px;margin:0}body{margin:0}canvas{display:block;page-break-after:always}</style>` + slides.map(() => "<canvas width=960 height=540></canvas>").join(""));
await p.evaluate((s) => [...document.querySelectorAll("canvas")].forEach((c, i) => {
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 960, 540);
  x.fillStyle = "#e8eef7"; x.fillRect(40, 140, 880, 200); // 도형 속 글자처럼
  x.fillStyle = "#111"; x.font = "bold 52px sans-serif"; x.fillText(s[i][0], 60, 220); x.font = "34px sans-serif"; x.fillText(s[i][1], 60, 300);
}), slides);
await p.pdf({ path: out, width: "960px", height: "540px", printBackground: true });
await br.close();
