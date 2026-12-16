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
    const r = await fetch(`${BASE}/rooms/${room}/ws?role=remote&t=${token}&exp=${e}`);
    assert.equal(r.status, 401);
  }
  assert.equal((await fetch(`${BASE}/rooms/${room}/ws?role=remote&t=${token}`)).status, 401);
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

test("3. 잘못된 토큰 401 (Worker 단계)", async () => {
  const { room } = await newRoom();
  const r = await fetch(`${BASE}/rooms/${room}/ws?role=remote&t=${"0".repeat(32)}`);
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

test("8. 잘못된 state(긴 notes, 잘못된 thumb, black 누락) 무시, 정상 notes·thumb는 전달", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const remote = await open(room, "remote", rt);
  const ok = { t: "state", page: 1, total: 2, black: false };
  const thumb = "data:image/jpeg;base64,AAAA";
  for (const bad of [{ ...ok, notes: "x".repeat(8001) }, { ...ok, notes: 5 }, { ...ok, thumb: "data:image/png;base64,AA" },
    { ...ok, thumb: "data:image/jpeg;base64," + "A".repeat(60000) }, { page: 1, total: 2 }]) screen.send(JSON.stringify(bad));
  await sleep(300);
  assert.equal(remote.queue.filter((m) => m.t === "state").length, 0);
  screen.send(JSON.stringify({ ...ok, notes: "n", thumb }));
  assert.deepEqual(await until(() => remote.queue.find((m) => m.t === "state")), { ...ok, notes: "n", thumb });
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
  assert.equal((await fetch(`${BASE}/rooms/${room}/ws?role=screen&t=${remote}&exp=${exp}`)).status, 401);
  assert.equal((await fetch(`${BASE}/rooms/${room}/ws?role=remote&t=${screen}&exp=${exp}`)).status, 401);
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
  const r5 = await open(room, "remote", rt);
  assert.ok(await key(r5));
  assert.equal(await until(() => r4.code, 20000), 4009); // 새 폰이 붙는 순간 교체
  assert.ok(await until(() => screen.queue.find((m) => m.t === "paired")));
  assert.equal(r5.readyState, 1);
  const r6 = await open(room, "remote", rt, k);
  assert.equal(await until(() => r6.code, 20000), 4003); // 옛 키는 무효
  screen.close(); r5.close();
});

test("m. repair 뒤 off를 보내면 키 없는 접속은 4003이고 기존 폰 유지, 옛 폰 재접속은 창을 소비하지 않음", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const r1 = await open(room, "remote", rt);
  const k = await key(r1);
  screen.send('{"t":"repair"}');
  screen.send('{"t":"repair","off":true}');
  await sleep(200);
  const r2 = await open(room, "remote", rt);
  assert.equal(await until(() => r2.code, 20000), 4003);
  assert.equal(r1.readyState, 1);
  screen.send('{"t":"repair"}');
  await sleep(200);
  const r3 = await open(room, "remote", rt, k); // 옛 폰이 맞는 키로 재접속: 대체만 되고 창은 남음
  assert.equal(await until(() => r1.code, 20000), 4009);
  const r4 = await open(room, "remote", rt);
  assert.ok(await key(r4));
  assert.equal(await until(() => r3.code, 20000), 4009);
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
  const r = await fetch(`${BASE}/rooms/${room}/ws?role=remote&t=${remote}&exp=${exps[room]}`, { headers: { Origin: "https://evil.example" } });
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
  await until(() => remote.queue.find((m) => m.t === "state"));
  assert.deepEqual(remote.queue.filter((m) => m.t === "state"), [{ ...ok, goal: 30 }]);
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
  await until(() => remote.queue.find((m) => m.t === "state"));
  assert.deepEqual(remote.queue.filter((m) => m.t === "state"), [{ ...ok, title: "x".repeat(80) }]);
  screen.close(); remote.close();
});

test("o. 세션 키: 구버전 파라미터 s도 받아 대체하고, 틀린 값은 4003", async () => {
  const { room, screen: st, remote: rt } = await newRoom();
  const screen = await open(room, "screen", st);
  const r1 = await open(room, "remote", rt);
  const k = await key(r1);
  const legacy = await new Promise((res) => { const w = new WebSocket(`${WS}/rooms/${room}/ws?role=remote&token=${rt}&exp=${exps[room]}&s=${k}`); w.addEventListener("open", () => res(w)); });
  assert.equal(await until(() => r1.code, 20000), 4009);
  assert.equal(legacy.readyState, 1);
  const r3 = await open(room, "remote", rt, "0".repeat(32));
  assert.equal(await until(() => r3.code, 20000), 4003);
  screen.close(); legacy.close();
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

// 마지막에 둠: 이 IP의 방 생성 한도를 소진함
// 테스트 서버(--env test)는 한도가 크므로 운영 설정 서버에서 RATE_LIMIT_TEST=1로만 실행
test("n. POST /rooms?src=x도 같은 형식으로 200", async () => {
  for (const src of ["sample", "after_sample", "x"]) {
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
