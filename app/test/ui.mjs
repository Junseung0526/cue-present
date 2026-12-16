// PC↔폰 UI 흐름 (크롬 헤드리스 CDP). wrangler dev 필요: BASE=http://127.0.0.1:8799 node test/ui.mjs
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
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
const errs = []; // 페이지 예외
const SHOT = process.env.SHOT; // 지정하면 화면 캡처를 이 폴더에 저장
async function conn(wsUrl) {
  const ws = new WebSocket(wsUrl), pend = new Map(); let id = 0;
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data); pend.get(m.id)?.(m);
    const txt = m.method === "Log.entryAdded" ? m.params.entry.text : m.method === "Runtime.consoleAPICalled" ? m.params.args.map((a) => a.value).join(" ") : "";
    if (txt.includes("Content Security Policy")) csp.push(txt);
    if (m.method === "Runtime.exceptionThrown") errs.push(JSON.stringify(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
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
  const shot = async (name) => SHOT && writeFileSync(join(SHOT, name), Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"));
  return { send, ev, waitFor, shot };
}
try {
  await sleep(2000);
  const tab = async (url) => (await (await fetch("http://127.0.0.1:9334/json/new?" + url, { method: "PUT" })).json()).webSocketDebuggerUrl;
  const closeTab = (c) => fetch("http://127.0.0.1:9334/json/close/" + c.wsUrl.split("/").pop()); // 탭을 닫아야 ws 종료가 서버에 전해짐(about:blank 이동은 연결이 남음)
  const phone = async (url) => { // 390x844 폰 탭. /json/new는 리다이렉트 시 # 부분을 잃으므로 navigate 사용
    const wsUrl = await tab("about:blank"), p = { ...(await conn(wsUrl)), wsUrl };
    await p.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await p.send("Page.enable");
    if (url) await p.send("Page.navigate", { url });
    return p;
  };
  const txt = (id) => `document.getElementById('${id}').textContent`;
  const pcUrl = await tab(BASE + "/index.html"), pc = { ...(await conn(pcUrl)), wsUrl: pcUrl };
  await pc.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await pc.send("Page.enable"); await pc.send("DOM.enable");
  await pc.waitFor("!!document.getElementById('file').onchange"); // 모듈 스크립트 로드 후여야 change를 받음
  // #25 첫 화면: 설명·3단계 글자, 어떻게? 링크, 방 만들기 버튼 없음
  assert.ok(await pc.ev("document.body.innerText.includes('PDF 열기 → 폰으로 QR 찍기 → 폰으로 넘기기. 가입·설치 없음')"));
  assert.ok(await pc.ev("[...document.querySelectorAll('a')].some((a) => a.textContent === '어떻게?' && a.href.endsWith('SECURITY.md'))"));
  assert.equal(await pc.ev("!!document.getElementById('make')"), false);
  await pc.shot("app-v2-pc-empty.png");
  const { root } = await pc.send("DOM.getDocument");
  const { nodeId } = await pc.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#file" });
  // #24 PDF 아닌 파일: 화면 가운데 오류 문구
  await pc.send("DOM.setFileInputFiles", { nodeId, files: [join(dir, "pdf-render.png")] });
  await pc.waitFor("document.getElementById('msg').style.display === 'block'");
  assert.equal(await pc.ev(txt("msg")), "PDF 파일이 필요해요. .pptx는 노트용이라 PDF와 함께 골라 주세요");
  // #21 PDF를 열면 QR이 바로 뜸(방 만들기 버튼 없음), 300px 이상, 툴바는 폰이 붙기 전 숨지 않음
  await pc.send("DOM.setFileInputFiles", { nodeId, files: [join(dir, "fixtures/notes-page.pdf")] });
  await pc.waitFor("document.getElementById('info').textContent.trim() === '1 / 2'");
  await pc.waitFor("document.getElementById('qr').style.display === 'block'");
  assert.ok((await pc.ev("document.getElementById('qrimg').getBoundingClientRect().width")) >= 300);
  assert.equal(await pc.ev("document.getElementById('msg').style.display"), "none");
  const url = await pc.ev("document.getElementById('copy').dataset.url");
  assert.match(url, /remote\.html#room=[0-9a-f]{16}&t=[0-9a-f]{32}&exp=\d+$/);
  assert.ok(await pc.ev("document.getElementById('qr').textContent.includes('4시간 뒤 자동 만료')"));
  await sleep(3500);
  assert.equal(await pc.ev("getComputedStyle(document.getElementById('bar')).opacity"), "1");
  await pc.shot("app-v2-pc-qr.png");

  // #22 폰이 붙으면 양쪽에 연결됨 표시, QR은 닫힘
  const ph = await phone(url);
  await ph.waitFor("document.getElementById('st').textContent === '1 / 2'");
  await ph.waitFor("document.getElementById('cs').textContent === '연결됨'");
  await pc.waitFor("document.getElementById('peers').textContent === '폰 연결됨' && document.getElementById('qr').style.display === 'none'");
  assert.equal(await pc.ev("document.getElementById('peer').className"), "on");
  assert.equal(await pc.ev("document.getElementById('qrbtn').closest('[hidden]') === null"), true);
  await ph.waitFor("document.getElementById('notes').textContent === 'Note A1\\nNote A2' && !document.getElementById('thumb').hidden");
  await ph.shot("app-v2-phone-connected.png");

  await ph.ev("document.getElementById('next').click()");
  await pc.waitFor("document.getElementById('info').textContent.trim() === '2 / 2'");
  await ph.waitFor("document.getElementById('notes').textContent === 'Note B1' && document.getElementById('thumb').hidden");
  // #24 마지막 장: 표시 + 흐림, 다시 눌러도 오류 없음
  await ph.waitFor("document.getElementById('end').textContent === '마지막 장' && document.getElementById('next').getAttribute('aria-disabled') === 'true'");
  await ph.ev("document.getElementById('next').click()");
  await sleep(500);
  assert.equal(await pc.ev("document.getElementById('info').textContent.trim()"), "2 / 2");
  // 블랙아웃: PC 검정 + 폰 띠
  await ph.ev("document.getElementById('black').click()");
  await pc.waitFor("document.getElementById('black').style.display === 'block'");
  await ph.waitFor("document.getElementById('black').className === 'on' && getComputedStyle(document.getElementById('bandk')).display === 'block'");
  await ph.ev("document.getElementById('black').click()");
  await pc.waitFor("document.getElementById('black').style.display === 'none'");

  // #23 4003: 두 번째 폰은 잠김 + 안내
  const p2 = await phone(url);
  await p2.waitFor("!document.getElementById('lk').hidden");
  assert.equal(await p2.ev(txt("lk")), "이미 다른 폰이 연결됨. 발표 PC에서 'QR 다시 보기'를 누르세요");
  assert.ok(await p2.ev("['prev','next','black'].every((k) => document.getElementById(k).disabled)"));
  await p2.shot("app-v2-phone-locked.png");

  // #22 폰이 떠나면: 3초 안에 PC 표시가 회색으로, 같은 세션 키로 다시 붙으면 초록
  const roomId = url.match(/room=([0-9a-f]+)/)[1];
  const key = await ph.ev(`sessionStorage[${JSON.stringify(roomId)}]`);
  const withKey = async () => { // 같은 세션 키를 가진 새 폰 탭
    const p = await phone(BASE + "/assets/favicon.svg");
    await p.ev(`sessionStorage[${JSON.stringify(roomId)}] = ${JSON.stringify(key)}`);
    await p.send("Page.navigate", { url });
    return p;
  };
  const t0 = Date.now(); await closeTab(ph);
  await pc.waitFor("document.getElementById('peers').textContent === '폰 연결 안 됨'", 4000);
  assert.ok(Date.now() - t0 < 4000);
  assert.ok(await pc.ev("document.getElementById('toast').textContent.includes('리모컨 끊김 - 방향키로 넘기세요')"));
  const ph2 = await withKey();
  await pc.waitFor("document.getElementById('peers').textContent === '폰 연결됨'");
  await ph2.waitFor("document.getElementById('cs').textContent === '연결됨'");

  // #23 4009 replaced: 같은 세션 키의 다른 탭이 연결하면 이전 탭 잠김
  const p3 = await withKey();
  await p3.waitFor("document.getElementById('cs').textContent === '연결됨'");
  await ph2.waitFor("!document.getElementById('lk').hidden");
  assert.equal(await ph2.ev(txt("lk")), "이 폰이 다른 탭에서 다시 연결됨");
  assert.ok(await pc.ev("document.getElementById('peers').textContent === '폰 연결됨'")); // 대체는 끊김으로 보이지 않음
  // #23 4009 repair: PC의 QR 다시 보기 -> 연결된 폰 잠김
  await pc.ev("document.getElementById('qrbtn').click()");
  await p3.waitFor("!document.getElementById('lk').hidden");
  assert.equal(await p3.ev(txt("lk")), "발표자가 새 폰으로 바꿨습니다");
  assert.equal(await pc.ev("document.getElementById('qr').style.display"), "block");
  // #23 PC 사라짐: 새 폰이 붙은 뒤 PC가 떠나면 잠김, 눌러도 메시지 안 나감
  const p4 = await phone(url);
  await p4.waitFor("document.getElementById('cs').textContent === '연결됨'");
  await p4.ev("window.sent = 0; const o = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { if (d !== 'ping') window.sent++; return o.call(this, d); }");
  await closeTab(pc);
  await p4.waitFor("!document.getElementById('lk').hidden");
  assert.equal(await p4.ev(txt("lk")), "발표 PC와 연결이 끊겼습니다");
  await p4.ev("for (const k of ['next', 'prev', 'black']) { document.getElementById(k).disabled = false; document.getElementById(k).click(); }"); // 비활성이 풀려도 핸들러가 막아야 함
  assert.equal(await p4.ev("window.sent"), 0);
  // #23 만료·잘못된 토큰: 5초 안에 안내
  for (const [bad, why] of [[url.replace(/exp=\d+/, "exp=1"), "만료"], [url.replace(/&t=[0-9a-f]{32}/, "&t=" + "0".repeat(32)), "잘못된 토큰"]]) {
    const s = Date.now(), p = await phone(bad);
    await p.waitFor("!document.getElementById('lk').hidden", 5000);
    assert.equal(await p.ev(txt("lk")), "링크가 만료됐어요. PC의 QR을 다시 찍어 주세요", why);
    assert.ok(Date.now() - s < 5500, why + " 안내가 5초를 넘김");
  }
  assert.deepEqual(csp, [], "CSP 위반: " + csp.join(" | "));
  assert.deepEqual(errs, [], "페이지 예외: " + errs.join(" | "));
  console.log("ui OK");
  done(0);
} catch (e) { console.error("ui FAIL", e); done(1); }
