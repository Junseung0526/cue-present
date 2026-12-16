import { test } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.BASE || "http://127.0.0.1:8787";
const WS = BASE.replace(/^http/, "ws");

const exps = {}; // room -> exp
const open = (room, role, t, exp = exps[room]) => new Promise((res, rej) => {
  const ws = new WebSocket(`${WS}/rooms/${room}/ws?role=${role}&t=${t}&exp=${exp}`);
  ws.queue = [];
  ws.addEventListener("message", (e) => ws.queue.push(JSON.parse(e.data)));
  ws.addEventListener("open", () => res(ws));
  ws.addEventListener("error", () => rej(new Error("ws error")));
});
const closed = (ws) => new Promise((res) => ws.addEventListener("close", (e) => res(e.code)));
const until = async (f, ms = 2000) => { const s = Date.now(); while (Date.now() - s < ms) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 20)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const newRoom = async () => { const r = await (await fetch(`${BASE}/rooms`, { method: "POST" })).json(); exps[r.room] = r.exp; return r; };

test("1. 방 생성: room 16hex, token 128비트(32hex)", async () => {
  const { room, token } = await newRoom();
  assert.match(room, /^[0-9a-f]{16}$/);
  assert.match(token, /^[0-9a-f]{32}$/);
});

test("10. exp 조작·누락 토큰 401, exp는 약 4시간 뒤", async () => {
  const { room, token, exp } = await newRoom();
  assert.ok(Math.abs(exp - (Date.now() / 1000 + 4 * 3600)) < 60);
  for (const e of [exp + 1000, exp - 1, 1, "", "x"]) {
    const r = await fetch(`${BASE}/rooms/${room}/ws?role=remote&t=${token}&exp=${e}`);
    assert.equal(r.status, 401);
  }
  assert.equal((await fetch(`${BASE}/rooms/${room}/ws?role=remote&t=${token}`)).status, 401);
});

test("2. remote next -> screen 수신, screen state -> remote 수신", async () => {
  const { room, token } = await newRoom();
  const screen = await open(room, "screen", token);
  const remote = await open(room, "remote", token);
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
  const { room, token } = await newRoom();
  const screen = await open(room, "screen", token);
  const r1 = await open(room, "remote", token);
  const c1 = closed(r1);
  const r2 = await open(room, "remote", token);
  assert.equal(await c1, 4009);
  assert.equal(r2.readyState, 1);
  r2.send('{"t":"next"}');
  assert.deepEqual(await until(() => screen.queue.find((m) => m.t === "next")), { t: "next" });
  screen.close(); r2.close();
});

test("5. 허용 외 메시지 무시", async () => {
  const { room, token } = await newRoom();
  const screen = await open(room, "screen", token);
  const remote = await open(room, "remote", token);
  for (const bad of ['{"t":"evil"}', "not json", '{"t":"go","page":"x"}', '{"t":"go","page":-1}', '{"t":"state","page":1,"total":2}']) remote.send(bad);
  remote.send(JSON.stringify({ t: "go", page: 5, extra: "drop" }));
  assert.deepEqual(await until(() => screen.queue.find((m) => m.t === "go")), { t: "go", page: 5 });
  assert.deepEqual(screen.queue.filter((m) => m.t !== "hello").length, 1);
  screen.close(); remote.close();
});

test("6. 초당 10개 초과 시 연결 끊김", async () => {
  const { room, token } = await newRoom();
  const remote = await open(room, "remote", token);
  const c = closed(remote);
  for (let i = 0; i < 15; i++) remote.send('{"t":"next"}');
  assert.equal(await c, 1008);
});

test("7. black: boolean on만 허용, 그대로 전달", async () => {
  const { room, token } = await newRoom();
  const screen = await open(room, "screen", token);
  const remote = await open(room, "remote", token);
  for (const bad of ['{"t":"black"}', '{"t":"black","on":"yes"}', '{"t":"black","on":1}']) remote.send(bad);
  remote.send('{"t":"black","on":true}'); remote.send('{"t":"black","on":false}');
  await until(() => screen.queue.filter((m) => m.t === "black").length >= 2);
  assert.deepEqual(screen.queue.filter((m) => m.t === "black"), [{ t: "black", on: true }, { t: "black", on: false }]);
  screen.close(); remote.close();
});

test("8. 잘못된 state(긴 notes, 잘못된 thumb, black 누락) 무시, 정상 notes·thumb는 전달", async () => {
  const { room, token } = await newRoom();
  const screen = await open(room, "screen", token);
  const remote = await open(room, "remote", token);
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

test("9. 재접속 remote는 저장된 page/total/black만 받고, screen은 hello를 받음", async () => {
  const { room, token } = await newRoom();
  const screen = await open(room, "screen", token);
  screen.send(JSON.stringify({ t: "state", page: 4, total: 9, black: true, notes: "secret", thumb: "data:image/jpeg;base64,AA" }));
  await sleep(300);
  const remote = await open(room, "remote", token);
  assert.deepEqual(await until(() => remote.queue[0]), { t: "state", page: 4, total: 9, black: true });
  assert.deepEqual(await until(() => screen.queue.find((m) => m.t === "hello")), { t: "hello" });
  screen.close(); remote.close();
});

// 마지막에 둠: 이 IP의 방 생성 한도를 소진함
test("11. 같은 IP가 1분에 방을 30개 넘게 만들면 429", async () => {
  const codes = [];
  for (let i = 0; i < 40; i++) codes.push((await fetch(`${BASE}/rooms`, { method: "POST" })).status);
  assert.ok(codes.includes(429), `429 없음: ${codes.join(",")}`);
});
