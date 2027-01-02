// Use the local test worker. No live presentation files or accounts required.
import { readFile } from "node:fs/promises";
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
  phone.setDefaultTimeout(8000);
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
    // Simulate the browser signalling a dropped link without waiting for a clean close handshake.
    window.activeSocket.dispatchEvent(new CloseEvent("close", { code: 1006 }));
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
  // Saving an edited presentation twice must not drop notes or the rehearsal history.
  await pc.evaluate(() => {
    const field = document.querySelector("#minutes");
    field.value = "7";
    field.dispatchEvent(new Event("change"));
  });
  const save = async () => {
    await pc.evaluate(() => document.querySelector("#projectBtn").click());
    const download = pc.waitForEvent("download");
    await pc.locator("#saveCue").click();
    const file = await download;
    await pc.evaluate(() => document.querySelector("#project").close());
    return { name: file.suggestedFilename(), mimeType: "application/zip", buffer: await readFile(await file.path()) };
  };
  for (let i = 0; i < 2; i++) {
    await pc.waitForFunction(() => !document.querySelector("#file").hasAttribute("aria-busy"));
    const project = await save();
    const old = await pc.evaluate(async () => (await import("/state.js")).doc.session);
    await pc.locator("#file").setInputFiles(project);
    await pc.waitForFunction(async id => {
      const { doc } = await import("/state.js");
      return !document.querySelector("#file").hasAttribute("aria-busy") && doc.session !== id && !doc.rendering && doc.cur.notes?.includes("Note A1");
    }, old);
    assert.deepEqual(await pc.evaluate(async () => {
      const { doc } = await import("/state.js");
      return [doc.minutes, (await import("/rehearsal.js")).historyForProject().runs.length];
    }), [7, 1]);
  }
  console.log("Project round trips OK");
  await pc.waitForFunction(() => !document.querySelector("#file").hasAttribute("aria-busy"));
  await pc.locator("#file").setInputFiles(fixture("ai3.pdf"));
  await pc.waitForFunction(() => document.querySelector("#info").textContent.trim() === "1 / 3");
  await pc.evaluate(async () => {
    const { doc } = await import("/state.js");
    doc.aiNotes = ["original", "", ""];
    document.querySelector("#ai").hidden = false;
    document.querySelector("#nc").click();
  });
  await pc.route("**/script", async route => {
    await new Promise(resolve => setTimeout(resolve, 450));
    await route.fulfill({ json: { scripts: [{ n: 1, script: "late answer" }] } });
  });
  const request = pc.waitForRequest(r => r.url().endsWith("/script"));
  await pc.locator("#aio1").click();
  await request;
  await pc.locator("#ain1").fill("직접 고친 문장");
  await pc.waitForFunction(() => !document.querySelector("#ai").disabled);
  assert.equal(await pc.locator("#ain1").inputValue(), "직접 고친 문장");
  await pc.evaluate(() => document.querySelector("#nd").close());
  const archive = await save();
  await pc.locator("#file").setInputFiles(archive);
  await pc.waitForFunction(async () => {
    const { doc } = await import("/state.js");
    return !doc.fp && !doc.rendering && doc.aiNotes?.[0] === "직접 고친 문장";
  }).catch(async error => {
    console.error(errors, await pc.evaluate(async () => {
      const { doc } = await import("/state.js");
      return [doc.fp, doc.rendering, doc.aiNotes, document.querySelector("#toast").textContent];
    }));
    throw error;
  });
  console.log("Concurrent edits and saved notes OK");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
