// PC↔폰 UI 흐름 (크롬 헤드리스 CDP). wrangler dev 필요: BASE=http://127.0.0.1:8799 node test/ui.mjs
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";

const BASE = process.env.BASE || "http://127.0.0.1:8799";
const dir = dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--remote-debugging-port=9334", "--user-data-dir=" + join(dir, ".chrome-profile-ui"),
    "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "about:blank"], { stdio: "ignore" });
const done = (code) => { chrome.kill(); process.exit(code); };
const csp = []; // CSP 위반 콘솔 메시지
async function conn(wsUrl) {
  const ws = new WebSocket(wsUrl), pend = new Map(); let id = 0;
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data); pend.get(m.id)?.(m);
    const txt = m.method === "Log.entryAdded" ? m.params.entry.text : m.method === "Runtime.consoleAPICalled" ? m.params.args.map((a) => a.value).join(" ") : "";
    if (txt.includes("Content Security Policy")) csp.push(txt);
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    pend.set(++id, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await send("Log.enable"); await send("Runtime.enable");
  const ev = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;
  const waitFor = async (expr, ms = 15000) => {
    const s = Date.now();
    while (Date.now() - s < ms) { if (await ev(expr)) return; await sleep(100); }
    throw new Error("timeout: " + expr);
  };
  return { send, ev, waitFor };
}
try {
  await sleep(2000);
  const tab = async (url) => (await (await fetch("http://127.0.0.1:9334/json/new?" + url, { method: "PUT" })).json()).webSocketDebuggerUrl;
  const pc = await conn(await tab(BASE + "/index.html"));
  await pc.send("Page.enable"); await pc.send("DOM.enable");
  await pc.waitFor("!!document.getElementById('file').onchange"); // 모듈 스크립트 로드 후여야 change를 받음
  const { root } = await pc.send("DOM.getDocument");
  const { nodeId } = await pc.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#file" });
  await pc.send("DOM.setFileInputFiles", { nodeId, files: [join(dir, "fixtures/notes-page.pdf")] });
  await pc.waitFor("document.getElementById('info').textContent.trim() === '1 / 2'");
  await pc.ev("document.getElementById('make').click()");
  await pc.waitFor("document.getElementById('qr').style.display === 'block'");
  const url = await pc.ev("document.getElementById('qrurl').textContent");
  assert.match(url, /remote\.html#room=[0-9a-f]{16}&t=[0-9a-f]{32}&exp=\d+$/);

  const ph = await conn(await tab("about:blank"));
  await ph.send("Page.navigate", { url }); // /json/new는 리다이렉트 시 # 부분을 잃음
  await ph.waitFor("document.getElementById('st').textContent === '1 / 2'");
  await pc.waitFor("document.getElementById('qr').style.display === 'none'");
  assert.equal(await pc.ev("document.getElementById('qrbtn').hidden"), false);
  await ph.waitFor("document.getElementById('notes').textContent === 'Note A1\\nNote A2' && !document.getElementById('thumb').hidden");

  await ph.ev("document.getElementById('next').click()");
  await pc.waitFor("document.getElementById('info').textContent.trim() === '2 / 2'");
  await ph.waitFor("document.getElementById('notes').textContent === 'Note B1' && document.getElementById('thumb').hidden");

  await ph.ev("document.getElementById('black').click()");
  await pc.waitFor("document.getElementById('black').style.display === 'block'");
  await ph.waitFor("document.getElementById('black').className === 'on' && document.getElementById('black').textContent === '블랙아웃 켬'");
  // QR 다시 보기 -> 짝짓기 해제, 폰은 끊김
  await pc.ev("document.getElementById('qrbtn').click()");
  await ph.waitFor("document.getElementById('st').textContent === '다른 기기에서 연결됨'");
  assert.deepEqual(csp, [], "CSP 위반: " + csp.join(" | "));
  console.log("ui OK");
  done(0);
} catch (e) { console.error("ui FAIL", e); done(1); }
