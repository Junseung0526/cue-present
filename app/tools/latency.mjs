// 넘김 지연 실측(#107): remote가 보낸 next가 screen에 닿기까지(서버 중계 구간). 두 소켓이 같은 PC라 시계가 같음
// 사용: node app/tools/latency.mjs [주소] [횟수]   (주소 기본 운영, 횟수 기본 50). 폰 터치·화면 그리기 시간은 빠져 있음
const base = (process.argv[2] || "https://cue.cue-present.workers.dev").replace(/\/$/, "");
const N = +(process.argv[3] || 50);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r = await fetch(`${base}/rooms?src=smoke`, { method: "POST" });
if (r.status !== 200) throw new Error(`POST /rooms ${r.status}`);
const { room, exp, screen, remote } = await r.json();
const ws = (role, token) => new Promise((ok, no) => {
  const s = new WebSocket(`${base.replace(/^http/, "ws")}/rooms/${room}/ws?role=${role}&token=${token}&exp=${exp}`);
  s.addEventListener("open", () => ok(s)); s.addEventListener("error", () => no(new Error(`${role} 접속 실패`)));
});
const sc = await ws("screen", screen), rm = await ws("remote", remote);
await sleep(500);
const ms = [];
for (let i = 0; i < N; i++) {
  const got = new Promise((ok) => sc.addEventListener("message", function f(e) { if (JSON.parse(e.data).t === "next") { sc.removeEventListener("message", f); ok(); } }));
  const t = performance.now();
  rm.send('{"t":"next"}');
  await got;
  ms.push(performance.now() - t);
  await sleep(300); // 서버 메시지 한도 아래로
}
sc.close(); rm.close();
ms.sort((a, b) => a - b);
const q = (p) => ms[Math.min(ms.length - 1, Math.floor(p * ms.length))].toFixed(1);
const avg = (ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(1);
console.log(`${base} n=${N} 평균 ${avg}ms 중앙 ${q(0.5)}ms p95 ${q(0.95)}ms 최대 ${q(1)}ms`);
process.exit(0);
