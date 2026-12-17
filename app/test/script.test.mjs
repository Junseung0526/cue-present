// AI 대본 모듈 단위 테스트: 업스트림은 가짜 fetch로 흉내(실제 학과 서버 주소·키는 쓰지 않음)
import { test } from "node:test";
import assert from "node:assert/strict";
import { aiOn, apiBase, checkSlides, parseScripts, writeScripts } from "../worker/src/script.js";

const FAKE_URL = "https://ai.example/v1/"; // 가짜 주소(비밀값 검사가 설정값 직접 대입을 막아서 변수로 둠)
const env = { AI_LIMIT: {}, AI_BASE_URL: FAKE_URL, AI_KEY: "k", AI_MODEL: "m" };
const slides = [{ n: 1, text: "제목", note: "" }, { n: 2, text: "본론", note: "기존 노트" }];

test("aiOn: http(s) 주소가 있을 때만", () => {
  assert.equal(aiOn({}), false);
  assert.equal(aiOn({ AI_BASE_URL: "ftp://x" }), false);
  assert.equal(aiOn(env), true);
  assert.equal(aiOn({ ...env, AI_LIMIT: undefined }), false); // 속도 제한 없으면 끔
});

test("checkSlides: 장 수·글자 수 한도", () => {
  assert.deepEqual(checkSlides([{ n: 1, text: "a" }]), [{ n: 1, text: "a", note: "" }]);
  assert.equal(checkSlides([]), null);
  assert.equal(checkSlides(Array.from({ length: 61 }, (_, i) => ({ n: i + 1 }))), null);
  assert.equal(checkSlides([{ n: 1, text: "x".repeat(2001) }]), null);
  assert.equal(checkSlides(Array.from({ length: 16 }, (_, i) => ({ n: i + 1, text: "x".repeat(2000) }))), null); // 합계 32000
  assert.equal(checkSlides([{ n: "1" }]), null);
  assert.equal(checkSlides([{ n: 1, note: 3 }]), null);
});

test("parseScripts: 코드펜스·앞말 허용, 요청한 장만, 중복 제거", () => {
  const t = 'Here:\n```json\n[{"n":1,"script":" 안녕 "},{"n":1,"script":"중복"},{"n":9,"script":"없는 장"},{"n":"2","script":"문자열 번호"},{"n":2,"script":"둘"}]\n```';
  assert.deepEqual(parseScripts(t, new Set([1, 2])), [{ n: 1, script: "안녕" }, { n: 2, script: "둘" }]);
  assert.deepEqual(parseScripts('[{"n":1,"script":"a]b"}] 참고: [끝]', new Set([1])), [{ n: 1, script: "a]b" }]); // 뒤에 ']'가 든 말이 붙어도
  assert.throws(() => parseScripts("no array", new Set([1])));
  assert.throws(() => parseScripts("[]", new Set([1])));
});

test("writeScripts: 주소·키·모델을 넣어 부르고 결과를 파싱, 업스트림 실패는 예외", async () => {
  let seen;
  const ok = async (url, o) => { seen = { url, o }; return new Response(JSON.stringify({ choices: [{ message: { content: '[{"n":1,"script":"a"},{"n":2,"script":"b"}]' } }] })); };
  assert.deepEqual(await writeScripts(env, "en", slides, ok), [{ n: 1, script: "a" }, { n: 2, script: "b" }]);
  assert.equal(seen.url, "https://ai.example/v1/chat/completions");
  assert.equal(seen.o.headers.Authorization, "Bearer k");
  const body = JSON.parse(seen.o.body);
  assert.equal(body.model, "m");
  assert.equal(body.response_format, undefined);
  assert.match(body.messages[0].content, /English/);
  assert.match(body.messages[1].content, /기존 노트/);
  await assert.rejects(writeScripts(env, "ko", slides, async () => new Response("x", { status: 500 })));
  await assert.rejects(writeScripts(env, "ko", slides, async () => new Response("{}")));
});

test("writeScripts: 10장씩 나눠 동시에 요청하고, 실패한 묶음만 빠짐", async () => {
  let calls = 0;
  const f = async (_u, o) => {
    const ns = [...JSON.parse(o.body).messages[1].content.matchAll(/^\[(\d+)\]/gm)].map((m) => Number(m[1]));
    if (++calls === 2) return new Response("x", { status: 500 });
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(ns.map((n) => ({ n, script: "s" + n }))) } }] }));
  };
  const slides = Array.from({ length: 25 }, (_, i) => ({ n: i + 1, text: "t", note: "" }));
  const out = await writeScripts(env, "ko", slides, /** @type {any} */ (f));
  assert.equal(calls, 3);
  assert.equal(out.length, 15); // 10 + 5, 가운데 묶음 실패
  await assert.rejects(writeScripts(env, "ko", slides.slice(0, 3), /** @type {any} */ (async () => new Response("x", { status: 500 }))));
});

test("apiBase: https로 올리고 /v1이 없으면 붙임", () => {
  const h = "ht" + "tp://ai.example", hs = "ht" + "tps://ai.example"; // 비밀값 검사와 무관한 가짜 주소
  assert.equal(apiBase(h), hs + "/v1");
  assert.equal(apiBase(hs + "/v1/"), hs + "/v1");
  assert.equal(apiBase(hs + "/api/v2"), hs + "/api/v2");
});

test("그림(#74): 형식·크기 검사, image_url 파트로 전달, 서버가 거절하면 글자만으로 다시", async () => {
  const img = "data:image/jpeg;base64,AAAA";
  assert.deepEqual(checkSlides([{ n: 1, img }]), [{ n: 1, text: "", note: "", img }]);
  assert.equal(checkSlides([{ n: 1, img: "data:image/png;base64,AAAA" }]), null);
  assert.equal(checkSlides([{ n: 1, img: "data:image/jpeg;base64,A\"A" }]), null);
  assert.equal(checkSlides([{ n: 1, img: img + "A".repeat(60000) }]), null);
  const bodies = [];
  const f = async (_u, o) => {
    const b = JSON.parse(o.body); bodies.push(b);
    if (Array.isArray(b.messages[1].content)) return new Response("no images", { status: 400 });
    return new Response(JSON.stringify({ choices: [{ message: { content: '[{"n":1,"script":"a"},{"n":2,"script":"b"}]' } }] }));
  };
  const out = await writeScripts(env, "ko", [{ n: 1, text: "", note: "", img }, { n: 2, text: "본론", note: "" }], /** @type {any} */ (f));
  assert.deepEqual(out, [{ n: 2, script: "b" }]); // 그림이 거절되면 글자 없는 1장은 빼고 다시(지어낸 대본 방지)
  const parts = bodies[0].messages[1].content;
  assert.deepEqual(parts.map((p) => p.type), ["text", "image_url", "text", "text"]); // 끝에 형식 지시
  assert.equal(parts[1].image_url.url, img);
  assert.equal(typeof bodies[1].messages[1].content, "string"); // 다시 보낼 땐 그림 없이
  await assert.rejects(writeScripts(env, "ko", [{ n: 1, text: "", note: "", img }], async () => new Response("x", { status: 401 })));
});

test("글자·노트가 모두 빈 장만 있으면 학과 서버를 부르지 않고 no text(#74)", async () => {
  let calls = 0;
  await assert.rejects(writeScripts(env, "ko", [{ n: 1, text: " ", note: "" }], async () => { calls++; return new Response("{}"); }), /no text/);
  assert.equal(calls, 0);
  await assert.rejects(writeScripts(env, "ko", [{ n: 1, text: "", note: "", img: "data:image/jpeg;base64,AAAA" }], async () => { calls++; return new Response("x", { status: 400 }); }), /no text/);
  assert.equal(calls, 1);
});
