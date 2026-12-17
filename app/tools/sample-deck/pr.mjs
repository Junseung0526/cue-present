// deck.html -> PDF(printToPDF) + 장별 PNG(비교용)
import { spawn } from "node:child_process"; import { writeFileSync, rmSync } from "node:fs";
const D = process.argv[2], PORT = 9343, prof = D + "/prof", sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", `--remote-debugging-port=${PORT}`, "--user-data-dir=" + prof, "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
await sleep(1500);
const [p] = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter((t) => t.type === "page");
const ws = new WebSocket(p.webSocketDebuggerUrl), pend = new Map(); let id = 0;
await new Promise((r) => (ws.onopen = r)); ws.onmessage = (e) => { const m = JSON.parse(e.data); pend.get(m.id)?.(m); };
const send = (method, params = {}) => new Promise((res) => { pend.set(++id, (m) => res(m.result ?? m.error)); ws.send(JSON.stringify({ id, method, params })); });
await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 0.75, mobile: false });
await send("Page.navigate", { url: "file://" + D + "/deck.html" }); await sleep(1500);
for (let i = 0; i < 6; i++) writeFileSync(D + `/p${i + 1}.png`, Buffer.from((await send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 720 * i, width: 1280, height: 720, scale: 0.75 }, captureBeyondViewport: true })).data, "base64"));
const r = await send("Page.printToPDF", { preferCSSPageSize: true, printBackground: true });
writeFileSync(D + "/out-en.pdf", Buffer.from(r.data, "base64"));
chrome.kill(); await sleep(300); rmSync(prof, { recursive: true, force: true }); process.exit(0);
