// PPTX 슬라이드 글자 추출 단위 테스트(#95). 브라우저 없이 문자열만
import { test } from "node:test";
import assert from "node:assert/strict";
import { docxText, joinParas, ocrClean, scriptNotes, scriptParas, slideText } from "../web/notes.js";

const sp = (body, ph = "") => `<p:sp><p:nvSpPr><p:cNvPr id="2" name="x"/><p:cNvSpPr/><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:txBody>${body}</p:txBody></p:sp>`;
const p = (...runs) => `<a:p>${runs.map((r) => `<a:r><a:rPr lang="ko-KR"/><a:t>${r}</a:t></a:r>`).join("")}</a:p>`;

test("글상자·도형 글자는 문단마다 줄, 한 문단의 여러 run은 이어 붙임", () => {
  const x = `<p:sld><p:cSld><p:spTree>${sp(p("재활용률 ", "32%"))}${sp(p("혼합 배출") + "<a:p/>" + p("요일 혼동"))}</p:spTree></p:cSld></p:sld>`;
  assert.equal(slideText(x), "재활용률 32%\n혼합 배출\n요일 혼동");
});

test("표 셀 글자도 읽음", () => {
  const cell = (t) => `<a:tc><a:txBody><a:bodyPr/>${p(t)}</a:txBody></a:tc>`;
  const x = `<p:graphicFrame><a:graphic><a:graphicData><a:tbl><a:tr>${cell("구분")}${cell("값")}</a:tr><a:tr>${cell("A단지")}${cell("50%")}</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
  assert.equal(slideText(x), "구분\n값\nA단지\n50%");
});

test("쪽 번호·날짜·바닥글 자리는 빼고, 엔티티는 풀어 줌", () => {
  const x = sp(p("Q&amp;A &lt;끝&gt; &#xAC00;&#44032;")) + sp(p("12"), '<p:ph type="sldNum" sz="quarter" idx="12"/>') + sp(p("2026-12-17"), '<p:ph type="dt"/>') + sp(p("제목"), '<p:ph type="title"/>');
  assert.equal(slideText(x), "Q&A <끝> 가가\n제목");
});

test("글자가 없으면 빈 문자열", () => {
  assert.equal(slideText(`<p:sld><p:cSld><p:spTree/></p:cSld></p:sld>`), "");
});

test("OCR 정리: 기호·홑자모·영문 한 글자 조각은 버리고 글자는 남김", () => {
  assert.equal(ocrClean("= c Fed A 해결 방안 1: 색깔별 수거함\n| — ~ =\n새까벼 스거ㅎ ㆍ\n재활용률 32%"), "Fed 해결 방안 1: 색깔별 수거함\n새까벼\n재활용률 32%");
  assert.equal(ocrClean("|||\n— —\n"), "");
  assert.equal(ocrClean("Q&A"), "Q&A");
});

test("대본 장 나누기(#96): 빈 줄 둘·---·번호 머리, 번호 줄은 노트에서 뺌", () => {
  assert.deepEqual(scriptNotes("첫째 장\n둘째 줄\n\n같은 장\n\n\n두번째 장"), ["첫째 장\n둘째 줄\n\n같은 장", "두번째 장"]);
  assert.deepEqual(scriptNotes("A\n---\nB\n---\n---\nD\n---\n"), ["A", "B", "", "D"]);
  assert.deepEqual(scriptNotes("# 1\n안녕\n# 2\n반가워\r\n\r\n3.\n끝\n1) \n"), ["안녕", "반가워", "끝"]);
  assert.deepEqual(scriptNotes("2024년 매출은 늘었다.\n1. 서론이 아니라 문장"), ["2024년 매출은 늘었다.\n1. 서론이 아니라 문장"]);
  assert.deepEqual(scriptNotes(""), [""]);
});

test("DOCX 문단 글자(#96): 빈 문단은 빈 줄로 남아 장 나누기에 쓰임", async () => {
  const { default: JSZip } = await import("jszip");
  const w = (t) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r><w:r><w:tab/></w:r></w:p>`;
  const z = new JSZip().file("word/document.xml", `<w:document><w:body>${w("첫 장 &amp; 시작")}<w:p/><w:p/>${w("둘째 장")}</w:body></w:document>`);
  const t = await docxText(await z.generateAsync({ type: "uint8array" }), JSZip);
  assert.deepEqual(scriptNotes(t), ["첫 장 & 시작", "둘째 장"]);
  await assert.rejects(docxText(await new JSZip().file("x", "1").generateAsync({ type: "uint8array" }), JSZip));
});

test("대본 장 매칭(#110): 문단으로 펴고 경계대로 다시 이으면 원문 그대로", () => {
  const notes = scriptNotes("가\n나\n\n다\n\n\n라\n\n마");
  const { paras, starts } = scriptParas(notes, 2);
  assert.deepEqual(paras, ["가\n나", "다", "라", "마"]);
  assert.deepEqual(starts, [1, 3]);
  assert.deepEqual(joinParas(paras, starts), notes);
  assert.deepEqual(joinParas(paras, [1, 2, 2, 5]), ["가\n나", "", "다\n\n라\n\n마", ""]);
  assert.deepEqual(scriptParas(["a\nb\nc"], 3).paras, ["a", "b", "c"]); // 문단이 장보다 적으면 줄 단위
});
