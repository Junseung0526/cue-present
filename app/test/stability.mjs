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
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: "ko-KR" });
  phone.on("pageerror", e => errors.push(e.message));
  await phone.addInitScript(() => {
    const Socket = window.WebSocket;
    window.WebSocket = class extends Socket {
      constructor(...args) { super(...args); window.activeSocket = this; }
    };
  });
  await phone.goto(await pc.locator("#copy").getAttribute("data-url"));
  await phone.locator("#startClock").waitFor();
  await pc.waitForTimeout(1100);
  assert.equal(await phone.locator("#el").innerText(), "00:00");
  await phone.locator("#startClock").click();
  await phone.waitForFunction(() => document.querySelector("#el").textContent === "00:01");
  await phone.reload();
  await phone.waitForFunction(() => document.querySelector("#el").textContent !== "00:00");
  await phone.locator("#next").click();
  await pc.waitForFunction(() => document.querySelector("#info").textContent.trim() === "2 / 2");
  const elapsed = await pc.evaluate(async () => (await import("/rehearsal.js")).clock()[1]);
  assert.ok(elapsed >= 1000);
  await phone.evaluate(() => document.querySelector("#rst").click());
  await pc.waitForFunction(async () => (await import("/rehearsal.js")).clock()[1] < 800);
  await pc.evaluate(() => document.querySelector("#rb").click());
  await pc.locator("#rds").click();
  await phone.waitForFunction(() => document.querySelector("#st").textContent.startsWith("1 /"));
  await pc.evaluate(() => document.querySelector("#eb").click());
  await pc.locator("#edy").click();
  await phone.locator("#startClock").waitFor();
  assert.equal(await phone.locator("#el").innerText(), "00:00");
  await pc.evaluate(() => document.querySelector("#sd").close());
  console.log("Timer sync, restart, rehearsal OK");
  await phone.evaluate(() => {
    window.activeSocket.close();
  });
  await phone.locator("#bandw").waitFor();
  await pc.keyboard.press("ArrowRight");
  await phone.evaluate(() => dispatchEvent(new Event("online")));
  await phone.waitForFunction(() => document.querySelector("#st").textContent.startsWith("2 /") && document.querySelector("#conn").className === "on", null, { timeout: 3000 });
  await phone.waitForFunction(() => document.querySelector("#notes").textContent.includes("Note B1"));
  await phone.evaluate(() => {
    const n = document.querySelector("#notes");
    n.textContent = "long text\n".repeat(180);
    n.scrollTop = (n.scrollHeight - n.clientHeight) / 2;
    document.querySelector("#fp").click();
  });
  const fraction = await phone.locator("#notes").evaluate(n => n.scrollTop / (n.scrollHeight - n.clientHeight));
  assert.ok(Math.abs(fraction - .5) < .01);
  await phone.evaluate(() => {
    document.querySelector("#as").click();
    document.querySelector("#notes").dispatchEvent(new PointerEvent("pointerdown"));
  });
  const top = () => phone.locator("#notes").evaluate(n => n.scrollTop);
  const before = await top();
  await phone.waitForTimeout(300);
  assert.equal(await top(), before);
  await phone.evaluate(() => dispatchEvent(new PointerEvent("pointerup")));
  await phone.waitForFunction(y => document.querySelector("#notes").scrollTop > y + 5, before);
  await phone.evaluate(() => document.querySelector("#as").click());
  console.log("Reconnect, note resize and manual scroll OK");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
