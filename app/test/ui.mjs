// PC↔폰 UI 흐름 (크롬 헤드리스 CDP). wrangler dev 필요: BASE=http://127.0.0.1:8799 node test/ui.mjs
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";
import assert from "node:assert/strict";

const BASE = process.env.BASE || "http://127.0.0.1:8799";
const dir = dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Avoid inheriting earlier runs' saved decks, AI notes or paired phones.
const profile = mkdtempSync(join(tmpdir(), "cue-ui-"));
const chrome = spawn(process.env.CHROME || (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome"),
  ["--headless=new", "--accept-lang=ko", "--disable-features=LocalNetworkAccessChecks", /* #97: https 흉내 덱이 http://127.0.0.1의 embed.js를 불러오게 */ "--remote-debugging-port=9334", "--user-data-dir=" + profile,
    "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "about:blank"], { stdio: "ignore" });
const done = (code) => {
  chrome.once("exit", async () => {
    // Chrome 하위 프로세스가 뒤늦게 파일을 만들면 디렉터리 목록부터 다시 읽는다.
    for (let retry = 0; ; retry++) {
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); break; }
      catch (e) {
        if (e.code !== "ENOTEMPTY" || retry === 3) throw e;
        await sleep(250 * (retry + 1));
      }
    }
    process.exit(code);
  });
  chrome.kill();
};
const csp = []; // CSP 위반 콘솔 메시지
const errs = []; // 페이지 예외
const SHOT = process.env.SHOT; // 지정하면 화면 캡처를 이 폴더에 저장
const logs = [];
async function conn(wsUrl, on) {
  const ws = new WebSocket(wsUrl), pend = new Map(); let id = 0;
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data); pend.get(m.id)?.(m); on?.(m);
    const txt = m.method === "Log.entryAdded" ? m.params.entry.text : m.method === "Runtime.consoleAPICalled" ? m.params.args.map((a) => a.value).join(" ") : "";
    if (txt.includes("Content Security Policy")) csp.push(txt);
    if (txt) logs.push(txt.slice(0, 200)), logs.length > 40 && logs.shift(); // 실패 진단용 최근 로그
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
  // 크롬 디버그 포트가 열릴 때까지 기다린다(CI에서 2초 고정 대기로는 가끔 늦음)
  for (let i = 0; ; i++) { try { await fetch("http://127.0.0.1:9334/json/version"); break; } catch (e) { if (i > 100) throw e; await sleep(200); } }
  const tab = async (url) => (await (await fetch("http://127.0.0.1:9334/json/new?" + url, { method: "PUT" })).json()).webSocketDebuggerUrl;
  const closeTab = (c) => fetch("http://127.0.0.1:9334/json/close/" + c.wsUrl.split("/").pop()); // 탭을 닫아야 ws 종료가 서버에 전해짐(about:blank 이동은 연결이 남음)
  const phone = async (url, fresh = true) => { // 390x844 폰 탭. /json/new는 리다이렉트 시 # 부분을 잃으므로 navigate 사용
    const wsUrl = await tab("about:blank"), p = { ...(await conn(wsUrl)), wsUrl };
    await p.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await p.send("Page.enable");
    if (fresh) { // 다른 폰: 같은 브라우저 프로필이라 localStorage의 세션 키(방 id 이름)를 지움
      await p.send("Page.navigate", { url: BASE + "/assets/favicon.svg" });
      await p.waitFor("location.pathname.endsWith('favicon.svg')");
      await p.ev("for (const k of Object.keys(localStorage)) if (/^[0-9a-f]{16}$/.test(k)) localStorage.removeItem(k)");
    }
    if (url) await p.send("Page.navigate", { url });
    return p;
  };
  const txt = (id) => `document.getElementById('${id}').textContent`;
  const pcUrl = await tab(BASE + "/index.html"), pc = { ...(await conn(pcUrl)), wsUrl: pcUrl };
  await pc.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await pc.send("Page.enable"); await pc.send("DOM.enable");
  await pc.waitFor("!!document.getElementById('file').onchange"); // 모듈 스크립트 로드 후여야 change를 받음
  // #25 첫 화면: 설명·3단계 글자, 어떻게? 링크, 방 만들기 버튼 없음
  assert.ok(await pc.ev("document.body.innerText.includes('자료를 열고 QR을 찍으면 폰이 리모컨이 돼요.')"));
  assert.ok(await pc.ev("[...document.querySelectorAll('a')].some((a) => a.textContent === '자세히' && a.href.endsWith('SECURITY.md'))"));
  assert.equal(await pc.ev("!!document.getElementById('make')"), false);
  // 언어 전환 버튼: 새로고침 없이 html lang과 문구가 바뀌고, 다시 눌러 한국어로 되돌린다
  assert.equal(await pc.ev("document.getElementById('lang').textContent"), "English");
  await pc.ev("document.getElementById('lang').click()");
  assert.ok(await pc.ev("document.documentElement.lang === 'en' && document.querySelector('h1').textContent === 'Open a presentation' && localStorage.lang === 'en' && [...document.querySelectorAll('a')].some((a) => a.href === 'https://guide.cue-present.workers.dev/en/#how')")); // 영어면 영문 안내로
  await pc.ev("document.getElementById('lang').click()");
  assert.ok(await pc.ev("document.documentElement.lang === 'ko' && document.querySelector('h1').textContent === '발표 자료 열기'"));
  await pc.shot("app-pc-empty.png");
  const { root } = await pc.send("DOM.getDocument");
  const { nodeId } = await pc.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#file" });
  // #24 PDF 아닌 파일: 화면 가운데 오류 문구
  await pc.send("DOM.setFileInputFiles", { nodeId, files: [join(dir, "make-fixtures.py")] });
  await pc.waitFor("document.getElementById('msg').style.display === 'block'");
  assert.equal(await pc.ev(txt("msg")), "PDF, PPTX, .cue, 이미지(PNG·JPG·WebP)만 열 수 있어요. KEY·ODP·HWP 같은 다른 형식은 PDF로 내보내서 올려 주세요");
  assert.ok(await pc.ev("document.body.innerText.includes('PPT는 PDF로 내보내면 돼요') && [...document.querySelectorAll('a')].some((a) => a.href === 'https://guide.cue-present.workers.dev/#how')")); // #38
  // #21 PDF를 열면 QR이 바로 뜸(방 만들기 버튼 없음), 300px 이상, 툴바는 폰이 붙기 전 숨지 않음
  await pc.send("DOM.setFileInputFiles", { nodeId, files: [join(dir, "fixtures/notes-page.pdf")] });
  await pc.waitFor("document.getElementById('info').textContent.trim() === '1 / 2'");
  await pc.waitFor("document.getElementById('qr').style.display === 'block'");
  assert.ok((await pc.ev("document.getElementById('qrimg').getBoundingClientRect().width")) >= 300);
  assert.equal(await pc.ev("document.getElementById('msg').style.display"), "none");
  const url = await pc.ev("document.getElementById('copy').dataset.url");
  assert.match(url, /remote\.html#room=[0-9a-f]{16}&t=[0-9a-f]{32}&exp=\d+&lang=ko$/);
  assert.ok(await pc.ev("document.getElementById('qr').textContent.includes('4시간 뒤 자동 만료')"));
  await sleep(3500); // 시간 기반: 바 자동 숨김(3초)이 지나도 QR이 떠 있으면 숨지 않는지 확인
  assert.equal(await pc.ev("getComputedStyle(document.getElementById('bar')).opacity"), "1");
  await pc.shot("app-pc-qr.png");
  // #46 Esc로 QR 카드 닫힘(방은 그대로라 다시 연다)
  await pc.ev("dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))");
  assert.equal(await pc.ev("document.getElementById('qr').style.display"), "none");
  await pc.ev("document.getElementById('qr').style.display = 'block'");

  // #22 폰이 붙으면 양쪽에 연결됨 표시, QR은 닫힘
  const ph = await phone(url);
  await ph.waitFor("document.getElementById('st').textContent === '1 / 2'");
  await ph.waitFor("document.getElementById('cs').textContent === '연결됨'");
  await pc.waitFor("document.getElementById('peers').textContent === '폰 연결됨' && document.getElementById('qr').style.display === 'none'");
  assert.equal(await pc.ev("document.getElementById('peer').className"), "on");
  assert.ok(await pc.ev("document.getElementById('toast').textContent.includes(/Mac/.test(navigator.platform) ? '전체화면은 ⌃⌘F' : '전체화면은 F11')")); // #44, #90 맥은 맞는 단축키
  await pc.send("Emulation.setDeviceMetricsOverride", { width: 900, height: 700, deviceScaleFactor: 1, mobile: false }); // #90 좁은 창에도 전체화면 버튼(아이콘)
  assert.ok(await pc.ev("(() => { const b = document.getElementById('full'), r = b.getBoundingClientRect(); return r.width >= 36 && r.height >= 36 && b.getAttribute('aria-label') === '전체화면' && getComputedStyle(b.querySelector('svg')).display === 'block'; })()"));
  await pc.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  // #46 대문자 B(Caps Lock)로도 블랙아웃, 검은 화면은 툴바 아래
  await pc.ev("dispatchEvent(new KeyboardEvent('keydown', { key: 'B', code: 'KeyB' }))");
  assert.equal(await pc.ev("document.getElementById('black').style.display"), "block");
  assert.ok(+(await pc.ev("getComputedStyle(document.getElementById('black')).zIndex")) < +(await pc.ev("getComputedStyle(document.getElementById('bar')).zIndex")));
  await pc.ev("dispatchEvent(new KeyboardEvent('keydown', { key: 'B', code: 'KeyB' }))");
  assert.equal(await pc.ev("document.getElementById('qrbtn').closest('[hidden]') === null"), true);
  await ph.waitFor("document.getElementById('notes').textContent === 'Note A1\\nNote A2' && !document.getElementById('thumb').hidden");
  await ph.shot("app-phone-connected.png");

  await ph.ev("document.getElementById('next').click()");
  await pc.waitFor("document.getElementById('info').textContent.trim() === '2 / 2'");
  await ph.waitFor("document.getElementById('notes').textContent === 'Note B1' && document.getElementById('thumb').hidden");
  // #24 마지막 장: 표시 + 흐림, 다시 눌러도 오류 없음
  await ph.waitFor("document.getElementById('end').textContent === '마지막 장' && document.getElementById('next').getAttribute('aria-disabled') === 'true'");
  assert.equal(await ph.ev(txt("next")), "마지막 장"); // 글자로도 표시(흐림 아님)
  await ph.ev("document.getElementById('next').click()");
  await sleep(500); // 시간 기반: 마지막 장에서 다음을 눌러도 PC가 넘어가지 않음(일어나지 않는 일은 기다릴 조건이 없음)
  assert.equal(await pc.ev("document.getElementById('info').textContent.trim()"), "2 / 2");
  await ph.ev("document.getElementById('md').showModal()"); await ph.ev("(() => { const d = document.getElementById('md'), r = d.getBoundingClientRect(); d.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 1, clientY: r.top - 5 })); })()"); assert.equal(await ph.ev("document.getElementById('md').open"), false); // 바깥 탭으로 닫힘
  // #73 폰 AI 대본: 테스트 서버엔 AI 설정이 없어 더보기의 버튼이 숨고, 그래도 요청이 가면 PC가 off로 답해 폰에 문구가 뜸
  assert.equal(await ph.ev("document.getElementById('aib').hidden"), true, "폰 AI 버튼은 설정 없을 때 숨김");
  await ph.ev("document.getElementById('aid').showModal(); document.getElementById('aiy').click()");
  await ph.waitFor("document.getElementById('aist').textContent === tr('aiOff') && !document.getElementById('aist').classList.contains('busy')");
  await ph.ev("document.getElementById('aid').close()");
  // 블랙아웃: PC 검정 + 폰 띠
  await ph.ev("document.getElementById('black').click()");
  await pc.waitFor("document.getElementById('black').style.display === 'block'");
  await ph.waitFor("document.getElementById('black').className === 'on' && getComputedStyle(document.getElementById('bandk')).display === 'block'");
  await ph.ev("document.getElementById('black').click()");
  await pc.waitFor("document.getElementById('black').style.display === 'none'");

  const roomId = url.match(/room=([0-9a-f]+)/)[1];
  const key = await ph.ev(`localStorage[${JSON.stringify(roomId)}]`); // 다른 폰(새 탭)이 열리며 지우기 전에 읽어 둠
  // #23 4003: 두 번째 폰은 잠김 + 안내
  const p2 = await phone(url);
  await p2.waitFor("!document.getElementById('lk').hidden");
  assert.equal(await p2.ev(txt("lk")), "이미 연결된 폰이 있어요(같은 폰이면 예전 창에서 쓰세요). 바꾸려면 발표 PC에서 'QR 다시 보기'를 누르세요");
  assert.ok(await p2.ev("['prev','next','black'].every((k) => document.getElementById(k).disabled)"));
  await p2.shot("app-phone-locked.png");

  // #22 폰이 떠나면: 3초 안에 PC 표시가 회색으로, 같은 세션 키로 다시 붙으면 초록
  const withKey = async () => { // 같은 세션 키를 가진 새 폰 탭
    const p = await phone(BASE + "/assets/favicon.svg");
    await p.ev(`localStorage[${JSON.stringify(roomId)}] = ${JSON.stringify(key)}`);
    await p.send("Page.navigate", { url });
    return p;
  };
  const t0 = Date.now(); await closeTab(ph);
  await pc.waitFor("document.getElementById('peers').textContent === '폰 연결 안 됨'", 4000);
  assert.ok(Date.now() - t0 < 4000);
  assert.ok(await pc.ev("document.getElementById('toast').textContent.includes('리모컨이 끊겼어요. 방향키로 넘기세요')"));
  const ph2 = await withKey();
  await pc.waitFor("document.getElementById('peers').textContent === '폰 연결됨'");
  assert.equal(await pc.ev("document.getElementById('toast').style.display"), "none"); // #90 재연결은 청중 화면에 안내를 띄우지 않고 끊김 알림만 치움
  await ph2.waitFor("document.getElementById('cs').textContent === '연결됨'");

  // #23 4009 replaced: 같은 폰이 QR을 다시 찍어 새 탭으로 열면(#85 세션 키는 localStorage) 4003 없이 붙고 이전 탭 잠김
  const p3 = await phone(undefined, false);
  await p3.send("Page.addScriptToEvaluateOnNewDocument", { source: "{ const W = WebSocket; window.WebSocket = function (u) { return (window.lastWs = new W(u)); }; }" });
  await p3.send("Page.navigate", { url });
  await p3.waitFor("document.getElementById('cs').textContent === '연결됨'");
  await ph2.waitFor("!document.getElementById('lk').hidden");
  assert.equal(await ph2.ev(txt("lk")), "이 폰이 다른 탭에서 다시 연결됐어요");
  assert.ok(await pc.ev("document.getElementById('peers').textContent === '폰 연결됨'")); // 대체는 끊김으로 보이지 않음
  // #85 네트워크가 끊겨도 멈추지 않고 재시도(만료 안내 없음), '지금 다시 연결'로 바로 붙음
  await p3.ev("window.RW = window.WebSocket; window.RF = window.fetch; window.WebSocket = function () { const o = { readyState: 3, close() {}, send() {} }; setTimeout(() => o.onclose?.({ code: 1006 }), 10); return o; }; window.fetch = () => Promise.reject(new TypeError('offline')); window.lastWs.close()");
  await p3.waitFor("getComputedStyle(document.getElementById('bandw')).display === 'block' && document.getElementById('cs').textContent === '재연결 중'");
  await sleep(3500); // 1·2초 간격 재시도가 모두 실패해도
  assert.ok(await p3.ev("document.getElementById('lk').hidden && document.getElementById('rc').getBoundingClientRect().height >= 44"));
  await p3.ev("window.WebSocket = window.RW; window.fetch = window.RF; document.getElementById('rc').click()");
  await p3.waitFor("document.getElementById('cs').textContent === '연결됨' && getComputedStyle(document.getElementById('bandw')).display === 'none'");
  // #45 QR 다시 보기를 열어도 지금 폰은 유지, 닫으면 아무 일 없음
  await pc.ev("document.getElementById('qrbtn').click()");
  assert.equal(await pc.ev(txt("qrt")), "새 폰으로 찍기");
  assert.equal(await pc.ev(txt("qrclose")), "닫기(지금 폰 유지)");
  await sleep(500); // 시간 기반: QR 다시 보기만으로는 지금 폰이 잠기지 않음
  assert.equal(await p3.ev("document.getElementById('lk').hidden"), true);
  assert.equal(await pc.ev("document.getElementById('qr').style.display"), "block");
  await pc.ev("document.getElementById('qrclose').click()");
  assert.equal(await pc.ev("document.getElementById('qr').style.display"), "none");
  await sleep(300); // 시간 기반: 닫아도 지금 폰이 잠기지 않음
  assert.equal(await p3.ev("document.getElementById('lk').hidden"), true);
  // #23 4009 repair: 다시 열고 새 폰이 찍으면 그때 연결된 폰 잠김 + PC 패널 닫힘 + 안내
  await pc.ev("document.getElementById('qrbtn').click()");
  await sleep(300); // 시간 기반: 다시 열어도 새 폰이 찍기 전엔 잠기지 않음
  assert.equal(await p3.ev("document.getElementById('lk').hidden"), true);
  // #100 예전 QR 주소는 거부, 새 QR(1회용 h)은 PC가 허용해야 교체. 거부하면 기존 폰 유지
  const old = await phone(url);
  await old.waitFor("!document.getElementById('lk').hidden");
  assert.ok((await old.ev(txt("lk"))).startsWith("이미 연결된 폰이 있어요"));
  const newUrl = () => pc.ev("document.getElementById('copy').dataset.url");
  await pc.waitFor("document.getElementById('copy').dataset.url.includes('&h=')");
  const p5 = await phone(await newUrl());
  await p5.waitFor(`${txt("lk")}.startsWith('PC에서 허용을 기다리는 중이에요')`);
  await pc.waitFor("document.getElementById('ad').open");
  assert.equal(await pc.ev(txt("adt")), "새 폰이 연결하려 해요");
  await pc.ev("document.getElementById('adn').click()");
  await p5.waitFor(`${txt("lk")}.startsWith('PC에서 연결을 허용하지 않았어요')`);
  assert.equal(await p3.ev("document.getElementById('lk').hidden"), true);
  const p4 = await phone(await newUrl()); // 쓴 h는 바로 새 h로 바뀌어 QR이 다시 그려짐
  await p4.waitFor(`${txt("lk")}.startsWith('PC에서 허용을 기다리는 중이에요')`);
  await pc.waitFor("document.getElementById('ad').open");
  await pc.ev("document.getElementById('ady').click()");
  await p3.waitFor("!document.getElementById('lk').hidden");
  assert.equal(await p3.ev(txt("lk")), "발표자가 새 폰으로 바꿨어요");
  await pc.waitFor("document.getElementById('qr').style.display === 'none' && document.getElementById('toast').textContent.includes('새 폰 연결됨')");
  // #23 PC 사라짐: 새 폰이 붙은 뒤 PC가 떠나면 잠김, 눌러도 메시지 안 나감
  await p4.waitFor("document.getElementById('cs').textContent === '연결됨'");
  await p4.ev("window.sent = 0; const o = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { if (d !== 'ping') window.sent++; return o.call(this, d); }");
  await closeTab(pc);
  await p4.waitFor("!document.getElementById('lk').hidden");
  assert.ok((await p4.ev(txt("lk"))).startsWith("PC 화면이 닫혔거나 인터넷이 끊겼어요."));
  assert.equal(await p4.ev("document.getElementById('next').textContent + document.getElementById('prev').textContent"), "연결 대기연결 대기");
  await p4.ev("for (const k of ['next', 'prev', 'black']) { document.getElementById(k).disabled = false; document.getElementById(k).click(); }"); // 비활성이 풀려도 핸들러가 막아야 함
  assert.equal(await p4.ev("window.sent"), 0);
  // #23 만료·잘못된 토큰: 5초 안에 안내
  for (const [bad, why] of [[url.replace(/exp=\d+/, "exp=1"), "만료"], [url.replace(/&t=[0-9a-f]{32}/, "&t=" + "0".repeat(32)), "잘못된 토큰"]]) {
    const s = Date.now(), p = await phone(bad);
    await p.waitFor("!document.getElementById('lk').hidden", 5000);
    assert.equal(await p.ev(txt("lk")), "링크가 만료됐어요. PC의 QR을 다시 찍어 주세요", why);
    assert.ok(Date.now() - s < 5500, why + " 안내가 5초를 넘김");
  }

  // ===== 기능 완성 1차: #30 노트 확인, #33 목록, #34 자동 스크롤, MVP 점검, #29 리허설, #27 끝내기
  const pc2Url = await tab(BASE + "/index.html"), pc2 = { ...(await conn(pc2Url)), wsUrl: pc2Url };
  await pc2.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await pc2.send("Page.enable"); await pc2.send("DOM.enable");
  await pc2.waitFor("!!document.getElementById('file').onchange");
  const input2 = (await pc2.send("DOM.querySelector", { nodeId: (await pc2.send("DOM.getDocument")).root.nodeId, selector: "#file" })).nodeId;
  const pick = (...f) => pc2.send("DOM.setFileInputFiles", { nodeId: input2, files: f.map((x) => join(dir, x)) });
  const dlg = (id) => `document.getElementById('${id}').open`;
  // #30 노트 확인: 장 수가 다르면(PDF 3장, PPTX 2장) 경고
  await pick("fixtures/ai3.pdf", "fixtures/notes.pptx"); // AI 대본 근거가 되게 장마다 글자 10자 이상(#95)
  await pc2.waitFor("document.getElementById('info').textContent.trim() === '1 / 3'");
  await pc2.ev("document.getElementById('nc').click()");
  await pc2.waitFor("!document.getElementById('ndw').hidden");
  assert.ok((await pc2.ev(txt("ndw"))).includes("노트는 2장, 발표는 3장"));
  assert.equal(await pc2.ev("document.querySelectorAll('#ndl li').length"), 3);
  await pc2.shot("feat1-pc-notes-warn.png");
  // AI 대본: 테스트 서버는 설정이 없어 버튼이 숨음. POST /script를 흉내 내 노트 없는 3장만 AI 대본으로 채우는지 확인
  assert.equal(await pc2.ev("document.getElementById('ai').hidden"), true);
  await pc2.waitFor("document.getElementById('qr').style.display === 'block'");
  // 가짜 /script: 요청 본문을 window.aiReq에 쌓고, window.aiOnly(장 번호 목록)가 있으면 그 장만 대본을 돌려줌
  await pc2.ev(`(() => { const f = window.fetch; window.aiReq = []; window.fetch = (u, o) => { if (u !== '/script' || o?.method !== 'POST') return f(u, o); const b = JSON.parse(o.body); window.aiReq.push(b); return Promise.resolve(new Response(JSON.stringify({ scripts: b.slides.filter((x) => !window.aiOnly || window.aiOnly.includes(x.n)).map((x) => ({ n: x.n, script: 'AI 대본 ' + x.n })) }))); }; document.getElementById('ai').hidden = false; document.getElementById('ai').click(); })()`);
  assert.equal(await pc2.ev("document.getElementById('aiw').hidden"), false, "AI 전송 안내가 먼저 보여야 함");
  await pc2.ev("document.getElementById('ai').click()");
  await pc2.waitFor("document.getElementById('ais').textContent.includes('1장에')");
  assert.deepEqual(await pc2.ev("[window.aiReq.length, window.aiReq[0].total, window.aiReq[0].ctx.length, window.aiReq[0].slides.map((x) => x.n).join()]"), [1, 3, 0, "1,2,3"]);
  // #82 노트 없는 3장만 고칠 수 있는 칸, 지금 장(1장)은 aria-current
  assert.equal(await pc2.ev("document.querySelectorAll('#ndl textarea').length"), 1);
  assert.equal(await pc2.ev("document.getElementById('ain3').value"), "AI 대본 3");
  assert.ok(!(await pc2.ev(txt("ndl"))).includes("AI 대본 1"));
  assert.equal(await pc2.ev("document.querySelector('#ndl li[aria-current]') === document.querySelector('#ndl li')"), true);
  // 고치면 저장되고, 3장으로 가면 폰에 보내는 노트에 고친 대본
  await pc2.ev("(() => { const t = document.getElementById('ain3'); t.value = '고친 대본 3'; t.dispatchEvent(new Event('input')); })()");
  assert.ok(await pc2.ev("Object.keys(localStorage).some((k) => k.startsWith('cue-ai-') && localStorage[k].includes('고친 대본 3'))"));
  await pc2.ev("document.querySelector('#nd [data-close]').click()");
  await pc2.ev("{ window.notes = []; const o = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { if (typeof d === 'string' && d.startsWith('{\"t\":\"state\"')) window.notes.push(JSON.parse(d).notes); return o.call(this, d); }; }");
  await pc2.ev("dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }))");
  await pc2.waitFor("window.notes.at(-1) === '[AI 초안] 고친 대본 3'");
  await pc2.ev("document.getElementById('nc').click()");
  await pc2.waitFor("!!document.getElementById('ain3')");
  await pc2.ev("(() => { const t = document.getElementById('ain3'); t.value = '바로 반영'; t.dispatchEvent(new Event('input')); })()");
  await pc2.waitFor("window.notes.at(-1) === '[AI 초안] 바로 반영'");
  await pc2.shot("ai82-pc-edit.png");
  // 장 하나 다시 만들기: slides 1장 + 앞뒤 2장씩 ctx(덱 안쪽만)
  await pc2.ev("document.getElementById('aio3').click()");
  await pc2.waitFor("document.getElementById('ais').textContent === '3장 대본을 다시 만들었어요.'");
  assert.deepEqual(await pc2.ev("(() => { const b = window.aiReq.at(-1); return [b.total, b.slides.map((x) => x.n).join(), b.ctx.map((x) => x.n).join(), b.ctx.every((x) => typeof x.text === 'string' && x.text.length <= 300)]; })()"), [3, "3", "2,1", true]);
  assert.equal(await pc2.ev("document.getElementById('ain3').value"), "AI 대본 3");
  // 내보내기: 장 번호 붙은 대본(노트가 있으면 노트) 복사·텍스트 파일
  await pc2.ev("navigator.clipboard.writeText = async (t) => { window.clip = t; }; document.getElementById('aicp').click()");
  await pc2.waitFor("document.getElementById('aicp').textContent === '복사됨'");
  const clip = await pc2.ev("window.clip");
  assert.ok(clip.startsWith("1장\n") && clip.includes("\n\n3장\nAI 대본 3") && !clip.includes("[AI 초안]"), clip);
  await pc2.ev("window.dl = null; window.oc = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { window.dl = this.download; }; document.getElementById('aitx').click()");
  assert.equal(await pc2.ev("HTMLAnchorElement.prototype.click = window.oc; window.dl"), "cue-대본.txt");
  await pc2.ev("document.querySelector('#nd [data-close]').click()");
  // 같은 PDF를 다시 열면(노트 없이) 저장된 대본이 돌아옴
  await pick("fixtures/ai3.pdf");
  await pc2.waitFor("document.getElementById('info').textContent.trim() === '1 / 3'");
  await pc2.ev("document.getElementById('nc').click()");
  await pc2.waitFor("document.querySelectorAll('#ndl textarea').length === 3");
  assert.equal(await pc2.ev("document.getElementById('ain3').value"), "AI 대본 3");
  assert.equal(await pc2.ev("document.getElementById('aiq').hidden"), false);
  // 지우기는 두 번 눌러야
  await pc2.ev("document.getElementById('aiclr').click()");
  assert.equal(await pc2.ev(txt("aiclr")), "한 번 더 누르면 지워져요");
  await pc2.ev("document.getElementById('aiclr').click()");
  await pc2.waitFor("document.querySelectorAll('#ndl textarea').length === 0 && document.getElementById('aiw').hidden");
  assert.ok(await pc2.ev("!Object.keys(localStorage).some((k) => k.startsWith('cue-ai-'))"));
  // 일부만 실패: 'N장은 만들지 못했어요' + 그 장들만 다시 만들기
  await pc2.ev("window.aiOnly = [1, 2]; document.getElementById('ai').click()");
  await pc2.ev("document.getElementById('ai').click()");
  await pc2.waitFor("document.getElementById('ais').textContent === '2장에 AI 대본을 넣었어요. 1장은 만들지 못했어요.'");
  assert.equal(await pc2.ev("!document.getElementById('aire').hidden && document.getElementById('aire').textContent"), "못 만든 1장 다시 만들기");
  await pc2.shot("ai82-pc-partial.png");
  await pc2.ev("window.aiOnly = null; document.getElementById('aire').click()");
  await pc2.waitFor("document.getElementById('ais').textContent === '3장 대본을 다시 만들었어요.' && document.getElementById('aire').hidden");
  assert.equal(await pc2.ev("window.aiReq.at(-1).slides.map((x) => x.n).join()"), "3");
  await pc2.ev("document.querySelector('#nd [data-close]').click()");
  // #95 글자가 거의 없는 장은 AI에 보내지 않고 비워 두고 안내. 그 장만 다시 만들면 '글자 없음'
  await pick("fixtures/blank.pdf");
  await pc2.waitFor("document.getElementById('info').textContent.trim() === '1 / 2'");
  await pc2.ev("document.getElementById('nc').click()");
  await pc2.waitFor("document.getElementById('nd').open");
  await pc2.ev("{ const b = document.getElementById('ai'); if (document.getElementById('aiw').hidden) b.click(); b.click(); }");
  await pc2.waitFor("document.getElementById('ais').textContent === '1장에 AI 대본을 넣었어요. 노트가 있던 장은 그대로예요. 1장은 글자를 읽지 못해 비워 뒀어요.'", 60000);
  assert.equal(await pc2.ev("window.aiReq.at(-1).slides.map((x) => x.n).join()"), "1");
  assert.equal(await pc2.ev("document.getElementById('aire').hidden"), true, "비운 장은 '못 만든 장 다시 만들기' 대상이 아님");
  const nReq = await pc2.ev("window.aiReq.length");
  await pc2.ev("document.getElementById('aio2').click()");
  await pc2.waitFor("document.getElementById('ais').textContent.startsWith('슬라이드에 글자가 없어')", 60000);
  assert.equal(await pc2.ev("window.aiReq.length"), nReq, "근거 없는 장만이면 요청하지 않음");
  await pc2.ev("document.querySelector('#nd [data-close]').click()");
  // #95 같은 PDF에 PPTX를 함께 고르면 PDF에 없는 2장 글자를 PPTX 슬라이드(도형)에서 가져와 보냄
  await pc2.ev("document.getElementById('info').textContent = ''"); // 같은 PDF라 다시 그려질 때까지(show가 PPTX를 받은 뒤 씀)
  await pick("fixtures/blank.pdf", "fixtures/shapes.pptx");
  // 같은 PDF라 옛 문서가 (창 크기 변화 등으로) 다시 그려져도 info가 '1 / 2'가 됨 → PPTX가 실제로 붙었는지까지 확인(간헐 실패)
  await pc2.waitFor("import('/state.js').then(({ doc }) => !!doc.pptx && document.getElementById('info').textContent.trim() === '1 / 2' && document.getElementById('qr').style.display === 'block')");
  await pc2.ev("document.getElementById('nc').click()");
  await pc2.waitFor("document.getElementById('nd').open && !!document.getElementById('aio2')");
  // 상태 글은 끝난 뒤 목록 새로 고침 등으로 곧 바뀔 수 있어 바뀐 글을 모두 기록해 확인(간헐 실패)
  await pc2.ev("{ window.aisLog = []; const s = document.getElementById('ais'); new MutationObserver(() => window.aisLog.push(s.textContent)).observe(s, { childList: true, characterData: true, subtree: true }); document.getElementById('aio2').click(); }");
  await pc2.waitFor("window.aisLog.includes('2장 대본을 다시 만들었어요.')", 60000).catch(async (e) => { console.error("ais log", await pc2.ev("JSON.stringify(window.aisLog.slice(-8))")); throw e; });
  assert.deepEqual(await pc2.ev("window.aiReq.at(-1).slides"), [{ n: 2, text: "Sorting rules inside a shape", note: "" }]);
  await pc2.ev("document.querySelector('#nd [data-close]').click()");
  // #95 PDF만 있고 글자가 그림 속에만 있으면 브라우저 안 OCR(자체 호스팅 Tesseract.js)로 읽어 보냄. 진행률은 '글자 읽는 중 a/b'
  await pc2.ev("document.getElementById('info').textContent = ''"); // 앞 PDF도 2장이라 새 PDF가 열릴 때까지
  await pick("fixtures/ocr.pdf");
  await pc2.waitFor("document.getElementById('info').textContent.trim() === '1 / 2' && document.getElementById('qr').style.display === 'block' && !document.getElementById('npm').checked");
  await pc2.ev("document.getElementById('nc').click()");
  await pc2.waitFor("document.getElementById('nd').open");
  await pc2.ev("{ window.seen = new Set(); const s = document.getElementById('ais'); new MutationObserver((rs) => { for (const r of rs) for (const n of [...r.addedNodes, r.target]) if (n.nodeType === 3 || n === s) window.seen.add((n.textContent || '').replace(/ \\(.*$/, '')); }).observe(s, { childList: true, characterData: true, subtree: true }); /* 한 번에 여러 번 바뀌어도 중간 글을 놓치지 않게 기록마다 읽음 */ const b = document.getElementById('ai'); if (document.getElementById('aiw').hidden) b.click(); b.click(); }");
  await pc2.waitFor("document.getElementById('ais').textContent.startsWith('2장에 AI 대본을 넣었어요.')", 180000); // CI 러너에서 OCR 엔진(약 6MB)을 처음 받는 시간 포함
  assert.ok(await pc2.ev("window.seen.has('글자 읽는 중 1/2') && window.seen.has('글자 읽는 중 2/2')"), "OCR 진행률 " + (await pc2.ev("JSON.stringify([...window.seen])")));
  const ocrSent = await pc2.ev("window.aiReq.at(-1).slides.map((x) => x.text)");
  assert.ok(ocrSent[0].includes("분리수거") && ocrSent[1].includes("Sorting"), "OCR 글자 " + ocrSent.map((t) => t.length).join()); // 내용 대신 길이만 남김
  await pc2.ev("document.querySelector('#nd [data-close]').click()");
  // #110 장 구분 없는 대본 파일: 경고 알림의 버튼 → 노트 확인 창에서 동의 후 AI 매칭(가짜 /script). 원문 문단을 그대로 장별로 잇고, 경계 버튼으로 옮김
  const sd = mkdtempSync(join(tmpdir(), "cue-script-"));
  writeFileSync(join(sd, "script.txt"), "첫째 문단\n\n둘째 문단\n둘째 줄\n\n셋째 문단\n\n넷째 문단\n");
  await pc2.ev(`(() => { const f = window.fetch; window.fetch = (u, o) => { const b = u === '/script' && o?.method === 'POST' && JSON.parse(o.body); if (b?.mode !== 'match') return f(u, o); window.mReq = b; return Promise.resolve(Response.json({ starts: [1, 2, 4], fallback: false })); }; for (const k of Object.keys(localStorage)) if (k.startsWith('cue-ai-')) localStorage.removeItem(k); })()`); // 앞 테스트의 같은 PDF AI 대본은 지움
  await pc2.ev("document.getElementById('info').textContent = ''");
  await pick("fixtures/ai3.pdf", relative(dir, join(sd, "script.txt")));
  await pc2.waitFor("document.getElementById('info').textContent.trim() === '1 / 3' && document.getElementById('qr').style.display === 'block'");
  await pc2.waitFor("document.getElementById('toast').textContent.includes('AI로 장에 맞춰 나눌까요?') && !!document.querySelector('#toast button')"); // 알림은 문서가 열린 뒤 붙어 느린 러너에선 한 박자 늦음
  await pc2.ev("document.querySelector('#toast button').click()");
  await pc2.waitFor(`${dlg("nd")} && !document.getElementById('aim').hidden && document.activeElement?.id === 'aim'`);
  assert.ok((await pc2.ev(txt("ndw"))).includes("노트는 1장, 발표는 3장") && (await pc2.ev(txt("ndw"))).includes("AI로 장에 맞춰 나눌까요?"));
  await pc2.ev("document.getElementById('aim').click()");
  assert.equal(await pc2.ev("document.getElementById('mwo').hidden"), false, "대본 원문 전송 안내가 먼저 보여야 함");
  assert.equal(await pc2.ev("window.mReq"), undefined);
  await pc2.ev("document.getElementById('aim').click()");
  await pc2.waitFor("document.getElementById('mws').textContent === '대본을 3장에 맞춰 나눴어요. 각 장의 버튼으로 경계를 옮길 수 있어요.' && document.querySelectorAll('#ndl li').length === 3");
  assert.deepEqual(await pc2.ev("window.mReq.paras"), ["첫째 문단", "둘째 문단\n둘째 줄", "셋째 문단", "넷째 문단"]);
  assert.equal(await pc2.ev("window.mReq.slides.length"), 3);
  const lis = () => pc2.ev("[...document.querySelectorAll('#ndl li')].map((l) => l.firstChild.textContent)");
  assert.deepEqual(await lis(), ["1장: 첫째 문단", "2장: 둘째 문단\n둘째 줄\n\n셋째 문단", "3장: 넷째 문단"]);
  assert.equal(await pc2.ev("document.getElementById('aim').hidden && document.getElementById('ndw').hidden"), true, "장 수가 맞으면 제안·경고가 사라짐");
  await pc2.ev("document.getElementById('mvt3').click()"); // 2장 끝 문단을 3장으로
  await pc2.waitFor("document.querySelectorAll('#ndl li')[2]?.firstChild.textContent === '3장: 셋째 문단\\n\\n넷째 문단'");
  assert.equal(await pc2.ev("document.activeElement?.id"), "mvt3");
  await pc2.ev("document.getElementById('mvs2').click()"); // 2장 첫 문단을 1장으로: 2장이 비어 '보내기'는 꺼짐
  await pc2.waitFor("document.querySelectorAll('#ndl li')[1]?.firstChild.textContent === '2장: 노트 없음'");
  assert.deepEqual(await lis(), ["1장: 첫째 문단\n\n둘째 문단\n둘째 줄", "2장: 노트 없음", "3장: 셋째 문단\n\n넷째 문단"]);
  assert.equal(await pc2.ev("document.getElementById('mvs2').disabled && document.activeElement?.id === 'mvt2'"), true);
  await pc2.shot("feat-script-match.png");
  await pc2.ev("document.querySelector('#nd [data-close]').click()");
  await pick("fixtures/notes-page.pdf", "fixtures/notes.pptx"); // 장 수가 같으면 경고 없이 장별 노트 목록
  await pc2.waitFor("document.getElementById('npm').checked && document.getElementById('info').textContent.trim() === '1 / 2' && document.getElementById('qr').style.display === 'block'");
  await pc2.ev("document.getElementById('nc').click()");
  await pc2.waitFor("document.querySelectorAll('#ndl li').length === 2 && document.getElementById('ndl').textContent.includes('First note line 1')");
  assert.equal(await pc2.ev("document.getElementById('ndw').hidden"), true);
  assert.ok((await pc2.ev(txt("ndl"))).includes("First note line 1") && (await pc2.ev(txt("nds"))).includes("2 / 2"));
  await pc2.shot("feat1-pc-notes.png");
  await pc2.ev("document.querySelector('#nd [data-close]').click()");
  await pc2.waitFor("document.getElementById('qr').style.display === 'block'"); // 마지막 파일의 방이 준비될 때까지
  const url2 = await pc2.ev("document.getElementById('copy').dataset.url");
  const hp = await phone(url2);
  await hp.waitFor("document.getElementById('cs').textContent === '연결됨' && document.getElementById('st').textContent === '1 / 2'");
  await hp.ev("navigator.vibrate = (p) => { window.vib = p; return true; }");
  // #88 PC 키보드·클리커 키: ArrowDown/End 다음·끝, Home 처음, '.' 가리기. PC에서 넘겨도 폰 타이머가 시작
  const press = (k) => pc2.ev(`dispatchEvent(new KeyboardEvent('keydown', { key: '${k}' }))`), at = (n) => pc2.waitFor(`document.getElementById('info').textContent.trim() === '${n} / 2'`);
  await press("ArrowDown"); await at(2); await press("Home"); await at(1); await press("End"); await at(2); await press("ArrowUp"); await at(1);
  await hp.waitFor("document.getElementById('el').textContent !== '00:00'", 4000);
  await hp.send("Page.reload"); // #89 폰을 새로고침해도 경과 시간이 0으로 돌아가지 않음
  await hp.waitFor("document.getElementById('cs').textContent === '연결됨' && document.getElementById('el').textContent !== '00:00'", 3000);
  await hp.ev("navigator.vibrate = (p) => { window.vib = p; return true; }");
  await press("."); await pc2.waitFor("document.getElementById('black').style.display === 'block'"); await press("."); await pc2.waitFor("document.getElementById('black').style.display === 'none'");
  await hp.waitFor("document.getElementById('st').textContent === '1 / 2' && document.getElementById('black').className === ''");
  // 시안 B: 진행 막대 aria, 다음 장 제목(PDF 글자 중 가장 큰 첫 줄), 200% 확대에서 노트 첫 2줄
  assert.equal(await hp.ev("document.getElementById('pg').getAttribute('role')"), "progressbar");
  assert.equal(await hp.ev("document.getElementById('pg').getAttribute('aria-valuenow') + '/' + document.getElementById('pg').getAttribute('aria-valuemax')"), "1/2");
  await hp.waitFor("document.getElementById('nxt').textContent.length > 0");
  assert.ok(await hp.ev("getComputedStyle(document.getElementById('nxt')).fontWeight >= 600 && document.getElementById('nx').textContent.includes('다음 장 2 / 2')"));
  await hp.send("Emulation.setDeviceMetricsOverride", { width: 195, height: 422, deviceScaleFactor: 2, mobile: true });
  await hp.waitFor("(() => { const n = document.getElementById('notes'); return scrollY === 0 && n.getBoundingClientRect().top + 2 * parseFloat(getComputedStyle(n).lineHeight) <= document.getElementById('R').getBoundingClientRect().top; })()", 3000);
  await hp.shot("zoom200-notes.png");
  await hp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  // #33 목록: 번호 격자 -> 누르면 PC가 그 장으로
  await hp.ev("document.getElementById('list').click()");
  await hp.waitFor("document.getElementById('ld').open && document.querySelectorAll('#grid button').length === 2");
  assert.ok(await hp.ev("[...document.querySelectorAll('#grid button')].every((b) => b.getBoundingClientRect().height >= 44)"));
  await hp.waitFor("document.querySelectorAll('#grid img').length === 2 && [...document.querySelectorAll('#grid img')].every((i) => i.complete && i.naturalWidth > 0)"); // #33 썸네일이 PC에서 와서 보임
  assert.equal(await hp.ev("document.querySelector('#grid button').textContent"), "1");
  await hp.shot("feat1-phone-list.png");
  await hp.ev("[...document.querySelectorAll('#grid button')].find((b) => b.textContent === '2').click()");
  await pc2.waitFor("document.getElementById('info').textContent.trim() === '2 / 2'");
  assert.equal(await hp.ev(dlg("ld")), false);
  // #34 자동 스크롤: 켜면 내려가고, 끄면 멈추고, 장이 바뀌면 맨 위로
  await hp.waitFor("document.getElementById('st').textContent.startsWith('2 / 2')"); // 장 이동 상태가 먼저 도착해야 아래 노트 주입이 덮이지 않음
  await hp.ev("document.getElementById('notes').textContent = 'line\\n'.repeat(200); document.getElementById('as').click()");
  await hp.waitFor("document.getElementById('notes').scrollTop > 20 && document.getElementById('as').getAttribute('aria-pressed') === 'true' && !document.getElementById('sp').hidden");
  await hp.shot("feat1-phone-autoscroll.png");
  await hp.ev("document.getElementById('as').click()");
  const y = await hp.ev("document.getElementById('notes').scrollTop");
  await sleep(400); // 시간 기반: 자동 스크롤을 끈 뒤 더 내려가지 않음
  assert.equal(await hp.ev("document.getElementById('notes').scrollTop"), y);
  await hp.ev("document.getElementById('prev').click()");
  await pc2.waitFor("document.getElementById('info').textContent.trim() === '1 / 2'");
  await hp.waitFor("document.getElementById('notes').scrollTop === 0");
  // 이중 탭 막기: 같은 버튼 150ms 안에 두 번이면 1번만 전송
  await hp.ev("window.sent = 0; const o = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { if (d !== 'ping') window.sent++; return o.call(this, d); }; document.getElementById('next').click(); document.getElementById('next').click()");
  assert.equal(await hp.ev("window.sent"), 1);
  await pc2.waitFor("document.getElementById('info').textContent.trim() === '2 / 2'");
  await hp.waitFor("document.getElementById('st').textContent === '2 / 2' && document.getElementById('prev').textContent === '이전'");
  await sleep(450); // 앞선 이전 누름과 400ms 이상 띄움
  await hp.ev("document.getElementById('prev').click()");
  await pc2.waitFor("document.getElementById('info').textContent.trim() === '1 / 2'");
  await hp.waitFor("document.getElementById('st').textContent === '1 / 2'");

  // MVP: 꾹 누를 때만 대본(hold)
  await hp.ev("document.getElementById('hm').click()");
  assert.equal(await hp.ev("document.getElementById('hv').hidden"), false);
  assert.equal(await hp.ev("getComputedStyle(document.getElementById('hv')).opacity"), "1");
  await hp.shot("feat1-phone-hold.png");
  await hp.ev("document.getElementById('hv').dispatchEvent(new Event('pointerdown'))");
  assert.equal(await hp.ev("getComputedStyle(document.getElementById('hv')).opacity"), "0");
  await hp.ev("document.getElementById('hv').dispatchEvent(new Event('pointerup'))");
  assert.equal(await hp.ev("getComputedStyle(document.getElementById('hv')).opacity"), "1");
  await hp.ev("document.getElementById('hm').click()");
  assert.equal(await hp.ev("document.getElementById('hv').hidden"), true);
  // MVP: 목표 1분이면 1분 전 진동, 페이스 표시
  await hp.ev("window.vib = null; document.getElementById('min').value = '1'; document.getElementById('min').onchange(); document.getElementById('next').click()");
  await hp.waitFor("window.vib");
  await hp.waitFor("document.getElementById('pace').textContent === '진도 빠름'");
  await hp.shot("feat1-phone-pace.png");
  // #29 리허설: 장별 목표(1장 1초만 입력, 나머지는 건너뜀) -> PC 표시 + 폰 진동
  await hp.ev("document.getElementById('min').value = ''; document.getElementById('min').onchange(); window.vib = null");
  await pc2.ev("document.getElementById('rb').click()");
  await pc2.waitFor("document.querySelectorAll('#rdl input').length === 2");
  await pc2.shot("feat1-pc-rehearsal-setup.png");
  await pc2.ev("document.querySelector('#rdl input').value = '0.02'; document.getElementById('rds').click()");
  await pc2.waitFor("document.getElementById('rh').className === 'over' && document.getElementById('rh').textContent.startsWith('리허설 1장')");
  await hp.waitFor("window.vib", 8000);
  await pc2.shot("feat1-pc-rehearsal.png");
  // #27 PC에서 끝내기: 확인창 -> 요약(목표 대비), 폰 종료 안내, CSV
  await sleep(1500); // 시간 기반: 1장 목표(1초)를 반올림해도 확실히 넘김(요약 칸의 초과 표시)
  await hp.ev("document.getElementById('next').click()");
  await pc2.waitFor("document.getElementById('info').textContent.trim() === '2 / 2'");
  await pc2.ev("document.getElementById('eb').click()");
  await pc2.waitFor(dlg("ed"));
  await pc2.ev("document.getElementById('edy').click()");
  await pc2.waitFor(dlg("sd"));
  assert.equal(await pc2.ev("document.querySelectorAll('#sdt2 tr').length"), 4); // 머리글 + 2장 + 합계
  assert.ok((await pc2.ev(txt("sdt2"))).includes("목표") && (await pc2.ev("document.querySelector('#sdt2 td.over') !== null")));
  await pc2.shot("feat1-pc-summary.png");
  await sleep(500); // 시간 기반(끊기지 않음 확인). #91 리허설 끝내기는 기록만 저장하고 방은 유지: 폰은 그대로 연결
  assert.ok(await hp.ev("document.getElementById('lk').hidden && document.getElementById('cs').textContent === '연결됨'"));
  await pc2.ev("const o = URL.createObjectURL; URL.createObjectURL = (b) => (window.bl = b, o(b)); HTMLAnchorElement.prototype.click = function () { window.dl = this.download; }; document.getElementById('csv').click()"); // CSP가 blob fetch를 막으므로 Blob을 직접 읽음
  assert.equal(await pc2.ev("window.dl"), "cue-장별시간.csv");
  const csv = await pc2.ev("window.bl.text()");
  assert.ok(csv.startsWith("장,시간(초),목표(초)\r\n1,") && csv.includes("합계,")); // text()는 BOM을 떼므로 앞 3바이트를 따로 확인
  assert.equal(await pc2.ev("window.bl.slice(0, 3).arrayBuffer().then((b) => [...new Uint8Array(b)].join())"), "239,187,191");
  // #29 두 번째 리허설: 지난 기록과 비교, 목표는 브라우저에 남아 있음(서버 저장 없음)
  await pc2.ev("document.querySelector('#sd [data-close]').click(); document.getElementById('rb').click()");
  await pc2.waitFor("document.querySelector('#rdl input').value === '0.02'");
  await pc2.ev("document.getElementById('rds').click()");
  await pc2.waitFor("document.getElementById('rh').style.display === 'block'");
  await pc2.ev("document.getElementById('eb').click()");
  await pc2.waitFor(dlg("ed"));
  await pc2.ev("document.getElementById('edy').click()");
  await pc2.waitFor(dlg("sd") + " && document.getElementById('sds').textContent.includes('리허설 2번째')");
  assert.ok((await pc2.ev(txt("sdt2"))).includes("지난 리허설"));
  // #27 폰에서 끝내기: 확인창 -> PC 요약(목표 없는 일반 발표). 리허설 두 번 내내 같은 폰(#91)
  await pc2.ev("document.querySelector('#sd [data-close]').click()");
  const hp3 = hp;
  assert.equal(await hp3.ev("document.getElementById('cs').textContent"), "연결됨");
  await hp3.ev("document.getElementById('end2').click()");
  await hp3.waitFor(dlg("ed"));
  assert.ok(await hp3.ev("[...document.querySelectorAll('#ed button')].every((b) => b.getBoundingClientRect().height >= 44)"));
  await hp3.shot("feat1-phone-end-confirm.png");
  await hp3.ev("document.getElementById('edy').click()");
  await pc2.waitFor(dlg("sd"));
  assert.equal(await pc2.ev("document.querySelectorAll('#sdt2 tr').length"), 4);
  assert.equal(await pc2.ev("document.querySelector('#sdt2 th:nth-child(3)')"), null); // 목표 열 없음
  await hp3.waitFor("!document.getElementById('lk').hidden");
  assert.equal(await hp3.ev(txt("lk")), "발표가 끝났어요. 수고하셨어요");
  await hp3.shot("feat1-phone-ended.png");
  // 방은 닫힘: 같은 폰 링크로 다시 들어가면 종료 안내
  const hp2 = await phone(url2);
  await hp2.waitFor("!document.getElementById('lk').hidden");
  assert.equal(await hp2.ev(txt("lk")), "발표가 끝났어요. 수고하셨어요");
  // #91 시작(폰 연결·QR 닫기·리허설) 전에 훑어본 시간은 기록하지 않음
  await pc2.ev("document.querySelector('#sd [data-close]').click()");
  await pick("fixtures/notes-page.pdf");
  await pc2.waitFor("document.getElementById('qr').style.display === 'block' && document.getElementById('info').textContent.trim() === '1 / 2'");
  await press("ArrowRight"); await at(2); await sleep(1200); /* 시간 기반: 2장에 1초 넘게 머문 기록 */ await press("ArrowLeft"); await at(1);
  await pc2.ev("document.getElementById('eb').click()"); await pc2.waitFor(dlg("ed")); await pc2.ev("document.getElementById('edy').click()");
  await pc2.waitFor(dlg("sd"));
  assert.ok((await pc2.ev(txt("sds"))).includes("아직 시간 기록이 없어요"));
  await pc2.ev("document.querySelector('#sd [data-close]').click()");
  // #28 샘플 체험: ?demo=1로 열면 QR, 폰에 PPTX 노트, 내 PDF로 하기 -> 첫 화면
  assert.ok(await pc2.ev("!!document.getElementById('demo') && document.getElementById('demo').getAttribute('href') === '?demo=1'"));
  const pc3Url = await tab(BASE + "/index.html?demo=1"), pc3 = { ...(await conn(pc3Url)), wsUrl: pc3Url };
  await pc3.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await pc3.send("Page.enable");
  await pc3.waitFor("document.getElementById('qr').style.display === 'block' && document.getElementById('mine').hidden === false");
  const hd = await phone(await pc3.ev("document.getElementById('copy').dataset.url"));
  await hd.waitFor("document.getElementById('cs').textContent === '연결됨' && document.getElementById('notes').textContent.length > 0");
  await pc3.ev("document.getElementById('mine').click()");
  await pc3.waitFor("!!document.getElementById('file').onchange && !document.body.classList.contains('has-pdf') && getComputedStyle(document.getElementById('home')).display !== 'none'");
  // #96 PPTX만 열기: 브라우저 안에서 그린 장, 장 수·넘기기·폰 노트·다음 장 썸네일·장 목록
  const pc5Url = await tab(BASE + "/index.html"), pc5 = { ...(await conn(pc5Url)), wsUrl: pc5Url };
  await pc5.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
  await pc5.send("Page.enable"); await pc5.send("DOM.enable");
  await pc5.waitFor("!!document.getElementById('file').onchange");
  await pc5.send("DOM.setFileInputFiles", { nodeId: (await pc5.send("DOM.querySelector", { nodeId: (await pc5.send("DOM.getDocument")).root.nodeId, selector: "#file" })).nodeId, files: [join(dir, "../web/sample/cue-demo.pptx")] });
  await pc5.waitFor("document.getElementById('info').textContent.trim() === '1 / 6' && document.getElementById('qr').style.display === 'block'", 30000);
  // 16:9를 지키고 devicePixelRatio(2)만큼 크게, 빈 그림이 아님
  assert.ok(await pc5.ev("(() => { const c = document.getElementById('c'); if (Math.abs(c.width / c.height - 16 / 9) > 0.01 || c.width !== Math.round(parseFloat(c.style.width) * 2)) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 0; i < d.length; i += 4000) if (d[i] < 200) k++; return k > 20; })()"));
  const hx = await phone(await pc5.ev("document.getElementById('copy').dataset.url"));
  await hx.waitFor("document.getElementById('cs').textContent === '연결됨' && document.getElementById('st').textContent === '1 / 6'");
  await hx.waitFor("document.getElementById('notes').textContent.startsWith('지금 폰에 보이는 이 글이 발표자 노트예요') && !document.getElementById('thumb').hidden && document.getElementById('thumb').src.startsWith('data:image/jpeg')", 30000);
  await hx.ev("document.getElementById('next').click()");
  await pc5.waitFor("document.getElementById('info').textContent.trim() === '2 / 6'");
  await hx.waitFor("document.getElementById('st').textContent === '2 / 6' && document.getElementById('notes').textContent.startsWith('교탁 앞 노트북에서')", 30000);
  await hx.ev("document.getElementById('list').click()");
  await hx.waitFor("document.querySelectorAll('#grid img').length === 6", 30000);
  await pc5.shot("pptx96-pc.png"); await hx.shot("pptx96-phone.png");
  assert.equal(await pc5.ev("document.getElementById('toast').textContent.includes('PDF로 저장하면 더 정확해요')"), false, "차트 등이 없는 PPTX는 안내 없음");

  // #96 이미지 묶음: 이름 순(자연 정렬)으로 한 장씩, 대본 TXT는 노트로
  const png = (w, h) => { // 단색 PNG를 직접 만듦
    const crc = (b) => { let c, r = ~0; for (const x of b) { c = (r ^ x) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; r = (r >>> 8) ^ c; } return ~r >>> 0; };
    const ck = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(4), e = Buffer.alloc(4); o.writeUInt32BE(d.length); e.writeUInt32BE(crc(b)); return Buffer.concat([o, b, e]); };
    const ih = Buffer.alloc(13); ih.writeUInt32BE(w); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
    const raw = Buffer.alloc((w * 3 + 1) * h, 0x80); for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ck("IHDR", ih), ck("IDAT", deflateSync(raw)), ck("IEND", Buffer.alloc(0))]);
  };
  const td = mkdtempSync(join(tmpdir(), "cue-img-"));
  writeFileSync(join(td, "s10.png"), png(100, 100)); writeFileSync(join(td, "s2.png"), png(200, 100)); writeFileSync(join(td, "s1.png"), png(300, 100));
  writeFileSync(join(td, "script.txt"), "하나\n---\n둘\n---\n셋");
  const pc6Url = await tab(BASE + "/index.html"), pc6 = { ...(await conn(pc6Url)), wsUrl: pc6Url };
  await pc6.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await pc6.send("Page.enable"); await pc6.send("DOM.enable");
  await pc6.waitFor("!!document.getElementById('file').onchange");
  await pc6.send("DOM.setFileInputFiles", { nodeId: (await pc6.send("DOM.querySelector", { nodeId: (await pc6.send("DOM.getDocument")).root.nodeId, selector: "#file" })).nodeId, files: ["s10.png", "s2.png", "s1.png", "script.txt"].map((x) => join(td, x)) });
  await pc6.waitFor("document.getElementById('info').textContent.trim() === '1 / 3' && document.getElementById('qr').style.display === 'block'", 30000);
  const ratio = () => pc6.ev("(() => { const c = document.getElementById('c'); return Math.round(c.width / c.height); })()");
  assert.equal(await ratio(), 3, "s1(300x100)가 첫 장");
  await pc6.ev("dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))");
  await pc6.waitFor("document.getElementById('info').textContent.trim() === '2 / 3'");
  assert.equal(await ratio(), 2, "s2(200x100)가 둘째 장(s10보다 먼저)");
  assert.equal(await pc6.ev("document.getElementById('npm').checked"), false);
  await closeTab(pc6);

  // #33 120장 덱: 목록을 끝까지 내려도 요청 묶음은 15개 이하이고 마지막 칸 썸네일까지 도착
  const pc4Url = await tab(BASE + "/index.html"), pc4 = { ...(await conn(pc4Url)), wsUrl: pc4Url };
  await pc4.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await pc4.send("Page.enable"); await pc4.send("DOM.enable");
  await pc4.waitFor("!!document.getElementById('file').onchange");
  await pc4.send("DOM.setFileInputFiles", { nodeId: (await pc4.send("DOM.querySelector", { nodeId: (await pc4.send("DOM.getDocument")).root.nodeId, selector: "#file" })).nodeId, files: [join(dir, "fixtures/many.pdf")] });
  await pc4.waitFor("document.getElementById('info').textContent.trim() === '1 / 120' && document.getElementById('qr').style.display === 'block'");
  await pc4.ev("import('/room.js').then(({ net }) => { window.rq = []; net.ws.addEventListener('message', (e) => { try { const m = JSON.parse(e.data); if (m.t === 'thumbs') window.rq.push(m.from + ':' + m.n); } catch {} }); })");
  await pc4.ev("window.cc = 0; window.td = 0; { const ce = document.createElement.bind(document); document.createElement = (t, o) => { if (t === 'canvas') window.cc++; return ce(t, o); }; const tu = HTMLCanvasElement.prototype.toDataURL; HTMLCanvasElement.prototype.toDataURL = function (...a) { window.td++; return tu.apply(this, a); }; }");
  await pc4.ev("window.ts = 0; const o4 = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { if (typeof d === 'string' && d.includes('\"thumbs\"')) window.ts++; return o4.call(this, d); }");
  const hm = await phone(await pc4.ev("document.getElementById('copy').dataset.url"));
  // CI 러너(2코어, GPU 없음)에선 앞선 테스트의 탭들(첫 화면 데모 등)이 CPU를 나눠 써 썸네일 120장이 제때 안 옴 → 이 둘 말고 모두 닫음
  for (const t of await (await fetch("http://127.0.0.1:9334/json/list")).json()) if (t.type === "page" && ![pc4.wsUrl, hm.wsUrl].includes(t.webSocketDebuggerUrl)) await fetch("http://127.0.0.1:9334/json/close/" + t.id);
  await hm.waitFor("document.getElementById('cs').textContent === '연결됨' && document.getElementById('st').textContent === '1 / 120'");
  await hm.ev("window.treq = 0; const o = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { if (typeof d === 'string' && d.includes('\"thumbs\"')) window.treq++; return o.call(this, d); }; document.getElementById('list').click()");
  await hm.waitFor("document.querySelectorAll('#grid img').length > 0");
  // CI 러너가 느려 썸네일 120장이 늦게 올 때가 있어(간헐 실패) 끝까지 내린 뒤에도 최대 약 40초 더 기다림. 목록은 scroll-behavior:smooth라 즉시 스크롤로 내림
  for (let i = 0; i < 160 && !(await hm.ev("!!document.querySelector('#grid button:last-child img')")); i++) { await hm.ev("(() => { const l = document.querySelector('#ld .db'); l.scrollTo({ top: l.scrollTop + l.clientHeight / 2, behavior: 'instant' }); })()"); await sleep(250); }
  await hm.waitFor("!!document.querySelector('#grid button:last-child img')", 30000).catch(async (e) => { console.error("thumbs logs", JSON.stringify({ errs, logs: logs.slice(-20), pccv: await pc4.ev("JSON.stringify({ cc: window.cc, td: window.td, rq: window.rq.slice(-30) })"), phws: await hm.ev("typeof ws === 'undefined' ? 'none' : ws && ws.readyState"), pcpdf: await pc4.ev("import('/state.js').then(({ doc }) => Promise.race([doc.pdf.getPage(100).then(() => 'getPage ok'), new Promise((r) => setTimeout(() => r('getPage hang'), 5000))]))"), pctick: await pc4.ev("new Promise((r) => { const t = Date.now(); setTimeout(() => r(Date.now() - t), 50); })"), pcthumb: await pc4.ev("Promise.all([import('/state.js'), import('/notes.js')]).then(([{ doc }, { thumb }]) => Promise.race([thumb(doc.pdf, 100, doc.notePdf, 160).then((d) => 'len ' + (d ? d.length : 'undef'), (e) => 'err ' + e.message), new Promise((r) => setTimeout(() => r('thumb hang'), 12000))]))"), pcq: await pc4.ev("import('/state.js').then(async ({ hooks }) => { const c0 = window.cc, t0 = window.ts, p = hooks.sendThumbs({ from: 100, n: 2 }); const r = await Promise.race([Promise.resolve(p).then(() => 'done'), new Promise((r) => setTimeout(() => r('queue hang'), 15000))]); return r + ' cc+' + (window.cc - c0) + ' ts+' + (window.ts - t0); })"), pcraf: await pc4.ev("new Promise((r) => { let n = 0; const t = performance.now(); const f = () => (++n < 20 && performance.now() - t < 8000 ? requestAnimationFrame(f) : r(n + ' frames ' + Math.round(performance.now() - t) + 'ms')); requestAnimationFrame(f); })"), pct: await pc4.ev("Promise.all([import('/state.js'), import('/notes.js')]).then(async ([{ doc }, { thumb }]) => { const t = performance.now(); await thumb(doc.pdf, 50, doc.notePdf, 160); return Math.round(performance.now() - t) + 'ms'; })"), pcanim: await pc4.ev("document.getAnimations().map((a) => (a.effect?.target?.id || a.effect?.target?.className || '?') + ':' + a.playState).slice(0, 10).join(',')"), pcbis: await pc4.ev("(async () => { const fps = () => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => (++n < 15 && performance.now() - t < 5000 ? requestAnimationFrame(f) : r(Math.round((performance.now() - t) / n))); requestAnimationFrame(f); }); const out = ['base ' + await fps()]; for (const id of ['toast', 'warn', 'bar', 'qr', 'cg', 'links', 'c']) { const e = document.getElementById(id); if (e) { e.style.setProperty('display', 'none', 'important'); out.push(id + ' ' + await fps()); } } return out.join(','); })()"), pcnet: await pc4.ev("import('/room.js').then(({ net }) => JSON.stringify({ rs: net.ws?.readyState }))"), pcdoc: await pc4.ev("import('/state.js').then(({ doc }) => JSON.stringify({ rendering: doc.rendering, page: doc.page, target: doc.target, pdf: !!doc.pdf }))"), pcws: await pc4.ev("JSON.stringify({ info: document.getElementById('info').textContent, peer: document.getElementById('peers')?.textContent, msg: document.getElementById('msg')?.textContent })") })); console.error("thumbs diag", await hm.ev("JSON.stringify({ imgs: document.querySelectorAll('#grid img').length, missing: [...document.querySelectorAll('#grid button')].filter((b) => !b.querySelector('img')).map((b) => +b.dataset.n).slice(0, 40), treq: window.treq, open: document.getElementById('ld').open, top: document.getElementById('ld').scrollTop, sh: document.getElementById('ld').scrollHeight, cs: document.getElementById('cs').textContent })"), "pc", await pc4.ev("JSON.stringify({ ts: window.ts, vis: document.visibilityState, info: document.getElementById('info').textContent, cs: document.getElementById('cs')?.textContent })")); throw e; });
  assert.ok((await hm.ev("window.treq")) <= 15, "썸네일 요청 묶음 수 " + (await hm.ev("window.treq")));
  // #82 120장은 60장씩 2번: 모두 total 120, 두 번째 묶음은 바로 앞 장(60)을 흐름 참고로
  await pc4.ev(`(() => { const f = window.fetch; window.aiReq = []; window.fetch = (u, o) => { if (u !== '/script' || o?.method !== 'POST') return f(u, o); const b = JSON.parse(o.body); window.aiReq.push(b); return Promise.resolve(new Response(JSON.stringify({ scripts: b.slides.map((x) => ({ n: x.n, script: 'S' + x.n })) }))); }; document.getElementById('ai').hidden = false; document.getElementById('nc').click(); })()`);
  await pc4.waitFor("document.getElementById('nd').open"); await pc4.ev("document.getElementById('ai').click(); document.getElementById('ai').click()");
  await pc4.waitFor("document.getElementById('ais').textContent.includes('120장에')", 180000);
  assert.deepEqual(await pc4.ev("window.aiReq.map((b) => [b.total, b.slides[0].n, b.slides.length, b.ctx.map((x) => x.n).join()])"), [[120, 1, 60, ""], [120, 61, 60, "60"]]);
  await pc4.ev("document.querySelector('#nd [data-close]').click()");
  // #35 레이저 포인터: 폰 미리보기 가운데를 누르면 PC 캔버스 가운데에 점, 떼면 사라짐
  await hm.ev("document.getElementById('len').click()"); // 폰 언어 전환: 버튼·상태 문구가 바뀌고 되돌림
  assert.ok(await hm.ev("document.documentElement.lang === 'en' && document.getElementById('next').textContent === 'Next' && document.getElementById('cs').textContent === 'Connected'"));
  await hm.ev("document.getElementById('lko').click()");
  assert.ok(await hm.ev("document.documentElement.lang === 'ko' && document.getElementById('next').textContent === '다음'"));
  await hm.ev("document.getElementById('ld').close(); document.getElementById('ptrq').click()"); // 메인 화면 레이저 버튼이 #pd를 연다
  await hm.waitFor("document.getElementById('pd').open && document.getElementById('pi').naturalWidth > 0");
  const ptrEv = (type) => hm.ev(`(() => { const i = document.getElementById('pi'), r = i.getBoundingClientRect(); i.dispatchEvent(new PointerEvent('${type}', { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 7, bubbles: true })); })()`);
  await ptrEv("pointerdown");
  await pc4.waitFor("getComputedStyle(document.getElementById('ptr')).display === 'block'");
  const near = await pc4.waitFor("(() => { const c = document.getElementById('c').getBoundingClientRect(), p = document.getElementById('ptr').getBoundingClientRect(); return Math.abs(p.left + p.width / 2 - (c.left + c.width / 2)) <= 10 && Math.abs(p.top + p.height / 2 - (c.top + c.height / 2)) <= 10; })()", 3000).then(() => true, () => false); // 이동 애니메이션이 끝나 가운데에 닿을 때까지
  assert.ok(near, "포인터 점이 캔버스 가운데에서 벗어남");
  await ptrEv("pointerup");
  await pc4.waitFor("getComputedStyle(document.getElementById('ptr')).display === 'none'");
  // #68 효과 고르기: 칩 3개(aria-pressed, 44px 이상), 스포트라이트·잔상, 선택은 localStorage에 저장
  await hm.waitFor("!document.getElementById('pd').getAnimations({ subtree: true }).length"); // 섬에서 커져 나오는 등장이 끝난 뒤 크기를 잼
  assert.ok(await hm.ev("[...document.querySelectorAll('#pfx button')].length === 3 && [...document.querySelectorAll('#pfx button')].every((b) => b.getBoundingClientRect().height >= 44) && document.querySelector('#pfx [data-s=dot]').getAttribute('aria-pressed') === 'true'"));
  await hm.ev("document.querySelector('#pfx [data-s=spot]').click()");
  assert.equal(await hm.ev("localStorage.ptrs + document.querySelector('#pfx [data-s=spot]').getAttribute('aria-pressed') + document.querySelector('#pfx [data-s=dot]').getAttribute('aria-pressed')"), "spottruefalse");
  await ptrEv("pointerdown");
  await pc4.waitFor("getComputedStyle(document.getElementById('spot')).display === 'block' && getComputedStyle(document.getElementById('ptr')).display === 'none'");
  assert.ok(await pc4.ev("document.getElementById('spot').style.getPropertyValue('--x').endsWith('px')"));
  await ptrEv("pointerup");
  await pc4.waitFor("getComputedStyle(document.getElementById('spot')).display === 'none'");
  await hm.ev("document.querySelector('#pfx [data-s=trail]').click()");
  await ptrEv("pointerdown"); await sleep(100); /* 시간 기반: 보내기 간격(30ms)보다 띄워 두 점이 따로 감 */ await ptrEv("pointermove");
  await pc4.waitFor("getComputedStyle(document.getElementById('trail')).display === 'block'");
  await ptrEv("pointerup");
  await pc4.waitFor("getComputedStyle(document.getElementById('trail')).display === 'none'", 3000); // 0.6초 뒤 잔상이 사라짐
  await hm.ev("document.querySelector('#pfx [data-s=dot]').click()");
  await hm.shot("air-ko.png"); await hm.ev("document.getElementById('len').click()"); await hm.waitFor("document.documentElement.lang === 'en'"); await hm.shot("air-en.png"); await hm.ev("document.getElementById('lko').click()");
  // #69 에어 포인터: #air를 누른 채 자이로 이벤트를 보내면 점이 가운데에서 한쪽으로 움직이고, 떼면 사라짐
  assert.ok(await hm.ev("(() => { const b = document.getElementById('air'), r = b.getBoundingClientRect(); return !b.hidden && r.height >= 56 && r.width > 300 && !!b.getAttribute('aria-label'); })()"));
  await hm.ev("document.getElementById('air').click()"); // 권한을 묻는 브라우저(iOS·최신 Chrome)는 첫 탭이 권한 요청
  await hm.waitFor("!document.getElementById('air').disabled && document.getElementById('air').dataset.i18n === 'airAim'", 3000).catch(() => assert.fail("에어 포인터 권한 탭 뒤 라벨"));
  await hm.ev("document.getElementById('air').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 8, bubbles: true }))");
  // 느린 CI에서도 되도록 고정 횟수 대신 오른쪽으로 갈 때까지 자이로 이벤트를 계속 보냄(최대 약 6초)
  const right = "(() => { const c = document.getElementById('c').getBoundingClientRect(), p = document.getElementById('ptr'); if (getComputedStyle(p).display !== 'block') return false; const r = p.getBoundingClientRect(); return r.left + r.width / 2 > c.left + c.width * 0.6; })()";
  // 폰을 눕혀 든 채 오른쪽으로 돌림 = alpha 감소
  for (let i = 0; i < 200 && !(await pc4.ev(right)); i++) { await hm.ev(`window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: ${-Math.min(i, 20)}, beta: 0, gamma: 0 }))`); await sleep(30); }
  assert.ok(await pc4.ev(right), "에어 포인터가 오른쪽으로 안 움직임");
  await hm.ev("document.getElementById('air').dispatchEvent(new PointerEvent('pointerup', { pointerId: 8, bubbles: true }))");
  await pc4.waitFor("getComputedStyle(document.getElementById('ptr')).display === 'none'");
  await hm.ev("document.querySelector('#pfx [data-s=dot]').click()");
  await hm.ev("document.getElementById('pdx').click()");
  // #36 넘겨주기: 폰1이 QR(주소)을 만들고, 폰2가 그 주소로 붙으면 폰1은 잠기고 폰2가 동작, PC에 새 폰 안내
  await hm.ev("window.hurl = ''; const q = window.qrcode; window.qrcode = (...a) => { const o = q(...a), ad = o.addData; o.addData = (d) => { window.hurl = d; return ad.call(o, d); }; return o; }; document.getElementById('ho').click()");
  await hm.waitFor("document.getElementById('hd').open && !document.getElementById('hi').hidden && document.getElementById('hi').src.startsWith('data:') && /&h=[0-9a-f]{32}$/.test(window.hurl)");
  // CI가 느려 토스트가 사라진 뒤에 확인할 수 있어 뜬 문구를 모두 기록(#94)
  await pc4.ev("window.toasts = []; new MutationObserver(() => window.toasts.push(document.getElementById('toast').textContent)).observe(document.getElementById('toast'), { childList: true, characterData: true, subtree: true })");
  const hurl = await hm.ev("window.hurl");
  const hm2 = await phone(hurl);
  await hm2.waitFor("document.getElementById('cs').textContent === '연결됨' && document.getElementById('st').textContent === '1 / 120'");
  await hm.waitFor("!document.getElementById('lk').hidden");
  assert.equal(await hm.ev(txt("lk")), "리모컨을 다른 폰에 넘겼어요");
  assert.equal(await hm.ev("document.getElementById('hd').open"), false);
  assert.ok(!(await hm2.ev("location.hash")).includes("h="), "받은 h가 주소에 남음");
  await pc4.waitFor("window.toasts.some((t) => t.includes('새 폰 연결됨'))");
  await hm2.ev("document.getElementById('next').click()");
  await pc4.waitFor("document.getElementById('info').textContent.trim() === '2 / 120'");
  // #37 PDF 링크와 단계 묶음: PC에 https 링크 1개, 폰에 단계 표시
  await pc4.send("DOM.setFileInputFiles", { nodeId: (await pc4.send("DOM.querySelector", { nodeId: (await pc4.send("DOM.getDocument")).root.nodeId, selector: "#file" })).nodeId, files: [join(dir, "fixtures/steps.pdf")] });
  // #86 같은 탭에서 다른 PDF를 열면 방을 그대로 써서 붙어 있던 폰이 새 PDF로 이어짐(QR 안 뜸)
  await pc4.waitFor("document.getElementById('info').textContent.trim() === '1 / 3' && document.getElementById('qr').style.display === 'none'");
  await hm2.waitFor("document.getElementById('st').textContent === '1 / 3' && document.getElementById('cs').textContent === '연결됨'");
  await pc4.waitFor("document.querySelectorAll('#links a[href^=\"https://\"]').length === 1");
  assert.equal(await pc4.ev("document.querySelector('#links a').rel"), "noopener noreferrer");
  await pc4.ev("document.getElementById('qrbtn').click()"); // 코드로 새 폰 받기
  // #31 해시 없이 /remote를 열면 코드 입력칸. PC의 6자리 코드를 넣으면 QR과 같은 주소(#room=…)로 연결
  await pc4.waitFor("!document.getElementById('codew').hidden && /^\\d{3} \\d{3}$/.test(document.getElementById('code').textContent)");
  const hs = await phone(BASE + "/remote");
  await hs.waitFor("!document.getElementById('cf').hidden && document.getElementById('L').offsetParent === null");
  await hs.ev(`document.getElementById('ci').value = '${await pc4.ev("document.getElementById('code').textContent.replace(' ', '')")}'; document.getElementById('cf').requestSubmit()`);
  await hs.waitFor("location.hash.startsWith('#room=') && document.getElementById('cf').hidden");
  await pc4.waitFor("document.getElementById('ad').open"); // #100 코드로 와도 넘겨받기 창에선 PC 허용을 거침
  await pc4.ev("document.getElementById('ady').click()");
  await hs.waitFor("document.getElementById('end').textContent.includes('단계 1/2')");
  await hs.ev("document.getElementById('next').click()");
  await hs.waitFor("document.getElementById('end').textContent === '단계 2/2'");
  await pc4.waitFor("document.querySelectorAll('#links a').length === 0"); // 링크는 그 장에서만
  // #86 PC 새로고침 뒤 같은 탭에서 PDF를 다시 열면 같은 방: 폰이 QR 없이 다시 이어짐
  await hs.waitFor("document.getElementById('cs').textContent === '연결됨'");
  const before = await pc4.ev("document.getElementById('copy').dataset.url");
  await pc4.send("Page.reload");
  await pc4.waitFor("!!document.getElementById('file').onchange && !document.body.classList.contains('has-pdf')");
  await hs.waitFor("!document.getElementById('lk').hidden");
  await pc4.send("DOM.setFileInputFiles", { nodeId: (await pc4.send("DOM.querySelector", { nodeId: (await pc4.send("DOM.getDocument")).root.nodeId, selector: "#file" })).nodeId, files: [join(dir, "fixtures/steps.pdf")] });
  await hs.waitFor("document.getElementById('lk').hidden && document.getElementById('cs').textContent === '연결됨' && document.getElementById('st').textContent === '1 / 3'");
  assert.equal(await pc4.ev("document.getElementById('copy').dataset.url"), before);
  await pc4.waitFor("document.getElementById('qr').style.display === 'none' && document.getElementById('peers').textContent === '폰 연결됨'");
  // #84 만료(임박)된 방: QR 다시 보기가 옛 QR 대신 새 방을 만든다(시계를 5시간 앞당겨 흉내)
  const oldUrl = await pc4.ev("document.getElementById('copy').dataset.url");
  await hs.ev("{ const n = Date.now; Date.now = () => n() + 4 * 3600e3 - 5 * 60e3; }"); // 폰 시계도 만료 5분 전으로(#93)
  await pc4.ev("(() => { const n = Date.now; Date.now = () => n() + 5 * 3600e3; document.getElementById('qrbtn').click(); Date.now = n; })()");
  await pc4.waitFor(`document.getElementById('qr').style.display === 'block' && document.getElementById('copy').dataset.url !== ${JSON.stringify(oldUrl)}`);
  assert.equal(await pc4.ev(txt("qrt")), "폰으로 찍기");
  await hs.waitFor("document.getElementById('lk').textContent.startsWith('연결 시간이 다 돼 가서 PC가 새 QR')"); // #86 옛 방은 닫혀 폰이 끊긴 방에 남지 않음, #93 '끝났어요' 대신 새 QR 안내
  assert.equal(await pc4.ev("document.getElementById('peers').textContent"), "폰 연결 안 됨");
  // #87 창 크기를 빠르게 바꿔도 state는 몇 번만 보냄(초당 30개 한도로 끊기지 않게)
  await pc4.ev("window.st = 0; const o = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { if (typeof d === 'string' && d.startsWith('{\"t\":\"state\"')) window.st++; return o.call(this, d); }");
  await pc4.ev("for (let i = 0; i < 40; i++) dispatchEvent(new Event('resize'))");
  await pc4.waitFor("window.st >= 1", 3000);
  await sleep(500); // 시간 기반: 디바운스(150ms)가 끝난 뒤 더 보내지 않는지
  assert.ok([1, 2].includes(await pc4.ev("window.st")), "resize state 수 " + (await pc4.ev("window.st")));
  // #97 웹 슬라이드 주소: https://deck.test 를 CDP로 흉내(CORS 허용, GitHub Pages처럼). reveal 흉내 덱 → 폰으로 넘기기 → 연결 스크립트 덱
  const decks = { "/plain.html": "<!doctype html><p>slides?</p>" };
  for (const name of ["reveal", "embed", "stage"]) decks[`/${name}.html`] = readFileSync(join(dir, `fixtures/webdeck-${name}.html`), "utf8").replaceAll("__BASE__", BASE);
  const wdUrl = await tab("about:blank");
  const wd = { ...(await conn(wdUrl, (m) => {
    if (m.method !== "Fetch.requestPaused") return;
    const body = decks[new URL(m.params.request.url).pathname];
    wd.send("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: body ? 200 : 404, responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }, { name: "Access-Control-Allow-Origin", value: "*" }], body: Buffer.from(body || "").toString("base64") });
  })), wsUrl: wdUrl };
  await wd.send("Fetch.enable", { patterns: [{ urlPattern: "https://deck.test/*" }] });
  await wd.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await wd.send("Page.enable"); await wd.send("Page.navigate", { url: BASE + "/index.html" });
  await wd.waitFor("!!document.getElementById('wf')?.onsubmit && document.getElementById('embc').textContent.includes('/embed.js')");
  const openDeck = (u) => wd.ev(`document.getElementById('wu').value = ${JSON.stringify(u)}; document.getElementById('wf').requestSubmit()`);
  await openDeck("http://deck.test/reveal.html"); // https만
  await wd.waitFor("document.getElementById('msg').textContent === tr('webHttps')");
  await openDeck("https://deck.test/plain.html"); // 알아보지 못하면 10초 뒤 안내
  await wd.waitFor("document.getElementById('msg').textContent === tr('webFail') && !document.body.classList.contains('has-pdf')", 15000);
  await openDeck("https://deck.test/reveal.html");
  await wd.waitFor("document.getElementById('info').textContent === '1 / 3' && document.getElementById('qr').style.display === 'block'");
  await wd.waitFor("!document.getElementById('deckf').getAnimations().length"); // 카드 자리에서 커져 나오는 전환이 끝난 뒤 크기를 잼
  assert.ok(await wd.ev("(() => { const f = document.getElementById('deckf'); return f.sandbox.value === 'allow-scripts allow-same-origin' && getComputedStyle(f).pointerEvents === 'none' && f.tabIndex === -1 && f.getBoundingClientRect().width === innerWidth; })()"));
  const wph = await phone(await wd.ev("document.getElementById('copy').dataset.url"));
  await wph.waitFor("document.getElementById('st').textContent === '1 / 3' && document.getElementById('notes').textContent === 'reveal note 1' && document.getElementById('thumb').hidden");
  await wph.ev("document.getElementById('next').click()");
  await wd.waitFor("document.getElementById('info').textContent === '2 / 3'");
  await wph.waitFor("document.getElementById('st').textContent === '2 / 3' && document.getElementById('notes').textContent === 'reveal note 2'");
  const deckHash = async () => { // 덱 프레임(다른 출처 iframe 타깃)에 직접 붙어 실제로 넘어갔는지 확인
    const t = (await (await fetch("http://127.0.0.1:9334/json/list")).json()).find((x) => x.url.startsWith("https://deck.test/"));
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
    return new Promise((r) => { ws.onmessage = (e) => { ws.close(); r(JSON.parse(e.data).result.result.value); }; ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: "location.hash", returnByValue: true } })); });
  };
  assert.equal(await deckHash(), "#/1");
  await wd.ev("dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown' }))"); // 클리커
  await wph.waitFor("document.getElementById('st').textContent === '3 / 3' && document.getElementById('end').textContent === '마지막 장'");
  assert.notEqual(await wd.ev("document.activeElement.id"), "deckf");
  // 같은 탭에서 다시 열면 같은 방: 연결 스크립트 덱으로 바꿔도 폰이 이어짐
  await wd.send("Page.reload");
  await wd.waitFor("!!document.getElementById('wf')?.onsubmit && !document.body.classList.contains('has-pdf')");
  await openDeck("https://deck.test/embed.html");
  await wph.waitFor("document.getElementById('st').textContent === '1 / 2' && document.getElementById('notes').textContent === 'embed note 1' && document.getElementById('cs').textContent === '연결됨'");
  await wph.ev("document.getElementById('next').click()");
  await wd.waitFor("document.getElementById('info').textContent === '2 / 2'");
  await wph.waitFor("document.getElementById('notes').textContent === 'embed note 2'");
  await wph.ev("document.getElementById('prev').click()");
  await wph.waitFor("document.getElementById('st').textContent === '1 / 2'");
  // #/장/단계: 같은 장에서 단계만 넘어가도 폰에 응답해야 한다.
  await wd.send("Page.reload");
  await wd.waitFor("!!document.getElementById('wf')?.onsubmit && !document.body.classList.contains('has-pdf')");
  await openDeck("https://deck.test/stage.html#/1/1");
  await wph.waitFor("document.getElementById('st').textContent === '1 / 4'");
  for (const [action, page, step] of [["next", 2, 1], ["next", 2, 2], ["next", 3, 1], ["prev", 2, 2], ["go", 3, 1], ["go", 2, 1], ["go", 4, 1]]) {
    if (action === "go") await wph.ev(`document.getElementById('list').click(); document.querySelector('#grid [data-n="${page}"]').click()`);
    else {
      await sleep(160); // 같은 버튼의 150ms 이중 탭 방지
      await wph.ev(`document.getElementById('late').hidden = false; document.getElementById('${action}').click()`);
    }
    await wph.waitFor(`document.getElementById('st').textContent === '${page} / 4' && document.getElementById('late').hidden`);
    assert.equal(await deckHash(), `#/${page}/${step}`);
  }
  await closeTab(wph); await closeTab(wd);
  assert.deepEqual(csp, [], "CSP 위반: " + csp.join(" | "));
  assert.deepEqual(errs, [], "페이지 예외: " + errs.join(" | "));
  console.log("ui OK");
  done(0);
} catch (e) { console.error("ui FAIL", e); done(1); }
