import { test } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.BASE || "http://127.0.0.1:8787";
const WS = BASE.replace(/^http/, "ws");

const open = (room, role, t) => new Promise((res, rej) => {
  const ws = new WebSocket(`${WS}/rooms/${room}/ws?role=${role}&t=${t}`);
  ws.queue = [];
  ws.addEventListener("message", (e) => ws.queue.push(JSON.parse(e.data)));
  ws.addEventListener("open", () => res(ws));
  ws.addEventListener("error", () => rej(new Error("ws error")));
});
const closed = (ws) => new Promise((res) => ws.addEventListener("close", (e) => res(e.code)));
const until = async (f, ms = 2000) => { const s = Date.now(); while (Date.now() - s < ms) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 20)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const newRoom = async () => (await fetch(`${BASE}/rooms`, { method: "POST" })).json();

test("1. 방 생성: room 16hex, token 128비트(32hex)", async () => {
  const { room, token } = await newRoom();
  assert.match(room, /^[0-9a-f]{16}$/);
  assert.match(token, /^[0-9a-f]{32}$/);
});

test("2. remote next -> screen 수신, screen state -> remote 수신", async () => {
  const { room, token } = await newRoom();
  const screen = await open(room, "screen", token);
  const remote = await open(room, "remote", token);
  remote.send(JSON.stringify({ t: "next" }));
  assert.deepEqual(await until(() => screen.queue[0]), { t: "next" });
  screen.send(JSON.stringify({ t: "state", page: 3, total: 10 }));
  assert.deepEqual(await until(() => remote.queue[0]), { t: "state", page: 3, total: 10 });
  screen.close(); remote.close();
});

test("3. 잘못된 토큰 401 (Worker 단계)", async () => {
  const { room } = await newRoom();
  const r = await fetch(`${BASE}/rooms/${room}/ws?role=remote&t=${"0".repeat(32)}`);
  assert.equal(r.status, 401);
  await assert.rejects(open(room, "remote", "bad"));
});

test("4. 두 번째 remote 거절", async () => {
  const { room, token } = await newRoom();
  const r1 = await open(room, "remote", token);
  const r2 = await open(room, "remote", token);
  assert.equal(await closed(r2), 4009);
  assert.equal(r1.readyState, 1);
  r1.close();
});

test("5. 허용 외 메시지 무시", async () => {
  const { room, token } = await newRoom();
  const screen = await open(room, "screen", token);
  const remote = await open(room, "remote", token);
  for (const bad of ['{"t":"evil"}', "not json", '{"t":"go","page":"x"}', '{"t":"go","page":-1}', '{"t":"state","page":1,"total":2}']) remote.send(bad);
  remote.send(JSON.stringify({ t: "go", page: 5, extra: "drop" }));
  assert.deepEqual(await until(() => screen.queue[0]), { t: "go", page: 5 });
  assert.equal(screen.queue.length, 1);
  screen.close(); remote.close();
});

test("6. 초당 10개 초과 시 연결 끊김", async () => {
  const { room, token } = await newRoom();
  const remote = await open(room, "remote", token);
  const c = closed(remote);
  for (let i = 0; i < 15; i++) remote.send('{"t":"next"}');
  assert.equal(await c, 1008);
});
