import { test } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.BASE || "http://127.0.0.1:8787";
const WS = BASE.replace(/^http/, "ws");

const exps = {}; // room -> exp
const open = (room, role, t, s = "", exp = exps[room]) => new Promise((res, rej) => {
  const ws = new WebSocket(`${WS}/rooms/${room}/ws?role=${role}&token=${t}&exp=${exp}${s ? "&session_key=" + s : ""}`);
  ws.queue = [];
  ws.addEventListener("message", (e) => ws.queue.push(JSON.parse(e.data)));
  ws.addEventListener("close", (e) => (ws.code = e.code));
  ws.addEventListener("open", () => res(ws));
  ws.addEventListener("error", () => rej(new Error("ws error")));
});
const openH = (room, rt, h) => new Promise((res, rej) => { // 1회용 h를 든 remote(넘겨받기·넘겨주기)
  const ws = new WebSocket(`${WS}/rooms/${room}/ws?role=remote&token=${rt}&exp=${exps[room]}${h ? "&h=" + h : ""}`);
  ws.queue = []; ws.addEventListener("message", (e) => ws.queue.push(JSON.parse(e.data)));
  ws.addEventListener("close", (e) => { ws.code = e.code; ws.reason = e.reason; });
  ws.addEventListener("open", () => res(ws)); ws.addEventListener("error", () => rej(new Error("ws error")));
});
// PC가 넘겨받기 창을 열고 받은 h (#100). n번째 repair 답을 기다림
const repairH = async (screen) => { const n = screen.queue.filter((m) => m.t === "repair").length; screen.send('{"t":"repair"}'); return (await until(() => screen.queue.filter((m) => m.t === "repair")[n])).h; };
// h로 붙어 PC 허용을 받은 뒤 받은 세션 키로 다시 붙은 새 폰
const approved = async (room, rt, screen, h) => {
  const w = await openH(room, rt, h);
  assert.ok(await until(() => w.queue.find((m) => m.t === "wait")));
  const id = (await until(() => screen.queue.findLast((m) => m.t === "ask" && m.on)))?.id;
  screen.send(JSON.stringify({ t: "ask", ok: true, id }));
  const k = await key(w);
  assert.ok(k);
  return open(room, "remote", rt, k); // 폰처럼 4011 닫힘을 기다리지 않고 받은 키로 다시 붙음
};
const key = (ws) => until(() => ws.queue.find((m) => m.t === "paired")?.key);
const closed = (ws) => new Promise((res) => ws.addEventListener("close", (e) => res(e.code)));
const until = async (f, ms = Number(process.env.UNTIL_MS) || 2000) => { const s = Date.now(); while (Date.now() - s < ms) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 20)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const newRoom = async () => { const r = await (await fetch(`${BASE}/rooms`, { method: "POST" })).json(); exps[r.room] = r.exp; return r; };

test("1. 방 생성: room 16hex, screen·remote 토큰 128비트(32hex)이고 서로 다름", async () => {
  const { room, screen, remote } = await newRoom();
  assert.match(room, /^[0-9a-f]{16}$/);
  assert.match(screen, /^[0-9a-f]{32}$/);
  assert.match(remote, /^[0-9a-f]{32}$/);
  assert.notEqual(screen, remote);
});

test("10. exp 조작·누락 토큰 401, exp는 약 4시간 뒤", async () => {
  const { room, remote: token, exp } = await newRoom();
  assert.ok(Math.abs(exp - (Date.now() / 1000 + 4 * 3600)) < 60);
  for (const e of [exp + 1000, exp - 1, 1, "", "x"]) {
    const r = await fetch(`${BASE}/rooms/${room}/ws?role=remote&token=${token}&exp=${e}`);
    assert.equal(r.status, 401);
  }
  assert.equal((await fetch(`${BASE}/rooms/${room}/ws?role=remote&token=${token}`)).status, 401);
});

test("2. remote next -> screen 수신, screen state -> remote 수신", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const remote = await open(room, "remote", rt);
  remote.send(JSON.stringify({ t: "next" }));
  assert.deepEqual(await until(() => screen.queue.find((m) => m.t === "next")), { t: "next" });
  screen.send(JSON.stringify({ t: "state", page: 3, total: 10, black: false }));
  assert.deepEqual(await until(() => remote.queue.find((m) => m.t === "state")), { t: "state", page: 3, total: 10, black: false });
  screen.close(); remote.close();
});

test("리허설 페이스·발표 시간과 왕복 점검은 중계만 하고 다시 붙을 때 저장된 상태에는 빠진다", async (t) => {
  const { room, screen: st, remote: rt } = await newRoom();
  const pc = await open(room, "screen", st);
  const phone = await open(room, "remote", rt);
  t.after(() => { pc.close(); phone.close(); });
  const session = "test-session";
  const base = { t: "state", page: 1, total: 3, black: false };
  const state = { ...base, minutes: 5, session, pace: [0, 30, 240] };
  pc.send(JSON.stringify(state));
  assert.deepEqual(await until(() => phone.queue.find(m => m.t === "state")), state);
  const probe = { t: "probe", id: 12 };
  pc.send(JSON.stringify(probe));
  assert.deepEqual(await until(() => phone.queue.find(m => m.t === "probe")), probe);
  phone.send(JSON.stringify(probe));
  assert.deepEqual(await until(() => pc.queue.find(m => m.t === "probe")), probe);
  const duration = { t: "duration", session, minutes: 6 };
  phone.send(JSON.stringify({ ...duration, minutes: -1 }));
  phone.send(JSON.stringify(duration));
  assert.deepEqual(await until(() => pc.queue.find(m => m.t === "duration")), duration);
  pc.send(JSON.stringify({ ...base, page: 2, pace: [12, 10, 5], minutes: -1 }));
  assert.deepEqual(await until(() => phone.queue.find(m => m.page === 2)), { ...base, page: 2 });
  const next = await open(room, "remote", rt, await key(phone));
  t.after(() => next.close());
  assert.deepEqual(await until(() => next.queue.find(m => m.t === "state")), { ...base, page: 2 });
});

test("3. 잘못된 토큰 401 (Worker 단계)", async () => {
  const { room } = await newRoom();
  const r = await fetch(`${BASE}/rooms/${room}/ws?role=remote&token=${"0".repeat(32)}`);
  assert.equal(r.status, 401);
  await assert.rejects(open(room, "remote", "bad"));
});

test("4. 두 번째 remote 접속 시 첫 번째가 4009로 닫히고 두 번째는 동작", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const r1 = await open(room, "remote", rt);
  const k = await key(r1);
  const c1 = closed(r1);
  const r2 = await open(room, "remote", rt, k);
  assert.equal(await c1, 4009);
  assert.equal(r2.readyState, 1);
  r2.send('{"t":"next"}');
  assert.deepEqual(await until(() => screen.queue.find((m) => m.t === "next")), { t: "next" });
  screen.close(); r2.close();
});

test("5. 허용 외 메시지 무시", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const remote = await open(room, "remote", rt);
  for (const bad of ['{"t":"evil"}', "not json", '{"t":"go","page":"x"}', '{"t":"go","page":-1}', '{"t":"state","page":1,"total":2}']) remote.send(bad);
  remote.send(JSON.stringify({ t: "go", page: 5, extra: "drop" }));
  assert.deepEqual(await until(() => screen.queue.find((m) => m.t === "go")), { t: "go", page: 5 });
  assert.deepEqual(screen.queue.filter((m) => m.t !== "peer" && m.t !== "paired").length, 1);
  screen.close(); remote.close();
});

test("6c. ptr 효과 s: dot·spot·trail만 전달, 그 밖의 값은 버림", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const remote = await open(room, "remote", rt);
  for (const bad of ['"x"', "1", "null", '"DOT"', '["dot"]']) remote.send(`{"t":"ptr","s":${bad},"x":0.5,"y":0.5}`);
  remote.send('{"t":"ptr","s":"spot","x":0.5,"y":0.25}');
  assert.deepEqual(await until(() => screen.queue.find((m) => m.t === "ptr")), { t: "ptr", s: "spot", x: 0.5, y: 0.25 });
  await sleep(200);
  assert.equal(screen.queue.filter((m) => m.t === "ptr").length, 1);
  remote.send('{"t":"ptr","s":"trail","x":0.1,"y":0.2}');
  assert.equal((await until(() => screen.queue.filter((m) => m.t === "ptr")[1])).s, "trail");
  screen.close(); remote.close();
});

test("6b. 레이저 좌표는 따로 세어 초당 30개도 허용, 접두어만 꾸민 조작은 버림", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st), remote = await open(room, "remote", rt);
  for (let i = 0; i < 30; i++) remote.send(JSON.stringify({ t: "ptr", x: i / 30, y: 0.5 }));
  remote.send('{"t":"ptr","t":"next"}');
  remote.send('{"t":"next"}');
  await until(() => screen.queue.find((m) => m.t === "next"));
  assert.equal(screen.queue.filter((m) => m.t === "ptr").length, 30);
  assert.equal(screen.queue.filter((m) => m.t === "next").length, 1);
  screen.close(); remote.close();
});

test("6. 초당 10개 초과 시 연결 끊김", async () => {
  const { room, remote: rt } = await newRoom();
  const remote = await open(room, "remote", rt);
  const c = closed(remote);
  for (let i = 0; i < 15; i++) remote.send('{"t":"next"}');
  assert.equal(await c, 1008);
});

test("7. black: boolean on만 허용, 그대로 전달", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const remote = await open(room, "remote", rt);
  for (const bad of ['{"t":"black"}', '{"t":"black","on":"yes"}', '{"t":"black","on":1}']) remote.send(bad);
  remote.send('{"t":"black","on":true}'); remote.send('{"t":"black","on":false}');
  await until(() => screen.queue.filter((m) => m.t === "black").length >= 2);
  assert.deepEqual(screen.queue.filter((m) => m.t === "black"), [{ t: "black", on: true }, { t: "black", on: false }]);
  screen.close(); remote.close();
});

test("8. 잘못된 notes·thumb는 그 필드만 빼고 장 번호는 전달(#87), black 누락은 무시, 정상 notes·thumb는 전달", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const remote = await open(room, "remote", rt);
  const ok = { t: "state", page: 1, total: 2, black: false };
  const thumb = "data:image/jpeg;base64,AAAA";
  for (const bad of [{ ...ok, notes: "x".repeat(8001) }, { ...ok, notes: 5 }, { ...ok, thumb: "data:image/png;base64,AA" },
    { ...ok, thumb: "data:image/jpeg;base64," + "A".repeat(60000) }, { page: 1, total: 2 }]) screen.send(JSON.stringify(bad));
  await sleep(300);
  assert.deepEqual(remote.queue.filter((m) => m.t === "state"), Array(4).fill(ok));
  screen.send(JSON.stringify({ ...ok, notes: "n", thumb }));
  await until(() => remote.queue.filter((m) => m.t === "state").length === 5);
  assert.deepEqual(remote.queue.filter((m) => m.t === "state")[4], { ...ok, notes: "n", thumb });
  screen.close(); remote.close();
});

test("9. 재접속 remote는 저장된 page/total/black만 받고, screen은 peer on을 받음", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  screen.send(JSON.stringify({ t: "state", page: 4, total: 9, black: true, notes: "secret", thumb: "data:image/jpeg;base64,AA" }));
  await sleep(300);
  const remote = await open(room, "remote", rt);
  assert.deepEqual(await until(() => remote.queue.find((m) => m.t === "state")), { t: "state", page: 4, total: 9, black: true });
  assert.deepEqual(await until(() => screen.queue.find((m) => m.t === "peer")), { t: "peer", on: true });
  screen.close(); remote.close();
});

test("a. 역할이 다른 토큰은 401", async () => {
  const { room, screen, remote } = await newRoom();
  const exp = exps[room];
  assert.equal((await fetch(`${BASE}/rooms/${room}/ws?role=screen&token=${remote}&exp=${exp}`)).status, 401);
  assert.equal((await fetch(`${BASE}/rooms/${room}/ws?role=remote&token=${screen}&exp=${exp}`)).status, 401);
});

test("b. 짝짓기: 첫 remote paired 키, 키 없는 두 번째 4003, 맞는 키는 대체, repair 후 키 없이 접속", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const r1 = await open(room, "remote", rt);
  const k = await key(r1);
  assert.match(k, /^[0-9a-f]{32}$/);
  const r2 = await open(room, "remote", rt);
  assert.equal(await until(() => r2.code, 20000), 4003);
  const r3 = await open(room, "remote", rt, "0".repeat(32));
  assert.equal(await until(() => r3.code, 20000), 4003);
  assert.equal(r1.readyState, 1);
  const r4 = await open(room, "remote", rt, k);
  assert.equal(await until(() => r1.code, 20000), 4009);
  assert.equal(r4.readyState, 1);
  screen.send('{"t":"repair"}');
  await sleep(200);
  assert.equal(r4.readyState, 1); // 창만 열림: 기존 폰은 유지
  r4.send('{"t":"next"}');
  assert.deepEqual(await until(() => screen.queue.find((m) => m.t === "next")), { t: "next" });
  const r5 = await approved(room, rt, screen, await repairH(screen));
  assert.equal(await until(() => r4.code, 40000), 4009); // PC가 허용하는 순간 교체
  assert.ok(await until(() => screen.queue.find((m) => m.t === "paired")));
  assert.equal(r5.readyState, 1);
  const r6 = await open(room, "remote", rt, k);
  assert.equal(await until(() => r6.code, 40000), 4003); // 옛 키는 무효
  screen.close(); r5.close();
});

test("m. repair 뒤 off를 보내면 키 없는 접속은 4003이고 기존 폰 유지, 옛 폰 재접속은 창을 소비하지 않음", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const r1 = await open(room, "remote", rt);
  const k = await key(r1);
  const h0 = await repairH(screen);
  screen.send('{"t":"repair","off":true}');
  await sleep(200);
  const r2 = await openH(room, rt, h0);
  assert.equal(await until(() => r2.code, 20000), 4003);
  assert.equal(r1.readyState, 1);
  const h = await repairH(screen);
  const r3 = await open(room, "remote", rt, k); // 옛 폰이 맞는 키로 재접속: 대체만 되고 창은 남음
  assert.equal(await until(() => r1.code, 20000), 4009);
  const r4 = await approved(room, rt, screen, h);
  assert.equal(await until(() => r3.code, 40000), 4009);
  screen.close(); r4.close();
});

test("c. 두 번째 screen이 첫 screen을 4009로 닫음", async () => {
  const { room, screen: st } = await newRoom();
  const s1 = await open(room, "screen", st);
  const s2 = await open(room, "screen", st);
  assert.equal(await until(() => s1.code, 20000), 4009);
  assert.equal(s2.readyState, 1);
  s2.close();
});

test("d. 70000자 초과 메시지는 무시(연결 유지)", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const remote = await open(room, "remote", rt);
  remote.send(JSON.stringify({ t: "go", page: 5, pad: "x".repeat(70001) }));
  remote.send('{"t":"next"}');
  await until(() => screen.queue.find((m) => m.t === "next"));
  assert.equal(screen.queue.filter((m) => m.t === "go").length, 0);
  screen.close(); remote.close();
});

test("e. Origin이 다르면 403", async () => {
  const { room, remote } = await newRoom();
  const r = await fetch(`${BASE}/rooms/${room}/ws?role=remote&token=${remote}&exp=${exps[room]}`, { headers: { Origin: "https://evil.example" } });
  assert.equal(r.status, 403);
});

test("f. 방당 접속 21회째는 1013", async () => {
  const { room, screen: st } = await newRoom();
  let ws;
  for (let i = 0; i < 20; i++) { ws = await open(room, "screen", st); }
  const w21 = await open(room, "screen", st);
  assert.equal(await until(() => w21.code, 20000), 1013);
  ws.close();
});

test("g. remote 접속을 20회 채워도 screen 접속은 열림", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  for (let i = 0; i < 21; i++) (await open(room, "remote", rt)).close();
  const s = await open(room, "screen", st);
  await sleep(500);
  assert.equal(s.readyState, 1);
  s.close();
});


test("h. peer 알림: remote 접속·종료 시 screen이, screen 종료 시 remote가 받음. 거부된 4003 소켓은 알리지 않음", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const remote = await open(room, "remote", rt);
  const k = await key(remote);
  assert.deepEqual(await until(() => remote.queue.find((m) => m.t === "peer")), { t: "peer", on: true }); // 접속 시 PC 유무
  assert.deepEqual(await until(() => screen.queue.find((m) => m.t === "peer")), { t: "peer", on: true });
  const r2 = await open(room, "remote", rt); // 4003으로 거부됨
  await until(() => r2.code, 20000);
  await sleep(300);
  assert.deepEqual(screen.queue.filter((m) => m.t === "peer"), [{ t: "peer", on: true }]);
  remote.close();
  assert.deepEqual(await until(() => screen.queue.find((m) => m.t === "peer" && !m.on)), { t: "peer", on: false });
  const r3 = await open(room, "remote", rt, k);
  await until(() => screen.queue.filter((m) => m.t === "peer").length >= 3);
  assert.equal(screen.queue.filter((m) => m.t === "peer").at(-1).on, true);
  screen.close();
  assert.deepEqual(await until(() => r3.queue.filter((m) => m.t === "peer").find((m) => !m.on)), { t: "peer", on: false });
  r3.close();
});

test("i. 새 remote가 이전 remote를 대체해도 screen은 off를 받지 않음", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const r1 = await open(room, "remote", rt);
  const k = await key(r1);
  const r2 = await open(room, "remote", rt, k);
  assert.equal(await until(() => r1.code, 20000), 4009);
  await sleep(500);
  assert.deepEqual(screen.queue.filter((m) => m.t === "peer" && !m.on), []);
  screen.close(); r2.close();
});

test("j. end: remote가 보내면 screen이 받고, screen이 보내면 remote는 4010으로 닫히며 이후 접속도 4010", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const remote = await open(room, "remote", rt);
  const k = await key(remote);
  remote.send('{"t":"end"}');
  assert.deepEqual(await until(() => screen.queue.find((m) => m.t === "end")), { t: "end" });
  screen.send('{"t":"end"}');
  assert.equal(await until(() => remote.code, 20000), 4010);
  const again = await open(room, "remote", rt, k);
  assert.equal(await until(() => again.code, 20000), 4010);
  screen.close();
});

test("k. state goal(리허설 장별 목표 초): 정수 1~86400만 전달, 저장 안 함", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const remote = await open(room, "remote", rt);
  const ok = { t: "state", page: 1, total: 2, black: false };
  for (const bad of [0, -1, 1.5, "30", 86401]) screen.send(JSON.stringify({ ...ok, goal: bad }));
  screen.send(JSON.stringify({ ...ok, goal: 30 }));
  await until(() => remote.queue.filter((m) => m.t === "state").length === 6);
  assert.deepEqual(remote.queue.filter((m) => m.t === "state"), [...Array(5).fill(ok), { ...ok, goal: 30 }]);
  const r2 = await open(room, "remote", rt, await key(remote));
  assert.deepEqual(await until(() => r2.queue.find((m) => m.t === "state")), ok);
  screen.close(); remote.close(); r2.close();
});

test("l. state title(다음 장 제목): 문자열 80자 이하만 전달, 저장 안 함", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const remote = await open(room, "remote", rt);
  const ok = { t: "state", page: 1, total: 2, black: false };
  for (const bad of ["x".repeat(81), 5, {}]) screen.send(JSON.stringify({ ...ok, title: bad }));
  screen.send(JSON.stringify({ ...ok, title: "x".repeat(80) }));
  await until(() => remote.queue.filter((m) => m.t === "state").length === 4);
  assert.deepEqual(remote.queue.filter((m) => m.t === "state"), [...Array(3).fill(ok), { ...ok, title: "x".repeat(80) }]);
  screen.close(); remote.close();
});

test("o. 세션 키: 구버전 파라미터 s는 받지 않아 4003(#106), 토큰 이름 t도 401", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const r1 = await open(room, "remote", rt);
  const k = await key(r1);
  const legacy = await new Promise((res) => { const w = new WebSocket(`${WS}/rooms/${room}/ws?role=remote&token=${rt}&exp=${exps[room]}&s=${k}`); w.addEventListener("open", () => res(w)); w.addEventListener("close", (e) => (w.code = e.code)); });
  assert.equal(await until(() => legacy.code, 20000), 4003);
  assert.equal(r1.readyState, 1);
  assert.equal((await fetch(`${BASE}/rooms/${room}/ws?role=remote&t=${rt}&exp=${exps[room]}`)).status, 401);
  screen.close(); r1.close();
});

test("p. thumbs: 잘못된 요청·응답은 버리고, 정상이면 그대로 전달하며 저장하지 않음", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const remote = await open(room, "remote", rt);
  const jpg = "data:image/jpeg;base64,AAAA";
  for (const bad of [{ from: 1, n: 9 }, { from: 0, n: 1 }, { from: 1, n: 0 }, { from: 1, n: "2" }, { from: 1.5, n: 1 }, { from: 1, n: 2, big: true }, { from: 1, n: 1, big: false }]) remote.send(JSON.stringify({ t: "thumbs", ...bad }));
  remote.send('{"t":"thumbs","from":3,"n":8}');
  assert.deepEqual(await until(() => screen.queue.find((m) => m.t === "thumbs")), { t: "thumbs", from: 3, n: 8 });
  assert.equal(screen.queue.filter((m) => m.t === "thumbs").length, 1);
  await sleep(1100);
  remote.send('{"t":"thumbs","from":5,"n":1,"big":true,"x":1}');
  assert.deepEqual(await until(() => screen.queue.find((m) => m.t === "thumbs" && m.big)), { t: "thumbs", from: 5, n: 1, big: true });
  const png = "data:image/png;base64,AAAA", ok = { page: 2, img: jpg };
  for (const list of [[], Array(9).fill(ok), [{ page: 1, img: png }], [{ page: 0, img: jpg }], [{ page: 1, img: jpg + "A".repeat(60000) }], [null], "x"]) screen.send(JSON.stringify({ t: "thumbs", list }));
  screen.send(JSON.stringify({ t: "thumbs", list: [{ ...ok, extra: 1 }, { page: 3, img: jpg }] }));
  assert.deepEqual(await until(() => remote.queue.find((m) => m.t === "thumbs")), { t: "thumbs", list: [ok, { page: 3, img: jpg }] });
  assert.equal(remote.queue.filter((m) => m.t === "thumbs").length, 1);
  const r2 = await open(room, "remote", rt, await key(remote)); // 재접속해도 썸네일은 다시 오지 않음
  await sleep(300);
  assert.equal(r2.queue.some((m) => m.t === "thumbs"), false);
  screen.close(); r2.close();
});

test("q. ptr: 0~1 유한 숫자 좌표만 소수 3자리로 전달, 좌표 없으면 끄기, 저장 안 함", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const remote = await open(room, "remote", rt);
  const got = () => screen.queue.filter((m) => m.t === "ptr");
  for (const bad of ['{"t":"ptr","x":1.5,"y":0.5}', '{"t":"ptr","x":-0.1,"y":0.5}', '{"t":"ptr","x":"0.5","y":0.5}', '{"t":"ptr","x":null,"y":0.5}', '{"t":"ptr","x":0.5}', '{"t":"ptr","y":0.5}']) remote.send(bad);
  remote.send('{"t":"ptr","x":0.123456,"y":1}');
  assert.deepEqual(await until(() => got()[0]), { t: "ptr", x: 0.123, y: 1 });
  remote.send('{"t":"ptr"}');
  assert.deepEqual(await until(() => got()[1]), { t: "ptr" });
  assert.equal(got().length, 2);
  screen.send('{"t":"ptr","x":0.5,"y":0.5}'); // PC가 보낸 ptr은 무시
  const r2 = await open(room, "remote", rt, await key(remote));
  await sleep(300);
  assert.equal(r2.queue.some((m) => m.t === "ptr"), false);
  screen.close(); r2.close();
});

test("r. handoff: 1회용 h로만 넘겨받고(옛 폰은 4009 handoff), 재사용·취소 뒤·틀린 h는 4003", async () => {
  const withH = (room, rt, h) => new Promise((res, rej) => {
    const ws = new WebSocket(`${WS}/rooms/${room}/ws?role=remote&token=${rt}&exp=${exps[room]}${h ? "&h=" + h : ""}`);
    ws.queue = []; ws.addEventListener("message", (e) => ws.queue.push(JSON.parse(e.data)));
    ws.addEventListener("close", (e) => { ws.code = e.code; ws.reason = e.reason; });
    ws.addEventListener("open", () => res(ws)); ws.addEventListener("error", () => rej(new Error("ws error")));
  });
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const a = await open(room, "remote", rt);
  const ka = await key(a);
  screen.send('{"t":"handoff"}'); // PC가 보낸 handoff는 무시
  await sleep(200);
  const pre = await withH(room, rt); // 창이 없으면 h 없는 접속은 4003
  assert.equal(await until(() => pre.code, 20000), 4003);
  a.send('{"t":"handoff"}');
  const { h, until: u } = await until(() => a.queue.find((m) => m.t === "handoff"));
  assert.match(h, /^[0-9a-f]{32}$/); assert.ok(u > Date.now() && u <= Date.now() + 120000);
  assert.equal(screen.queue.some((m) => m.t === "handoff"), false); // 서버가 PC로 전달하지 않음
  const bad = await withH(room, rt, "0".repeat(32));
  assert.equal(await until(() => bad.code, 20000), 4003);
  const none = await withH(room, rt);
  assert.equal(await until(() => none.code, 20000), 4003);
  assert.equal(a.readyState, 1);
  const b = await withH(room, rt, h);
  assert.ok(await key(b));
  const ac = await until(() => a.code, 20000); assert.equal(ac, 4009);
  assert.ok(await until(() => screen.queue.find((m) => m.t === "paired")));
  const c = await withH(room, rt, h); // 1회용
  assert.equal(await until(() => c.code, 20000), 4003);
  const old = await open(room, "remote", rt, ka); // 옛 폰의 키는 무효
  assert.equal(await until(() => old.code, 20000), 4003);
  // 취소(off) 뒤에는 h를 써도 4003, 새로 만들면 이전 h는 무효
  b.send('{"t":"handoff"}'); const h1 = (await until(() => b.queue.find((m) => m.t === "handoff"))).h;
  b.send('{"t":"handoff","off":true}'); await sleep(200);
  const d = await withH(room, rt, h1);
  assert.equal(await until(() => d.code, 20000), 4003);
  b.send('{"t":"handoff"}'); await until(() => b.queue.filter((m) => m.t === "handoff").length === 2);
  b.send('{"t":"handoff"}'); const h3 = await until(() => b.queue.filter((m) => m.t === "handoff")[2]?.h);
  const e = await withH(room, rt, h1);
  assert.equal(await until(() => e.code, 20000), 4003);
  const f = await withH(room, rt, h3);
  assert.ok(await key(f));
  screen.close(); f.close();
});

test("s. state sg(단계 번호·수): 길이 2 정수 1~1000, 첫째 ≤ 둘째만 전달, 저장 안 함", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const remote = await open(room, "remote", rt);
  const st1 = (sg) => JSON.stringify({ t: "state", page: 1, total: 3, black: false, sg });
  for (const bad of [[3, 2], [1], ["1", 2], [0, 2], [1, 1001], [1, 2, 3], "x", null]) screen.send(st1(bad));
  screen.send(st1([1, 2]));
  await until(() => remote.queue.filter((m) => m.t === "state").length === 9);
  const all = remote.queue.filter((m) => m.t === "state");
  assert.ok(all.slice(0, 8).every((m) => m.sg === undefined && m.page === 1));
  assert.deepEqual(all[8].sg, [1, 2]);
  // nx(다음 장 번호, #89): 1~total 정수만
  for (const nx of [0, 4, 1.5, "2"]) screen.send(JSON.stringify({ t: "state", page: 1, total: 3, black: false, nx }));
  screen.send(JSON.stringify({ t: "state", page: 1, total: 3, black: false, nx: 3 }));
  await until(() => remote.queue.filter((m) => m.t === "state").length === 14);
  const nxs = remote.queue.filter((m) => m.t === "state").slice(9).map((m) => m.nx);
  assert.deepEqual(nxs, [undefined, undefined, undefined, undefined, 3]);
  const r2 = await open(room, "remote", rt, await key(remote));
  assert.equal((await until(() => r2.queue.find((m) => m.t === "state"))).sg, undefined);
  screen.close(); r2.close();
});

// 마지막에 둠: 이 IP의 방 생성 한도를 소진함
// 테스트 서버(--env test)는 한도가 크므로 운영 설정 서버에서 RATE_LIMIT_TEST=1로만 실행
test("n. POST /rooms?src=x·smoke·uptime(#108, room_probe로 집계)도 같은 형식으로 200", async () => {
  for (const src of ["sample", "after_sample", "smoke", "uptime", "x"]) {
    const r = await fetch(`${BASE}/rooms?src=${src}`, { method: "POST" });
    assert.equal(r.status, 200);
    assert.match((await r.json()).room, /^[0-9a-f]{16}$/);
  }
});

test("11. 같은 IP가 1분에 방을 30개 넘게 만들면 429", { skip: !process.env.RATE_LIMIT_TEST }, async () => {
  const codes = [];
  for (let i = 0; i < 40; i++) codes.push((await fetch(`${BASE}/rooms`, { method: "POST" })).status);
  assert.ok(codes.includes(429), `429 없음: ${codes.join(",")}`);
});

test("r2. 폰의 handoff가 PC의 repair 창을 덮어쓰지 않음: repair 중에도 PC의 h로 새 폰이 붙음", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const a = await open(room, "remote", rt);
  await key(a);
  const h = await repairH(screen);
  a.send('{"t":"handoff"}'); await until(() => a.queue.find((m) => m.t === "handoff"));
  const b = await approved(room, rt, screen, h);
  assert.ok(await until(() => b.queue.find((m) => m.t === "peer")), "repair 창으로 새 폰이 짝지어져야 함");
  screen.close(); b.close();
});

test("u. 넘겨받기(#100): 예전 QR(h 없음)·틀린 h는 4003, h는 1회용, 대기 폰은 조작 못 하고 노트 못 받음, 거부·시간초과면 4003 denied로 기존 폰 유지", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const a = await open(room, "remote", rt);
  await key(a);
  const h = await repairH(screen);
  assert.match(h, /^[0-9a-f]{32}$/);
  const bad = await Promise.all(["", "0".repeat(32)].map((x) => openH(room, rt, x)));
  for (const o of bad) assert.equal(await until(() => o.code, 40000), 4003);
  const w = await openH(room, rt, h);
  assert.ok(await until(() => w.queue.find((m) => m.t === "wait")));
  const { id } = await until(() => screen.queue.findLast((m) => m.t === "ask" && m.on));
  const h2 = (await until(() => screen.queue.filter((m) => m.t === "repair")[1]))?.h; // 쓴 h는 바로 새 h로 바뀜
  assert.ok(h2 && h2 !== h);
  const again = await openH(room, rt, h); // 같은 h 재사용
  const busy = await openH(room, rt, h2); // 맞는 새 h라도 묻는 중이면 거절(한 번에 한 폰)
  assert.deepEqual(await until(() => busy.queue.find((m) => m.t === "denied")), { t: "denied", busy: true });
  assert.equal(busy.queue.some((m) => m.t === "wait"), false);
  screen.send(JSON.stringify({ t: "ask", ok: true, id: "0".repeat(16) })); // 다른 id로는 허용 안 됨
  screen.send(JSON.stringify({ t: "ask", ok: true })); // id 없는 답(옛 PC)도
  w.send('{"t":"next"}');
  screen.send(JSON.stringify({ t: "state", page: 2, total: 5, black: false, notes: "비밀 노트" }));
  await until(() => a.queue.find((m) => m.t === "state"));
  await sleep(200);
  assert.equal(screen.queue.some((m) => m.t === "next"), false);
  assert.equal(w.queue.some((m) => m.t === "state" && m.notes), false);
  await sleep(300);
  assert.equal(w.queue.some((m) => m.t === "paired"), false);
  screen.send(JSON.stringify({ t: "ask", ok: false, id }));
  assert.deepEqual(await until(() => w.queue.find((m) => m.t === "denied")), { t: "denied" });
  assert.equal(a.readyState, 1);
  a.send('{"t":"next"}'); assert.ok(await until(() => screen.queue.find((m) => m.t === "next")));
  // 시간초과: 30초 안에 답이 없으면 4003 denied, PC 확인창 닫힘
  const w2 = await openH(room, rt, h2);
  assert.ok(await until(() => w2.queue.find((m) => m.t === "wait")));
  assert.ok(await until(() => w2.queue.find((m) => m.t === "denied"), 40000)); // 30초 뒤
  // 닫힘 코드는 로컬 wrangler에서 대기 타이머가 끝난 뒤에야 닿아 마지막에 한꺼번에 확인
  for (const [ws, r] of [[w, "denied"], [w2, "denied"], [busy, "busy"], [again, "paired"]]) { assert.equal(await until(() => ws.code, 40000), 4003); assert.equal(ws.reason, r); }
  const id2 = screen.queue.findLast((m) => m.t === "ask" && m.on)?.id;
  assert.ok(id2 && id2 !== id);
  assert.ok(screen.queue.some((m) => m.t === "ask" && !m.on && m.id === id2));
  assert.equal(a.readyState, 1);
  screen.close(); a.close();
});

test("e. 오류 이름 수집: 목록 밖 이름은 other로 204, 잘못된 화면·모양·긴 본문은 400", async () => {
  const post = async (b) => (await fetch(`${BASE}/err`, { method: "POST", body: typeof b === "string" ? b : JSON.stringify(b) })).status;
  assert.equal(await post({ n: "TypeError", at: "pc" }), 204);
  assert.equal(await post({ n: "AbortError", at: "remote" }), 204);
  assert.equal(await post({ n: "john@example.com", at: "pc" }), 204); // other로 셈
  assert.equal(await post({ n: "toString", at: "pc" }), 204);
  for (const b of [{ n: "TypeError", at: "x" }, { n: "TypeError" }, { n: 1, at: "pc" }, "not json", JSON.stringify({ n: "TypeError", at: "pc", m: "x".repeat(100) })])
    assert.equal(await post(b), 400, JSON.stringify(b));
});

test("ai. AI 대본: 테스트 환경은 설정이 없어 GET 404·POST 503, 토큰이 틀리면 401, 장 목록이 틀리면 400, 다른 Origin 403", async () => {
  assert.equal((await fetch(`${BASE}/script`)).status, 404);
  const r = await newRoom();
  const post = async (b, h = { "CF-Connecting-IP": ipN() }) => (await fetch(`${BASE}/script`, { method: "POST", headers: h, body: JSON.stringify({ room: r.room, exp: r.exp, token: r.screen, lang: "ko", slides: [{ n: 1, text: "제목", note: "" }], ...b }) })).status;
  assert.equal(await post({}), 409); // #101: 폰이 짝지어지지 않은 방은 거절
  const remote = await open(r.room, "remote", r.remote);
  await key(remote);
  assert.equal(await post({}), 503);
  assert.equal(await post({ token: r.remote }), 401);
  assert.equal(await post({ exp: r.exp + 1 }), 401);
  assert.equal(await post({ slides: [] }), 400);
  assert.equal(await post({ slides: [{ n: 1, text: "x".repeat(2001) }] }), 400);
  assert.equal(await post({ total: 0 }), 400); // #82: total·ctx 검사
  assert.equal(await post({ ctx: [{ n: 2, text: "x".repeat(301) }] }), 400);
  assert.equal(await post({ total: 3, ctx: [{ n: 2, text: "다음" }] }), 503);
  // #110 대본 장 매칭: 같은 경로·같은 한도. 입력 검사(400), 큰 본문(413), 설정 없음(503)
  const m = (b) => post({ mode: "match", slides: ["1장", "2장"], paras: ["첫 문단", "둘째 문단"], ...b });
  assert.equal(await m({}), 503);
  assert.equal(await m({ paras: [] }), 400);
  assert.equal(await m({ paras: ["x".repeat(2001)] }), 400);
  assert.equal(await m({ slides: Array(121).fill("") }), 400);
  assert.equal(await m({ slides: [{ n: 1, text: "옛 모양" }] }), 400);
  assert.equal(await m({ paras: Array(400).fill("가".repeat(2000)) }), 413);
  assert.equal(await post({}, { Origin: "https://evil.example" }), 403);
  // #106: Content-Length 없이(청크) MAX_BODY를 넘기면 읽다가 413
  // fetch는 서버가 먼저 답하고 끊으면 Node 22에서 오류를 던져, 응답만 보는 http 요청으로 확인
  const { request } = await import(BASE.startsWith("https") ? "node:https" : "node:http");
  const st = await new Promise((ok, no) => {
    let done = false;
    const rq = request(`${BASE}/script`, { method: "POST", headers: { "Transfer-Encoding": "chunked" } }, (r) => { done = true; ok(r.statusCode); r.resume(); });
    rq.on("error", (e) => { if (!done) no(e); });
    // 조금씩 천천히 보내 서버가 받은 걸 다 읽은 뒤 닫게 함(안 읽힌 데이터가 남으면 리눅스가 RST로 응답까지 버림)
    (async () => { for (let i = 0; i < 80 && !done; i++) { rq.write(new Uint8Array(65536)); await new Promise((t) => setTimeout(t, 15)); } if (!done) rq.end(); })();
  });
  assert.equal(st, 413);
  remote.close();
});

test("ai3. AI 한도(#101): 같은 IP는 하루 AI_IP_DAILY회(테스트 3)까지, 다른 IP는 그대로. 방당 12회", async () => {
  const r = await newRoom();
  const remote = await open(r.room, "remote", r.remote);
  await key(remote);
  const post = async (ip) => (await fetch(`${BASE}/script`, { method: "POST", headers: { "CF-Connecting-IP": ip }, body: JSON.stringify({ room: r.room, exp: r.exp, token: r.screen, lang: "ko", slides: [{ n: 1, text: "제목", note: "" }] }) })).status;
  const ip = ipN();
  for (let i = 0; i < 3; i++) assert.equal(await post(ip), 503);
  assert.equal(await post(ip), 429);
  // IPv6는 /64로 묶임: 뒤 64비트만 다르면 같은 사람
  const v6 = `2001:db8:${(Math.random() * 65535) | 0}:1::`;
  for (let i = 0; i < 3; i++) assert.equal(await post(v6 + (i + 1)), 503);
  assert.equal(await post(v6 + "ff"), 429);
  for (let i = 0; i < 4; i++) assert.equal(await post(ipN()), 503); // 방당 12회째까지(IP 한도로 막힌 2번도 방 횟수엔 셈)
  assert.equal(await post(ipN()), 429);
  remote.close();
});

// 6자리 연결 코드(#31). 테스트 환경은 코드 수명 5초(wrangler.toml env.test). IP는 CF-Connecting-IP로 테스트마다 따로
const newCode = async (r, token = r.screen) => fetch(`${BASE}/codes`, { method: "POST", headers: { "CF-Connecting-IP": ipN() }, body: JSON.stringify({ room: r.room, exp: r.exp, token }) });
const claim = (code, ip) => fetch(`${BASE}/codes/claim`, { method: "POST", headers: { "CF-Connecting-IP": ip }, body: JSON.stringify({ code }) });
const ipN = () => `10.${Math.random() * 255 | 0}.${Math.random() * 255 | 0}.${Math.random() * 255 | 0}`;
const wrong = (c) => String((Number(c) + 1) % 1000000).padStart(6, "0");

test("ai2. 폰의 ai 요청은 PC로, PC의 ais 상태는 검사 뒤 폰으로(이상한 s·a는 버림) (#73)", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const remote = await open(room, "remote", rt);
  remote.send(JSON.stringify({ t: "ai", x: 1 }));
  assert.deepEqual(await until(() => screen.queue.find((m) => m.t === "ai")), { t: "ai" });
  for (const bad of [{ t: "ais", s: "hack" }, { t: "ais", s: "done", a: -1 }, { t: "ais", s: "done", a: 1.5 }, { t: "ais" }]) screen.send(JSON.stringify(bad));
  screen.send(JSON.stringify({ t: "ais", s: "done", a: 3, extra: "x" }));
  const got = await until(() => remote.queue.find((m) => m.t === "ais"));
  assert.deepEqual(got, { t: "ais", s: "done", a: 3 });
  await sleep(200);
  assert.equal(remote.queue.filter((m) => m.t === "ais").length, 1);
  screen.close(); remote.close();
});

test("t1. 코드: screen 토큰으로만 발급, 맞는 코드는 QR과 같은 remote 토큰을 주고 한 번 쓰면 폐기", async () => {
  const r = await newRoom();
  assert.equal((await newCode(r, r.remote)).status, 401);
  const { code } = await (await newCode(r)).json();
  assert.match(code, /^\d{6}$/);
  const ip = ipN(), res = await claim(code, ip);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { room: r.room, exp: r.exp, remote: r.remote });
  assert.equal((await claim(code, ip)).status, 404);
  assert.equal((await claim("12345", ip)).status, 400);
  const remote = await open(r.room, "remote", r.remote);
  assert.ok(await key(remote));
  remote.close();
});

test("t2. 코드 무작위 대입: 같은 IP가 10번 틀리면 맞는 코드도 429, 다른 IP는 그대로", async () => {
  const r = await newRoom();
  const { code } = await (await newCode(r)).json();
  const ip = ipN();
  for (let i = 0; i < 10; i++) assert.equal((await claim(wrong(code), ip)).status, 404);
  assert.equal((await claim(code, ip)).status, 429);
  assert.equal((await claim(code, ipN())).status, 200);
});

test("t3. 코드 만료: 수명(테스트 5초)이 지나면 404", async () => {
  const r = await newRoom();
  const { code, ms } = await (await newCode(r)).json();
  assert.ok(ms > 0 && ms <= 5000);
  await sleep(ms + 300);
  assert.equal((await claim(code, ipN())).status, 404);
});

test("t5. 코드 발급(#101): 다른 Origin 403, 같은 IP는 1분 30회까지 그다음 429", async () => {
  const r = await newRoom(), ip = ipN();
  const issue = (h) => fetch(`${BASE}/codes`, { method: "POST", headers: h, body: JSON.stringify({ room: r.room, exp: r.exp, token: r.screen }) });
  assert.equal((await issue({ Origin: "https://evil.example", "CF-Connecting-IP": ip })).status, 403);
  const st = [];
  for (let i = 0; i < 31; i++) st.push((await issue({ "CF-Connecting-IP": ip })).status);
  assert.deepEqual(st, [...Array(30).fill(200), 429]);
});

test("t6. 코드 대입(#101): IPv6는 /48로 묶어 셈(다른 /64라도 합쳐 10회), 다른 /48은 그대로", async () => {
  const r = await newRoom();
  const { code } = await (await newCode(r)).json();
  const p48 = `2001:db8:${(Math.random() * 65535) | 0}:`;
  for (let i = 0; i < 10; i++) assert.equal((await claim(wrong(code), `${p48}${i + 1}::1`)).status, 404);
  assert.equal((await claim(code, `${p48}ff::1`)).status, 429);
  assert.equal((await claim(code, `2001:db9:${(Math.random() * 65535) | 0}::1`)).status, 200);
});

test("t7. 코드 나누기(#103): 코드 첫 자리는 방마다 정해지고 모두 찾아지며, 첫 자리가 달라도 한 IP의 틀린 시도는 합쳐 10회", async () => {
  for (let k = 0; k < 6; k++) {
    const r = await newRoom(), { code: c1 } = await (await newCode(r)).json(), { code: c2 } = await (await newCode(r)).json();
    assert.equal(c1[0], String(parseInt(r.room.slice(0, 8), 16) % 10));
    assert.equal(c2[0], c1[0]);
    assert.equal((await claim(c1, ipN())).status, 404); // 다시 발급하면 이전 코드 무효
    assert.equal((await claim(c2, ipN())).status, 200);
  }
  const r = await newRoom(), { code } = await (await newCode(r)).json(), ip = ipN();
  for (let d = 0; d < 10; d++) assert.equal((await claim(`${d}99999`.replace(code, "000000"), ip)).status, 404);
  assert.equal((await claim(code, ip)).status, 429);
});

test("t8. 동시 대입: 같은 IP가 틀린 코드 30개를 한꺼번에 보내도 404는 10개까지, 나머지는 429이고 맞는 코드도 429", async () => {
  const r = await newRoom(), { code } = await (await newCode(r)).json(), ip = ipN();
  const st = await Promise.all(Array.from({ length: 30 }, (_, i) => claim(String((Number(code) + 1 + i) % 1000000).padStart(6, "0"), ip).then((x) => x.status)));
  assert.ok(st.filter((x) => x === 404).length <= 10, st.join(","));
  assert.equal(st.filter((x) => x === 404).length + st.filter((x) => x === 429).length, 30);
  assert.equal((await claim(code, ip)).status, 429);
});

test("t4. 코드는 짝짓기 전까지만: QR 폰이 붙으면 410, 다시 발급하면 이전 코드 무효, repair 창에선 다시 됨", async () => {
  const r = await newRoom();
  const { code: c1 } = await (await newCode(r)).json();
  const { code: c2 } = await (await newCode(r)).json();
  assert.equal((await claim(c1, ipN())).status, 404);
  const screen = await open(r.room, "screen", r.screen);
  const remote = await open(r.room, "remote", r.remote);
  await key(remote);
  assert.equal((await claim(c2, ipN())).status, 410);
  const h = await repairH(screen);
  const { code: c3 } = await (await newCode(r)).json();
  const res = await claim(c3, ipN());
  assert.equal(res.status, 200);
  assert.equal((await res.json()).h, h); // 코드로 와도 PC 허용을 거치도록 같은 h(#100)
  screen.close(); remote.close();
});

// 맨 끝에 둔다: 한 첫 자리의 전체 실패 한도를 10분 동안 채움. 같은 서버로 10분 안에 다시 돌리면 그 자리를 쓰는 앞 테스트가 429일 수 있음(서버 저장소를 지우고 다시)
test("t9. 전체 실패 한도(#101, 테스트 60)에 닿으면 이번 창에 틀린 적 있는 IP만 429, 처음 시도하는 IP는 그대로, 최후 한도(120)면 모두 429", async () => {
  const r = await newRoom(), { code } = await (await newCode(r)).json();
  const other = (i) => code[0] + String((Number(code.slice(1)) + 1 + i) % 100000).padStart(5, "0"); // 같은 첫 자리의 틀린 코드
  for (let i = 0; i < 60; i++) assert.equal((await claim(other(i), ipN())).status, 404);
  const ip = ipN();
  assert.equal((await claim(other(99), ip)).status, 404); // 한도 뒤라도 처음 시도는 받음
  assert.equal((await claim(code, ip)).status, 429); // 이미 틀린 IP는 맞는 코드도 429
  assert.equal((await claim(code, ipN())).status, 200); // 새 IP는 통과
  // 최후 한도(테스트 120)에 닿으면 처음 IP도 모두 429. 앞 테스트가 이 자리에 틀린 수만큼 일찍 닿음
  let n = 0;
  while ((await claim(other(100 + n), ipN())).status === 404) assert.ok(++n <= 59);
  const { code: c2 } = await (await newCode(r)).json();
  assert.equal((await claim(c2, ipN())).status, 429);
});
