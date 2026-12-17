// 배포 스모크(#104): 첫 화면 200 → POST /rooms → screen·remote WebSocket 접속 → remote의 next가 screen에 도착하는지
// 사용: node app/tools/smoke.mjs [주소] [src]   (주소 기본 운영, src 기본 smoke). 의존성 없음(Node 22+ 내장 fetch·WebSocket)
// Origin: Node WebSocket은 브라우저 Origin을 보내지 않음 → 서버는 Origin 없으면 토큰으로만 판단(index.js 규칙)
const base = (process.argv[2] || "https://cue.cue-present.workers.dev").replace(/\/$/, "");
const src = process.argv[3] || "smoke";
const TRIES = 5, WAIT = 5000, TIMEOUT = 10000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, what) => Promise.race([p, sleep(TIMEOUT).then(() => { throw new Error(`${what}: ${TIMEOUT / 1000}초 초과`); })]);

async function once() {
  const home = await fetch(base + "/");
  if (home.status !== 200) throw new Error(`첫 화면 ${home.status}`);
  const r = await fetch(`${base}/rooms?src=${encodeURIComponent(src)}`, { method: "POST" });
  if (r.status !== 200) throw new Error(`POST /rooms ${r.status}`);
  const { room, exp, screen, remote } = await r.json();
  if (!/^[0-9a-f]{16}$/.test(room) || !/^[0-9a-f]{32}$/.test(screen) || !/^[0-9a-f]{32}$/.test(remote) || !Number.isInteger(exp))
    throw new Error("POST /rooms 응답 모양이 다름");
  const socks = [];
  const connect = (role, token) => {
    const ws = new WebSocket(`${base.replace(/^http/, "ws")}/rooms/${room}/ws?role=${role}&token=${token}&exp=${exp}`);
    socks.push(ws);
    // 열린 뒤 닫히면(서버가 4003 등으로 거절) 아래 got도 실패로 끝나게 closed를 따로 둔다
    const closed = new Promise((_, no) => ws.addEventListener("close", (e) => no(new Error(`${role} 닫힘 ${e.code} ${e.reason}`))));
    closed.catch(() => {});
    const opened = new Promise((ok, no) => { ws.addEventListener("open", ok); ws.addEventListener("error", () => no(new Error(`${role} 접속 실패`))); });
    return { ws, closed, opened: within(Promise.race([opened, closed]), `${role} 접속`) };
  };
  try {
    const sc = connect("screen", screen);
    const got = new Promise((ok) => sc.ws.addEventListener("message", (e) => { try { if (JSON.parse(e.data).t === "next") ok(); } catch {} }));
    await sc.opened;
    const rm = connect("remote", remote);
    await rm.opened;
    rm.ws.send('{"t":"next"}');
    await within(Promise.race([got, sc.closed, rm.closed]), "next 전달");
  } finally {
    for (const ws of socks) try { ws.close(); } catch {}
  }
}

for (let i = 1; ; i++) {
  try {
    await once();
    console.log(`smoke ok: ${base} (시도 ${i})`);
    process.exit(0);
  } catch (e) {
    console.error(`smoke 실패 ${i}/${TRIES}: ${e.message}`);
    if (i >= TRIES) process.exit(1);
    await sleep(WAIT); // 배포 직후 전파 지연 대비
  }
}
