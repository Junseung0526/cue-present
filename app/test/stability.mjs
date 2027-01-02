// Use the local test worker. No live presentation files or accounts required.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { chromePath } from "./chrome.mjs";
import { fileURLToPath } from "node:url";

const base = process.env.BASE || "http://127.0.0.1:8799";
const fixture = name => fileURLToPath(new URL("./fixtures/" + name, import.meta.url));
const browser = await chromium.launch({ executablePath: chromePath });
const errors = [];
try {
  const pc = await browser.newPage({ reducedMotion: "reduce", locale: "ko-KR" });
  pc.on("pageerror", e => errors.push(e.message));
  pc.setDefaultTimeout(8000);
  await pc.goto(base);
  await pc.waitForFunction(() => !!document.querySelector("#file").onchange);
  await pc.locator("#file").setInputFiles(fixture("notes-page.pdf"));
  const qr = pc.locator("#qr");
  await qr.waitFor().catch(async e => {
    console.error(errors, await pc.locator("body").innerText());
    throw e;
  });
  for (const [width, height] of [[1280, 720], [390, 844], [320, 480], [640, 360]]) {
    await pc.setViewportSize({ width, height });
    await pc.locator("#qgrip").press("ArrowLeft");
    await pc.waitForFunction(() => {
      const q = document.querySelector("#qr"), r = q.getBoundingClientRect();
      return r.left >= 7 && r.right <= innerWidth - 7 && r.top >= 7 && r.bottom <= innerHeight - 7 &&
        q.contains(document.elementFromPoint(r.left + 28, r.top + r.height / 2));
    });
    assert.ok(await qr.evaluate(q => q.scrollWidth <= q.clientWidth + 1), "QR overflow at " + width);
  }
  console.log("QR placement OK");
  await pc.setViewportSize({ width: 1280, height: 800 });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
