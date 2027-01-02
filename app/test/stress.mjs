// Local stress check. Generate synthetic slides in memory, never send them to a public worker.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { chromePath } from "./chrome.mjs";
import { fileURLToPath } from "node:url";

const base = process.env.BASE || "http://127.0.0.1:8799";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname));

function pdf(count) {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const kids = [];
  for (let i = 1; i <= count; i++) {
    const id = objects.length + 1;
    kids.push(id + " 0 R");
    const line = "BT /F1 52 Tf 50 150 Td (Page " + i + ".) Tj ET\n";
    objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 640 360] /Resources << /Font << /F1 3 0 R >> >> /Contents " + (id+1) + " 0 R >>",
      "<< /Length " + line.length + " >>\nstream\n" + line + "endstream");
  }
  objects[1] = "<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + count + " >>";
  let out = "%PDF-1.4\n", table = "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  objects.forEach((body, i) => {
    table += String(out.length).padStart(10, "0") + " 00000 n \n";
    out += (i + 1) + " 0 obj\n" + body + "\nendobj\n";
  });
  return Buffer.from(out + table + "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + out.length + "\n%%EOF\n");
}

const browser = await chromium.launch({ executablePath: chromePath });
const errors = [];
try {
  const pc = await browser.newPage(), phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  for (const page of [pc, phone]) {
    page.on("pageerror", e => errors.push(e.message));
    page.setDefaultTimeout(15000);
  }
  await pc.goto(base);
  await pc.waitForFunction(() => !!document.querySelector("#file").onchange);
  const start = performance.now();
  await pc.locator("#file").setInputFiles({ name: "500.pdf", mimeType: "application/pdf", buffer: pdf(500) });
  await pc.locator("#qr").waitFor();
  console.log("500 page PDF to QR (ms)", Math.round(performance.now() - start));
  await phone.goto(await pc.locator("#copy").getAttribute("data-url"));
  const at = n => phone.waitForFunction(p => document.querySelector("#st").textContent === p + " / 500", n);
  await at(1);
  const times = [];
  for (let i = 2; i <= 101; i++) {
    const t = performance.now();
    await phone.locator("#next").evaluate(b => b.click());
    await at(i);
    assert.equal((await pc.locator("#info").textContent()).trim(), i + " / 500");
    times.push(Math.round(performance.now() - t));
    await phone.waitForTimeout(165);
  }
  times.sort((a, b) => a - b);
  console.log("100/100 advances OK, observed median/p95 (ms)", times[49], times[94]);
  await pc.keyboard.press("End");
  await at(500);
  await pc.keyboard.press("Home");
  await at(1);
  await pc.locator("#file").setInputFiles(fileURLToPath(new URL("../web/sample/cue-demo.pptx", import.meta.url)));
  await phone.waitForFunction(() => document.querySelector("#st").textContent === "1 / 6" && !document.querySelector("#thumb").hidden);
  assert.ok(await pc.locator("#c").evaluate(c => {
    const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    return Math.abs(c.width/c.height - 16/9) < .01 && data.some((x, i) => i % 4 === 0 && x < 150 && data[i + 3] > 0);
  }));
  await phone.locator("#next").click();
  await phone.waitForFunction(() => document.querySelector("#st").textContent === "2 / 6" && document.querySelector("#notes").textContent.includes("교탁"));
  console.log("PPTX rendering and replacement OK");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
