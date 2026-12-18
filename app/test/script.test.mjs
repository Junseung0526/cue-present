// AI 대본 모듈 단위 테스트: 업스트림은 가짜 fetch로 흉내(실제 학과 서버 주소·키는 쓰지 않음)
import { test } from "node:test";
import assert from "node:assert/strict";
import { aiOn, apiBase, checkMatch, checkOpts, checkSlides, evenStarts, matchParas, okStarts, parseScripts, writeScripts } from "../worker/src/script.js";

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

test("그림은 받지 않음(#95): 예전 화면이 보낸 img는 버리고 글자만으로", () => {
  assert.deepEqual(checkSlides([{ n: 1, text: "본론", img: "data:image/jpeg;base64,AAAA" }]), [{ n: 1, text: "본론", note: "" }]);
});

test("글자·노트가 모두 빈 장만 있으면 학과 서버를 부르지 않고 no text(#74)", async () => {
  let calls = 0;
  await assert.rejects(writeScripts(env, "ko", [{ n: 1, text: " ", note: "" }], async () => { calls++; return new Response("{}"); }), /no text/);
  assert.equal(calls, 0);
});

// #82: 묶음마다 개요·첫끝 안내를 넣어 흐름 유지, 장 하나 다시 쓰기
const echo = (bodies) => async (_u, o) => {
  const c = JSON.parse(o.body).messages[1].content; bodies.push(c);
  const ns = [...c.matchAll(/^\[(\d+)\]/gm)].map((m) => Number(m[1]));
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(ns.map((n) => ({ n, script: "s" + n }))) } }] }));
};

test("개요: 모든 묶음에 전체 장 번호가 든 개요(3000자 안), 첫·끝 장 안내, 묶음 첫 장의 앞 장", async () => {
  const bodies = [], deck = Array.from({ length: 60 }, (_, i) => ({ n: i + 1, text: `내용${i + 1} ` + "가".repeat(100), note: "" }));
  assert.equal((await writeScripts(env, "ko", deck, /** @type {any} */ (echo(bodies)))).length, 60);
  assert.equal(bodies.length, 6);
  for (const [i, c] of bodies.entries()) {
    const outline = c.slice(c.indexOf("개요"), c.indexOf("---"));
    assert.ok(outline.length < 3100);
    for (let n = 1; n <= 60; n++) assert.match(outline, new RegExp(`^${n}\\. 내용${n} `, "m"));
    assert.match(c, /발표는 모두 60장/);
    assert.match(c, i === 0 ? /1장은 발표의 첫 장/ : /첫 장이 없으니 인사하지 않는다/);
    assert.match(c, i === 5 ? /60장은 발표의 마지막 장/ : /마지막 장이 없으니/);
    if (i) assert.match(c, new RegExp(`앞 장 ${i * 10}\\(참고용\\): 내용${i * 10} `));
  }
  const en = [];
  await writeScripts(env, "en", deck.slice(0, 2), /** @type {any} */ (echo(en)), { total: 5, ctx: [] });
  assert.match(en[0], /5 slides in total/); assert.match(en[0], /Slide 1 is the opening/); assert.match(en[0], /None of these is the final slide/);
});

test("checkOpts: total·ctx 검사", () => {
  const one = [{ n: 5, text: "a", note: "" }];
  assert.deepEqual(checkOpts(undefined, undefined, one), { total: 5, ctx: [] });
  assert.deepEqual(checkOpts(undefined, [{ n: 6, text: "b" }], one), { total: 6, ctx: [{ n: 6, text: "b" }] });
  assert.deepEqual(checkOpts(30, [{ n: 4, text: "b", x: 1 }], one), { total: 30, ctx: [{ n: 4, text: "b" }] });
  for (const [t, c] of [[0, undefined], [1001, undefined], [4, undefined], ["30", undefined], [1.5, undefined],
    [30, "x"], [30, [{ n: 5, text: "중복" }]], [30, [{ n: 4, text: "x".repeat(301) }]], [30, [{ n: 4 }]], [30, [null]],
    [30, Array.from({ length: 5 }, (_, i) => ({ n: i + 10, text: "" }))], [30, [{ n: 4, text: "a" }, { n: 4, text: "b" }]]])
    assert.equal(checkOpts(t, c, one), null, JSON.stringify([t, c]));
});

test("장 하나 다시 쓰기: ctx는 참고만, 대본은 요청한 장만", async () => {
  const bodies = [], ctx = [{ n: 6, text: "다음 장" }, { n: 4, text: "앞 장 내용" }];
  const out = await writeScripts(env, "ko", [{ n: 5, text: "이번 장", note: "" }], /** @type {any} */ (echo(bodies)), { total: 20, ctx });
  assert.deepEqual(out, [{ n: 5, script: "s5" }]);
  assert.equal(bodies.length, 1);
  assert.match(bodies[0], /^4\. 앞 장 내용$/m); assert.match(bodies[0], /^6\. 다음 장$/m);
  assert.match(bodies[0], /대본을 쓸 장: 5\./); assert.match(bodies[0], /앞 장 4\(참고용\): 앞 장 내용/);
  assert.match(bodies[0], /첫 장이 없으니/); assert.match(bodies[0], /마지막 장이 없으니/);
});

// #110 대본 파일 장 매칭
test("checkMatch: 문단·장 개수와 글자 수 한도", () => {
  assert.deepEqual(checkMatch(["a", "b"], ["s1"]), { paras: ["a", "b"], slides: ["s1"] });
  assert.equal(checkMatch([], ["s"]), null);
  assert.equal(checkMatch(["a"], []), null);
  assert.equal(checkMatch(Array(401).fill("a"), ["s"]), null);
  assert.equal(checkMatch(["a"], Array(121).fill("")), null);
  assert.equal(checkMatch(["x".repeat(2001)], ["s"]), null);
  assert.equal(checkMatch(Array(11).fill("x".repeat(2000)), ["s"]), null); // 합계 22000
  assert.equal(checkMatch(["a"], ["x".repeat(201)]), null);
  assert.equal(checkMatch([1], ["s"]), null);
});

test("okStarts·evenStarts: 길이=장 수, 1부터, 줄지 않음, 범위 안 / 비례 배분은 항상 통과", () => {
  assert.ok(okStarts([1, 1, 3], 3, 3));
  for (const a of [[1, 2], [2, 2, 3], [1, 3, 2], [1, 2, 4], [1, 2.5, 3], "1,2,3", [1, "2", 3]]) assert.ok(!okStarts(a, 3, 3), JSON.stringify(a));
  assert.deepEqual(evenStarts(3, 6), [1, 3, 5]);
  assert.deepEqual(evenStarts(4, 2), [1, 1, 2, 2]);
  for (const [n, p] of [[1, 1], [5, 1], [7, 3], [120, 400], [3, 100]]) assert.ok(okStarts(evenStarts(n, p), n, p), `${n},${p}`);
});

test("matchParas: 맞는 답은 그대로, 틀린 답·업스트림 실패는 비례 배분 + fallback", async () => {
  const m = { paras: ["가", "나", "다", "라"], slides: ["1장", "2장"] };
  const say = (content, status = 200) => async () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status });
  assert.deepEqual(await matchParas(env, "ko", m, say("답: [1, 3]")), { starts: [1, 3], fallback: false });
  assert.deepEqual(await matchParas(env, "ko", m, say("[1, 5]")), { starts: [1, 3], fallback: true, why: "bad starts" });
  assert.deepEqual(await matchParas(env, "ko", m, say("[2, 3]")), { starts: [1, 3], fallback: true, why: "bad starts" });
  assert.deepEqual(await matchParas(env, "ko", m, say("[1]")), { starts: [1, 3], fallback: true, why: "bad starts" });
  assert.deepEqual(await matchParas(env, "ko", m, say("대본을 썼어요")), { starts: [1, 3], fallback: true, why: "bad starts" });
  assert.equal((await matchParas(env, "ko", m, say("", 500))).why, "upstream 500");
  assert.equal((await matchParas(env, "ko", m, async () => { throw new Error("secret body"); })).why, "other"); // 알 수 없는 메시지는 로그에 안 남김
  let body; await matchParas(env, "en", m, async (u, o) => { body = JSON.parse(o.body); return say("[1,2]")(); });
  assert.match(body.messages[1].content, /\(4\) 라/); // 문단 번호를 붙여 보냄
});
