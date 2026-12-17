// 안내 사이트 "사용법" 시연 영상(site/assets/promo.mp4, 영어판 promo-en.mp4)을 지금 앱 화면으로 다시 만든다.
// 1) headless Chrome으로 실제 앱을 돌려 PC·폰 화면을 찍고  2) 같은 Chrome에서 브라우저 창·폰 틀에 합성해 30fps로 한 장씩 찍고  3) ffmpeg로 무음 H.264 인코딩.
// 앱 서버가 떠 있어야 한다 (기본 http://127.0.0.1:8787).
// node tools/promo/make-promo.mjs              -> site/assets/promo.mp4
// CUE_LANG=en node tools/promo/make-promo.mjs  -> site/assets/promo-en.mp4
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

const BASE = process.env.BASE || "http://127.0.0.1:8787", EN = process.env.CUE_LANG === "en", SFX = EN ? "-en" : "";
const app = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SAMPLE = join(app, "web/sample"), OUT = join(app, `../site/assets/promo${SFX}.mp4`);
const W = 1280, H = 800, FPS = 30, DUR = 13.5; // 기존 promo.mp4와 같은 크기·길이
const PORT = 9338, tmp = mkdtempSync(join(tmpdir(), "cue-promo-")), profile = join(tmp, "profile");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", `--remote-debugging-port=${PORT}`, "--user-data-dir=" + profile, "--hide-scrollbars",
    "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "about:blank"], { stdio: "ignore" });
const done = (code) => { chrome.kill(); setTimeout(() => { rmSync(tmp, { recursive: true, force: true }); process.exit(code); }, 500); };

async function newTarget() {
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
  const ws = new WebSocket(webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const m = await new Promise((r) => { ws.onmessage = (e) => r(JSON.parse(e.data)); ws.send(JSON.stringify({ id: 1, method: "Target.createTarget", params: { url: "about:blank", newWindow: true } })); });
  ws.close(); return m.result.targetId;
}
async function tab(w, h, dpr, mobile, scheme) {
  // 탭마다 새 창: 같은 창의 뒤쪽 탭은 숨김 처리돼 pdf.js 렌더가 멈춘다
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/devtools/page/${await newTarget()}`), pend = new Map(); let id = 0;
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
  const shot = async (name, format = "png") => {
    const { data } = await send("Page.captureScreenshot", { format, quality: format === "jpeg" ? 92 : undefined });
    writeFileSync(join(tmp, name), Buffer.from(data, "base64"));
  };
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile });
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] });
  await send("Page.enable"); await send("DOM.enable"); await send("Runtime.enable");
  const go = async (url) => { await send("Page.navigate", { url }); await sleep(800); };
  return { send, ev, waitFor, shot, go };
}
const $ = (id) => `document.getElementById('${id}')`;
const rect = (t, id) => t.ev(`(() => { const r = ${$(id)}.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
const SLIDES = 4;

try {
  await sleep(1500);
  // 1. 실제 앱 화면 찍기. PC는 W×H 창(2배 해상도), 폰은 390×844 다크
  const pc = await tab(W, H, 2, false, "light");
  await pc.go(BASE + "/index.html?lang=" + (EN ? "en" : "ko"));
  await pc.waitFor(`!!${$("file")}.onchange`);
  await sleep(400);
  await pc.shot("pc-home.png");
  const drop = await rect(pc, "drop");
  await pc.ev(`${$("drop")}.classList.add('over')`);
  await pc.shot("pc-over.png");
  await pc.ev(`${$("drop")}.classList.remove('over')`);
  const { root } = await pc.send("DOM.getDocument");
  const { nodeId } = await pc.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#file" });
  await pc.send("DOM.setFileInputFiles", { nodeId, files: [join(SAMPLE, `cue-demo${SFX}.pdf`), join(SAMPLE, `cue-demo${SFX}.pptx`)] });
  await pc.waitFor(`${$("qr")}.style.display === 'block' && !!${$("copy")}.dataset.url`);
  await sleep(800);
  await pc.shot("pc-qr.png");
  const url = await pc.ev(`${$("copy")}.dataset.url`);

  const ph = await tab(390, 844, 2, true, "dark");
  await ph.go(BASE + "/assets/favicon.svg");
  await ph.ev(`localStorage.min = '10'; localStorage.lang = '${EN ? "en" : "ko"}'`); // 발표 시간 10분: 남은 시간과 진도가 보인다
  await ph.go(url);
  await ph.waitFor(`${$("cs")}.textContent === tr('connected') && ${$("st")}.textContent.trim().startsWith('1 /')`);
  await sleep(6000); // "다시 연결됐어요"·PC "폰 연결됨" 알림과 PC 툴바가 사라질 때까지
  const next = await rect(ph, "next");
  for (let i = 1; i <= SLIDES; i++) {
    if (i > 1) {
      await ph.ev(`${$("next")}.click()`);
      await pc.waitFor(`${$("info")}.textContent.trim().startsWith('${i} /')`);
      await ph.waitFor(`${$("st")}.textContent.trim().startsWith('${i} /')`);
      await sleep(3600); // 툴바가 숨은 발표 화면
    }
    await pc.shot(`pc-${i}.png`); await ph.shot(`ph-${i}.png`);
  }
  console.log("captured");

  // 2. 합성: 한 페이지에 브라우저 창과 폰 틀을 두고 시간 t마다 배치·투명도를 정해 한 장씩 찍는다
  const name = `cue-demo${SFX}.pdf`, host = "cue.cue-present.workers.dev";
  writeFileSync(join(tmp, "stage.html"), `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}body{width:${W}px;height:${H}px;background:#f2f2f0;overflow:hidden;font:13px -apple-system,"Apple SD Gothic Neo",sans-serif;position:relative}
#win{position:absolute;left:0;top:0;width:${W}px;transform-origin:0 0;border-radius:12px;overflow:hidden;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.12),0 12px 32px rgba(0,0,0,.08)}
#bar{height:40px;background:#ececeb;border-bottom:1px solid #dcdcda;display:flex;align-items:center;padding:0 16px;gap:8px}
#bar i{width:12px;height:12px;border-radius:50%;background:#cfcfcc}#bar b{margin:0 auto;font-weight:400;color:#6b6b68;background:#f7f7f6;border-radius:6px;padding:5px 80px;font-size:14px}
.scr{position:relative;width:${W}px;height:${H}px}.scr img,.pscr img{position:absolute;inset:0;width:100%;height:100%;opacity:0}
#ph{position:absolute;width:414px;height:868px;transform-origin:0 0;background:#111;border-radius:58px;padding:12px;box-shadow:0 1px 3px rgba(0,0,0,.2),0 12px 32px rgba(0,0,0,.1)}
.pscr{position:relative;width:390px;height:844px;border-radius:46px;overflow:hidden;background:#000}
#tap{position:absolute;border-radius:50%;background:rgba(255,255,255,.28);width:120px;height:120px;margin:-60px 0 0 -60px;opacity:0}
#chip{position:absolute;display:flex;align-items:center;gap:10px;background:#fff;border:1px solid #d8d8d5;border-radius:8px;padding:10px 16px 10px 10px;box-shadow:0 4px 14px rgba(0,0,0,.12);font-size:15px;color:#1a1a1a;opacity:0}
#chip span{background:#d93a2b;color:#fff;font-size:11px;font-weight:700;border-radius:4px;padding:6px 5px}
#cur{position:absolute;width:20px;height:28px;opacity:0}
</style>
<div id="win"><div id="bar"><i></i><i></i><i></i><b>${host}</b></div><div class="scr" id="pcs">
${["home", "over", "qr", ...Array.from({ length: SLIDES }, (_, i) => i + 1)].map((k) => `<img id="pc-${k}" src="pc-${k}.png">`).join("")}
<div id="chip"><span>PDF</span>${name}</div><svg id="cur" viewBox="0 0 20 28"><path d="M2 2v21l5-5 4 8 3-1.5-4-8h7z" fill="#111" stroke="#fff" stroke-width="1.5"/></svg>
</div></div>
<div id="ph"><div class="pscr">${Array.from({ length: SLIDES }, (_, i) => `<img id="ph-${i + 1}" src="ph-${i + 1}.png">`).join("")}<div id="tap"></div></div></div>
<script>
const D=${JSON.stringify({ drop, next, W, H, SLIDES })};
const ease=(x)=>x<=0?0:x>=1?1:x<.5?2*x*x:1-(-2*x+2)**2/2, seg=(t,a,b)=>ease((t-a)/(b-a)), mix=(a,b,k)=>a+(b-a)*k;
const el=(id)=>document.getElementById(id), op=(id,v)=>el(id).style.opacity=v;
// 장면: 0~2.7 PDF 끌어다 놓기 · 2.7~4.8 QR · 4.8~5.6 창이 줄고 폰이 들어옴 · 이후 약 2초마다 폰 '다음' 탭에 맞춰 장이 넘어감
const TA=[6.9,8.9,10.9]; // '다음' 누르는 시각 (장 2,3,4)
function render(t){
  // 창 배치: 크게(혼자) -> 작게(폰 옆)
  const k=seg(t,4.8,5.6), bw=40, sA=1120/D.W, sB=800/D.W;
  const s=mix(sA,sB,k), ww=D.W*s, wh=(D.H+bw)*s, phS=mix(.62,.6,k), phW=414*phS, phH=868*phS, gap=48;
  const xB=(D.W-(ww+gap+phW))/2;
  const x=mix((D.W-D.W*sA)/2,xB,k), y=(D.H-wh)/2;
  el('win').style.transform='translate('+x+'px,'+y+'px) scale('+s+')';
  el('ph').style.transform='translate('+(x+ww+gap+mix(24,0,k))+'px,'+((D.H-phH)/2)+'px) scale('+phS+')';
  op('ph',k);
  // PC 화면
  const f=(a)=>Math.min(1,Math.max(0,(t-a)/.2)); // 0.2초 교차
  let v={home:1-f(1.9),over:f(1.9)*(1-f(2.6)),qr:f(2.6)*(1-f(4.6)),1:f(4.6)};
  for(let i=2;i<=D.SLIDES;i++){v[i]=f(TA[i-2]+.15);v[i-1]*=1-v[i];}
  for(const key in v) op('pc-'+key,v[key]);
  // 폰 화면: 슬라이드와 같이 바뀐다
  op('ph-1',1);for(let i=2;i<=D.SLIDES;i++) op('ph-'+i,f(TA[i-2]+.1));
  // 탭 표시
  let tp=0,ts=.6;for(const a of TA){const u=(t-a)/.45;if(u>=0&&u<1){tp=1-u;ts=.6+.4*u;}}
  Object.assign(el('tap').style,{left:(D.next.x+D.next.w/2)+'px',top:(D.next.y+D.next.h/2)+'px',opacity:tp,transform:'scale('+ts+')'});
  // 파일 끌기: 화면 오른쪽 아래에서 놓기 칸 가운데로
  const m=seg(t,.4,1.9), cx=mix(D.W*.86,D.drop.x+D.drop.w*.55,m), cy=mix(D.H*.86,D.drop.y+D.drop.h*.5,m), chipOn=t>.2&&t<2.3?Math.min(1,(t-.2)/.2,(2.3-t)/.2):0;
  Object.assign(el('chip').style,{left:(cx-30)+'px',top:(cy-28)+'px',opacity:chipOn});
  Object.assign(el('cur').style,{left:cx+'px',top:cy+'px',opacity:t<2.6?Math.min(1,t/.2,(2.6-t)/.2):0});
}
</script>`);
  const st = await tab(W, H, 1, false, "light");
  await st.go(pathToFileURL(join(tmp, "stage.html")).href);
  await st.waitFor("[...document.images].every((i) => i.complete && i.naturalWidth)");
  const N = Math.round(DUR * FPS);
  for (let i = 0; i < N; i++) { await st.ev(`render(${i / FPS})`); await st.shot(`f${String(i).padStart(4, "0")}.jpg`, "jpeg"); }
  console.log("frames", N);

  // 3. 인코딩: 무음, 웹 재생용(faststart), 기존과 비슷한 300KB 안팎
  execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", String(FPS), "-i", join(tmp, "f%04d.jpg"), "-c:v", "libx264", "-preset", "veryslow", "-tune", "stillimage",
    "-crf", process.env.CRF || "30", "-pix_fmt", "yuv420p", "-an", "-movflags", "+faststart", OUT], { stdio: "inherit" });
  console.log("saved", OUT, Math.round(statSync(OUT).size / 1024) + " KB");
  done(0);
} catch (e) { console.error(e); done(1); }
