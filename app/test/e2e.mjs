// 크롬 헤드리스(CDP)로 노트 추출(PDF·PPTX)·썸네일 확인: node test/e2e.mjs
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromePath } from "./chrome.mjs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, extname } from "node:path";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript" };
const srv = createServer(async (q, r) => {
  try { const b = await readFile(join(root, q.url.split("?")[0])); r.writeHead(200, { "content-type": types[extname(q.url)] || "application/octet-stream" }); r.end(b); }
  catch { r.writeHead(404); r.end(); }
});
await new Promise(resolve => srv.listen(0, "127.0.0.1", resolve));
const port = srv.address().port;
const chrome = spawn(chromePath,
  ["--headless=new", "--remote-debugging-port=9333", "--user-data-dir=" + join(root, "test/.chrome-profile"), `http://127.0.0.1:${port}/test/e2e.html`], { stdio: "ignore" });
const done = (code) => { chrome.kill(); srv.close(); process.exit(code); };
try {
  await new Promise((r) => setTimeout(r, 8000));
  const tabs = await (await fetch("http://127.0.0.1:9333/json")).json();
  const ws = new WebSocket(tabs.find((t) => t.url.includes("e2e.html")).webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const got = await new Promise((r) => {
    ws.onmessage = (e) => r(JSON.parse(e.data).result.result.value);
    ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: "JSON.stringify(window.result)", returnByValue: true } }));
  });
  const res = JSON.parse(got);
  console.log(JSON.stringify(res));
  assert.deepEqual(res.groups, [1, 2]); // #37 2·3장은 접두가 같은 단계
  assert.equal(res.links, 1);
  assert.equal(res.isNote, true);
  assert.deepEqual(res.notes, ["Note A1\nNote A2", "Note B1"]);
  // 크롬 --print-to-pdf 한글 노트 페이지: 글자마다 따로 나와도 띄어쓰기만 남아야 함(#42)
  assert.deepEqual(res.ko, ["안녕하세요 여러분, 오늘 발표를 시작하겠습니다.\n첫 번째 노트 둘째 줄입니다. Hello world note.", "두 번째 장의 노트입니다. 감사합니다."]);
  assert.deepEqual(res.pptx, ["First note line 1\nFirst note line 2", "Second slide note"]);
  assert.ok(res.thumbOk && res.noThumbAfterLast);
  console.log("e2e OK");
  done(0);
} catch (e) { console.error("e2e FAIL", e); done(1); }
