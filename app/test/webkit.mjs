// Safari(WebKit) 폰 흐름 스모크. wrangler dev 필요: BASE=http://127.0.0.1:8796 node test/webkit.mjs
import { webkit, devices } from "playwright";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";

const BASE = process.env.BASE || "http://127.0.0.1:8796";
const dir = dirname(fileURLToPath(import.meta.url));
const bad = [];
const watch = (p, n) => {
  p.on("pageerror", (e) => bad.push(n + " 예외: " + e.message));
  p.on("console", (m) => /Content Security Policy/.test(m.text()) && bad.push(n + " CSP: " + m.text()));
};
const browser = await webkit.launch();
try {
  const pcCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const phCtx = await browser.newContext({ ...devices["iPhone 15"] });
  const pc = await pcCtx.newPage(), ph = await phCtx.newPage();
  watch(pc, "PC"); watch(ph, "폰");

  await pc.goto(BASE + "/index.html");
  await pc.waitForFunction(() => !!document.getElementById("file").onchange);
  await pc.setInputFiles("#file", join(dir, "fixtures/notes-page.pdf"));
  await pc.waitForFunction(() => document.getElementById("info").textContent.trim() === "1 / 2");
  await pc.waitForFunction(() => document.getElementById("qr").style.display === "block");
  const url = await pc.evaluate(() => document.getElementById("copy").dataset.url);
  assert.match(url, /remote\.html#room=[0-9a-f]{16}&t=[0-9a-f]{32}&exp=\d+&lang=(ko|en)$/);

  await ph.goto(url);
  await ph.waitForFunction(() => document.getElementById("st").textContent === "1 / 2");
  await pc.waitForFunction(() => document.getElementById("peer").className === "on");

  await ph.tap("#next");
  await pc.waitForFunction(() => document.getElementById("info").textContent.trim() === "2 / 2");

  await ph.evaluate(() => { document.getElementById("ld")?.open && document.getElementById("ld").close(); });
  await ph.evaluate(() => document.getElementById("ptrb").click());
  await ph.waitForFunction(() => document.getElementById("pd").open && document.getElementById("pi").naturalWidth > 0);
  const box = await ph.locator("#pw").boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const ptrShown = () => pc.waitForFunction(() => getComputedStyle(document.getElementById("ptr")).display === "block");
  const ptrGone = () => pc.waitForFunction(() => getComputedStyle(document.getElementById("ptr")).display === "none");
  const sel = (p) => p.evaluate(() => window.getSelection().toString());

  // 탭
  await ph.touchscreen.tap(x, y);
  // 길게 누르기(마우스 홀드: WebKit은 터치 길게 누르기를 직접 흉내 못 냄)
  await ph.mouse.move(x, y); await ph.mouse.down();
  await ptrShown();
  await ph.waitForTimeout(1200);
  assert.equal(await sel(ph), "", "길게 눌렀을 때 선택 생김(폰)");
  assert.equal(await sel(pc), "", "PC 선택 생김");
  await ph.mouse.up();
  await ptrGone();
  assert.equal(await ph.evaluate(() => getComputedStyle(document.getElementById("pi")).webkitUserSelect || getComputedStyle(document.getElementById("pi")).userSelect), "none");
  assert.deepEqual(bad, []);
  console.log("webkit ok");
} catch (e) { console.error(e); process.exitCode = 1; }
await browser.close();
