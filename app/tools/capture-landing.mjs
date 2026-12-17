// 안내 사이트(site/index.html) 스크롤 이야기용 실제 앱 캡처. 폰 화면 디자인이 바뀌면 다시 돌린다.
// cd app && npx wrangler dev --port 8797  (다른 창)
// BASE=http://127.0.0.1:8797 node tools/capture-landing.mjs  -> site/assets/story/*.webp
// CUE_LANG=en 이면 영어 UI·영어 샘플 데크(cue-demo-en)로 찍어 shots/*-en.webp, story/slide-N-en.webp 로 저장
// app/web 안에 쓰면 wrangler가 다시 로드하며 웹소켓이 끊기므로 출력은 site 쪽에 둔다
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const BASE = process.env.BASE || "http://127.0.0.1:8797", EN = process.env.CUE_LANG === "en", SFX = EN ? "-en" : "";
const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(app, "../site/assets/story"), SITE = join(app, "../site/assets/shots"), REF = join(app, "../design/ref/story-app"), SAMPLE = join(app, "../site/assets/sample");
const PORT = 9335, profile = join(app, "test/.chrome-profile-landing");
mkdirSync(OUT, { recursive: true }); mkdirSync(SITE, { recursive: true }); mkdirSync(REF, { recursive: true }); // 앱 화면 캡처는 대조용이라 로컬(design/ref, git 제외)에만
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", `--remote-debugging-port=${PORT}`, "--user-data-dir=" + profile, "--hide-scrollbars",
    "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "about:blank"], { stdio: "ignore" });
const done = (code) => { chrome.kill(); setTimeout(() => { rmSync(profile, { recursive: true, force: true }); process.exit(code); }, 500); };

async function browser(method, params) {
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
  const ws = new WebSocket(webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const m = await new Promise((r) => { ws.onmessage = (e) => r(JSON.parse(e.data)); ws.send(JSON.stringify({ id: 1, method, params })); });
  ws.close(); return m.result.targetId;
}
async function tab(w, h, dpr, mobile, scheme) {
  // 탭마다 새 창: 같은 창의 뒤쪽 탭은 숨김 처리돼 pdf.js 렌더가 멈춘다
  const targetId = await browser("Target.createTarget", { url: "about:blank", newWindow: true });
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/devtools/page/${targetId}`), pend = new Map(); let id = 0;
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (e) => { const m = JSON.parse(e.data); pend.get(m.id)?.(m); };
  const send = (method, params = {}) => new Promise((res, rej) => {
    pend.set(++id, (m) => (m.error ? rej(new Error(method + ": " + m.error.message)) : res(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
  const ev = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;
  const waitFor = async (expr, ms = 20000) => {
    const s = Date.now();
    while (Date.now() - s < ms) { if (await ev(expr)) return; await sleep(100); }
    throw new Error("timeout: " + expr);
  };
  // site에 이름을 주면 안내 사이트 그림(site/assets/shots)으로도 저장한다
  const shot = async (name, site) => {
    await sleep(300);
    const { data } = await send("Page.captureScreenshot", { format: "webp", quality: 82 });
    writeFileSync(join(REF, name + SFX + ".webp"), Buffer.from(data, "base64")); console.log("saved", name);
    if (site) writeFileSync(join(SITE, site + SFX + ".webp"), Buffer.from(data, "base64"));
  };
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile });
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] }); // 시스템 다크 모드와 무관하게 같은 결과
  await send("Page.enable"); await send("DOM.enable"); await send("Runtime.enable");
  const go = async (url) => { await send("Page.navigate", { url }); await sleep(800); };
  return { send, ev, waitFor, shot, go };
}
const $ = (id) => `document.getElementById('${id}')`;
const tap = async (ph, pc, id) => { await ph.ev(`${$(id)}.click()`); await sleep(300); };

try {
  await sleep(1500);
  const pc = await tab(1440, 900, 1, false, "light");
  await pc.go(BASE + "/index.html" + (EN ? "?lang=en" : ""));
  await pc.waitFor(`!!${$("file")}.onchange`);
  // 1. PDF 끌어다 놓기: 파일을 끌고 들어온 순간(.over)
  await pc.ev(`${$("drop")}.classList.add('over')`);
  await pc.shot("s1-pc");
  await pc.ev(`${$("drop")}.classList.remove('over')`);
  // 2. QR이 뜸: PDF와 노트용 PPTX를 함께 고름
  const { root } = await pc.send("DOM.getDocument");
  const { nodeId } = await pc.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#file" });
  await pc.send("DOM.setFileInputFiles", { nodeId, files: [join(SAMPLE, `cue-demo${SFX}.pdf`), join(SAMPLE, `cue-demo${SFX}.pptx`)] });
  await pc.waitFor(`${$("qr")}.style.display === 'block' && !!${$("copy")}.dataset.url`);
  await sleep(800);
  await pc.shot("s2-pc", "pc-qr");
  const url = await pc.ev(`${$("copy")}.dataset.url`);
  // 사이트 무대에 쓰는 재료: 앱이 그린 실제 장 이미지(캔버스)와 실제 앱 주소 QR(앱과 같은 qrcode 라이브러리)
  const save = async (name, expr) => { if (EN && !name.startsWith("slide-")) return; name = name.replace(".webp", SFX + ".webp"); writeFileSync(join(OUT, name), Buffer.from((await pc.ev(expr)).split(",")[1], "base64")); console.log("saved", name); };
  const small = "(() => { const c = document.querySelector('canvas'), o = document.createElement('canvas'); o.width = 960; o.height = Math.round(960 * c.height / c.width); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o.toDataURL('image/webp', 0.85); })()";
  const n = +(await pc.ev(`${$("info")}.textContent.split('/')[1]`));
  for (let i = 1; i <= n; i++) {
    if (i > 1) { await pc.ev("dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))"); await pc.waitFor(`${$("info")}.textContent.trim().startsWith('${i} /')`); }
    await sleep(500); await save(`slide-${i}.webp`, small);
  }
  for (let i = n; i > 1; i--) await pc.ev("dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))");
  await pc.waitFor(`${$("info")}.textContent.trim().startsWith('1 /')`);
  await save("qr-app.png", "(() => { const q = qrcode(0, 'M'); q.addData('https://cue.cue-present.workers.dev/'); q.make(); return q.createDataURL(6, 0); })()");

  // 3. 폰으로 찍어 연결. 발표 시간 10분을 미리 넣어 두면 남은 시간과 진도가 보인다
  const ph = await tab(390, 844, 2, true, "dark");
  await ph.go(BASE + "/assets/favicon.svg");
  await ph.ev("localStorage.min = '10'");
  await ph.go(url);
  await ph.waitFor(`${$("cs")}.textContent === tr('connected') && ${$("st")}.textContent.trim().startsWith('1 /')`);
  await pc.waitFor(`${$("peers")}.textContent === tr('peerOn')`);
  await sleep(2600); // "다시 연결됐어요" 알림이 사라질 때까지
  await ph.shot("s3-ph");
  await pc.ev("dispatchEvent(new MouseEvent('mousemove'))");
  await pc.shot("s3-pc");

  // 4~5. 다음 넘기기: PC 장이 바뀌고 폰에 노트와 다음 장 미리보기
  await tap(ph, pc, "next");
  await pc.waitFor(`${$("info")}.textContent.trim().startsWith('2 /')`);
  await ph.waitFor(`${$("st")}.textContent.trim().startsWith('2 /')`);
  await sleep(4000); // 툴바가 숨은 발표 화면
  await pc.shot("s4-pc", "pc-present");
  await ph.shot("s4-ph", "ph-remote");

  // 6. 타이머와 진도: 시간이 조금 흐른 뒤 3장
  await tap(ph, pc, "next");
  await pc.waitFor(`${$("info")}.textContent.trim().startsWith('3 /')`);
  await sleep(9000);
  await ph.shot("s6-ph");
  await pc.shot("s6-pc");

  // 7. 화면 가리기
  await tap(ph, pc, "black");
  await pc.waitFor(`${$("black")}.style.display === 'block'`);
  await sleep(600);
  await ph.shot("s7-ph");
  await pc.shot("s7-pc");
  await tap(ph, pc, "black");
  await pc.waitFor(`${$("black")}.style.display === 'none'`);

  // 8. 클리커·키보드: 방향키로 넘긴 PC 화면(툴바 보임)
  await pc.ev("dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))");
  await pc.waitFor(`${$("info")}.textContent.trim().startsWith('4 /')`);
  await ph.waitFor(`${$("st")}.textContent.trim().startsWith('4 /')`);
  await pc.ev("dispatchEvent(new MouseEvent('mousemove'))");
  await pc.shot("s8-pc");
  await ph.shot("s8-ph");

  // 쓰는 자리별 폰 설정: 강의는 노트 크게, 무대는 시간·진동 설정(더보기), 회의는 썸네일로 장 점프
  await ph.ev(`${$("notes")}.style.fontSize = '2.25rem'`);
  await ph.shot("u1-ph", "ph-lecture");
  await ph.ev(`${$("notes")}.style.fontSize = ''`);
  await ph.ev(`${$("more")}.click()`); await ph.waitFor(`${$("md")}.open`); await ph.ev("document.activeElement.blur()"); await sleep(400);
  await ph.shot("u2-ph", "ph-stage");
  await ph.ev(`${$("mdx")}.click()`);
  await ph.ev(`${$("list")}.click()`); await ph.waitFor(`${$("ld")}.open`); await sleep(1500);
  await ph.shot("u3-ph", "ph-meeting");
  await ph.ev(`${$("ldx")}.click()`); await sleep(300);

  // 9. PPTX 노트 추출: PC의 장별 노트 확인
  await pc.ev(`${$("nc")}.click()`);
  await pc.waitFor(`document.querySelectorAll('#ndl li').length > 0`);
  await sleep(300);
  await pc.shot("s9-pc");
  await pc.ev(`document.querySelector('#nd [data-close]').click()`);

  // 10. 끝내기와 요약: 폰에서 끝내기 -> PC에 장별 시간 요약
  await ph.ev(`${$("end2")}.click()`);
  await ph.waitFor(`${$("ed")}.open`);
  await ph.ev(`${$("edy")}.click()`);
  await pc.waitFor(`${$("sd")}.open`);
  await sleep(1500);
  await pc.shot("s10-pc", "pc-summary");
  await ph.shot("s10-ph");
  done(0);
} catch (e) { console.error(e); done(1); }
