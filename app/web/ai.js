// @ts-check
// AI 발표 대본·브라우저 안 OCR·노트 확인(편집) 창(#105에서 app.js에서 나눔)
/** @import { AiStatus } from "../types/msg.js" */
import { $, doc, download, hooks, toast } from "./state.js";
import { net, send, sendState } from "./room.js";
import { joinParas, ocrClean, pdfNotes, render, scriptParas } from "./notes.js";

// 원래 노트가 없으면 AI 대본을 표시를 붙여 씀
export const mix = (/** @type {string | undefined} */ nt, /** @type {number} */ i) => (nt || (doc.aiNotes?.[i] ? tr("aiMark") + doc.aiNotes[i] : nt))?.slice(0, 8000);
const aiRefresh = () => { doc.cur.notes = mix(doc.curNt, doc.page - 1); sendState(); }; // 대본을 고치면 다시 그리지 않고 노트만 폰에 보냄
// 노트 확인: 장별 노트 목록과 PPTX·PDF 장 수 비교
// AI 대본이 있으면 노트 없는 장은 고칠 수 있는 칸(고치면 바로 폰 노트에 반영)과 장별 다시 만들기 버튼(#82)
/** @type {string[] | null} */ let ndOrig = null; // 원래 노트(PPTX·노트 PDF). 내보내기에 씀
$("nc").onclick = async () => {
  const pdf = /** @type {import("./state.js").Doc} */ (doc.pdf), { pptx, notePdf } = doc; let { aiNotes } = doc;
  const n = pdf.numPages, w = $("ndw"), l = $("ndl"), was = $("nd").open;
  l.replaceChildren(); w.hidden = true; $("nds").textContent = tr("reading"); if (!was) $("nd").showModal();
  $("aiw").hidden = !aiNotes; $("aiq").hidden = $("aih").hidden = !aiNotes; aiPri(false); aiClrArm(false); $("aicp").textContent = tr("aiCopy");
  if (!aiRunning) { $("ai").dataset.i18n = aiNotes ? "aiAll" : "aiBtn"; $("ai").textContent = tr($("ai").dataset.i18n); $("ais").textContent = ""; }
  $("aire").hidden = !doc.aiMiss.length || aiRunning || $("ai").hidden; $("aire").textContent = tr("aiRe", { b: doc.aiMiss.length });
  /** @type {string[] | null} */ let notes = pptx || (notePdf ? [] : null);
  if (notePdf && !pptx && notes) for (let i = 1; i <= n; i++) notes.push(await pdfNotes(await pdf.getPage(i)));
  if (doc.pdf !== pdf || !$("nd").open) return;
  ndOrig = notes; aiNotes = doc.aiNotes;
  if (pptx && pptx.length !== n) { w.textContent = tr("mismatchLong", { a: pptx.length, b: n }); w.hidden = false; }
  // 대본 파일(#110): 문단·장 경계를 한 번 셈. 장 수가 안 맞으면 경고 자리에서 AI 매칭을 제안, 맞으면 장마다 경계 옮기기 버튼
  if (pptx?.script && !pptx.paras) Object.assign(pptx, scriptParas(pptx, n));
  const ask = !!pptx?.script && pptx.length !== n && !$("ai").hidden;
  if (!was) { $("mwo").hidden = true; $("mws").textContent = ""; $("aim").textContent = tr("matchBtn"); $("aim").classList.remove("primary"); }
  if (ask) w.textContent += " " + tr("matchAsk");
  $("aim").hidden = !ask; $("mw").hidden = !ask && !$("mws").textContent;
  const st = pptx?.script && pptx.length === n ? pptx.starts : undefined;
  if (aiNotes) notes = Array.from({ length: n }, (_, i) => notes?.[i] || (aiNotes?.[i] ? tr("aiMark") + aiNotes[i] : ""));
  if (!notes) return ($("nds").textContent = tr("noNotesAll"));
  $("nds").textContent = tr("notesCount", { a: notes.slice(0, n).filter(Boolean).length, b: n });
  for (let i = 0; i < n; i++) {
    const li = document.createElement("li");
    if (aiNotes && !ndOrig?.[i]) {
      const lb = document.createElement("label"), ta = document.createElement("textarea");
      li.className = "ail"; ta.id = "ain" + (i + 1); lb.htmlFor = ta.id; lb.textContent = tr("aiLine", { n: i + 1 });
      ta.value = aiNotes[i] || ""; ta.rows = 3; ta.maxLength = 3000; ta.placeholder = tr("aiEmpty");
      ta.oninput = () => { if (doc.pdf !== pdf || !doc.aiNotes) return; doc.aiNotes[i] = ta.value; aiSave(); clearTimeout(aiT); aiT = setTimeout(aiRefresh, 300); };
      li.append(lb);
      if (!$("ai").hidden) {
        const b = document.createElement("button");
        b.className = "link"; b.id = "aio" + (i + 1); b.textContent = tr("aiOne"); b.setAttribute("aria-label", tr("aiOneL", { n: i + 1 })); b.disabled = aiRunning;
        b.onclick = () => aiGo([i + 1]); li.append(b);
      }
      li.append(ta);
    } else { li.className = notes[i] ? "" : "none"; li.textContent = tr("noteLine", { n: i + 1, x: notes[i] || tr("noNote") }); }
    if (st && i) li.append(mvRow(st, i, pptx?.paras?.length ?? 0));
    if (i + 1 === doc.page) li.setAttribute("aria-current", "true");
    l.append(li);
  }
  if (!was) l.children[doc.page - 1]?.scrollIntoView({ block: "nearest" }); // 처음 열 땐 지금 장이 보이게
};
// 장 경계 옮기기(#110): i+1장 첫 문단을 앞 장으로 보내기(경계 +1) / 앞 장 끝 문단 가져오기(경계 -1). 글자는 그대로, 폰엔 바로 반영
function mvRow(/** @type {number[]} */ st, /** @type {number} */ i, /** @type {number} */ p) {
  const d = document.createElement("div"), ids = ["mvs" + (i + 1), "mvt" + (i + 1)];
  d.className = "mv";
  for (const [k, dir, off] of /** @type {[string, number, boolean][]} */ ([["paraSend", 1, st[i] >= (st[i + 1] ?? p + 1)], ["paraTake", -1, st[i] <= st[i - 1]]])) {
    const b = document.createElement("button");
    b.className = "link"; b.id = ids[dir > 0 ? 0 : 1]; b.textContent = tr(k); b.setAttribute("aria-label", tr(k + "L", { n: i + 1, m: i })); b.disabled = off;
    b.onclick = async () => { const s = [...st]; s[i] += dir; setStarts(s); await $("nc").onclick(); const f = $(b.id); (f && !f.disabled ? f : $(ids.find((x) => x !== b.id) || ""))?.focus(); };
    d.append(b);
  }
  return d;
}
const setStarts = (/** @type {number[]} */ s) => {
  const pp = doc.pptx; if (!pp?.paras) return;
  pp.splice(0, pp.length, ...joinParas(pp.paras, s)); pp.starts = s;
  doc.curNt = pp[doc.page - 1] || ""; aiRefresh();
};
// AI 장 매칭(#110): 대본 문단과 장별 슬라이드 글자를 보내 장마다 시작 문단 번호만 받음. 동의는 AI 대본처럼 두 번 눌러서
/** @returns {Promise<keyof typeof M_MSG>} */
async function runMatch() {
  const d = doc.pdf, pp = doc.pptx;
  if (!d || !pp?.paras || !net.room) return "fail";
  const n = d.numPages, paras = pp.paras;
  if (n > 120) return "many";
  if (paras.length > 400 || paras.some((x) => x.length > 2000) || paras.join("").length > 20000) return "long";
  const per = Math.min(200, Math.floor(10000 / n)), slides = [];
  for (let i = 1; i <= n; i++) slides.push((await pageText(await d.getPage(i))).slice(0, per));
  if (d !== doc.pdf || pp !== doc.pptx) return "fail";
  const r = await fetch("/script", { method: "POST", signal: AbortSignal.timeout(90000), body: JSON.stringify({ mode: "match", room: net.room, exp: net.exp, token: net.screen, lang: lang(), paras, slides }) });
  if (d !== doc.pdf || pp !== doc.pptx) return "fail"; // 그새 다른 문서를 열었으면 버림
  if (!r.ok) return r.status === 429 ? "busy" : r.status === 409 ? "nophone" : "fail";
  const { starts, fallback } = await r.json();
  if (d !== doc.pdf || pp !== doc.pptx) return "fail";
  // 서버가 검증하지만 옛 서버·깨진 답에 대비해 한 번 더: 길이=장 수, 1부터, 줄지 않음, 범위 안
  if (!Array.isArray(starts) || starts.length !== n || starts[0] !== 1 || !starts.every((x, i) => Number.isInteger(x) && x <= paras.length && (!i || x >= starts[i - 1]))) return "fail";
  setStarts(starts);
  return fallback ? "even" : "matched";
}
const M_MSG = { matched: "matchDone", even: "matchEven", long: "matchLong", many: "aiMany", busy: "aiBusy", nophone: "aiNoPhone", fail: "aiFail" };
let mRunning = false;
$("aim").onclick = async () => {
  const b = $("aim");
  if ($("mwo").hidden) { $("mwo").hidden = false; b.textContent = tr("matchGo"); b.classList.add("primary"); return; }
  if (mRunning) return;
  mRunning = true; b.disabled = true; b.setAttribute("aria-busy", "true"); $("mws").textContent = tr("matchRun");
  /** @type {keyof typeof M_MSG} */ let s = "fail";
  try { s = await runMatch(); } catch {}
  mRunning = false; b.disabled = false; b.removeAttribute("aria-busy");
  $("mws").textContent = tr(M_MSG[s], { b: doc.pdf?.numPages });
  if ($("nd").open) await $("nc").onclick();
};
// 여는 순간 장 수가 안 맞는 대본 파일이면 경고 알림에 매칭 제안 버튼을 붙임(누르면 노트 확인 창)
// 폰이 처음 붙을 때 '폰 연결됨' 알림이 이 제안을 덮으므로 room.js가 그때 다시 붙임(매칭은 폰 연결이 필요). 붙였으면 true
export const matchAsk = () => {
  if (!doc.pptx?.script || $("ai").hidden || doc.pptx.length === doc.pdf?.numPages) return false;
  const b = document.createElement("button");
  b.className = "link"; b.textContent = tr("matchTo");
  b.onclick = () => { $("toast").style.display = "none"; $("nc").click(); $("aim").focus(); };
  $("toast").append(" " + tr("matchAsk"), b);
  return true;
};
// AI 발표 대본: 서버에 설정이 있을 때만 버튼을 보임. PC는 처음 누르면 전송 안내를 보이고, 다시 누르면(동의) 보냄.
// 폰에서 {t:"ai"}가 오면(동의는 폰에서 받음) 바로 만들고, 진행 상태를 {t:"ais"}로 폰에 알림(#73)
let aiRunning = false;
// 동의 단계에선 "동의하고 만들기"가 주 버튼, 그 밖엔 "닫기"가 주 버튼
const aiPri = (/** @type {boolean} */ on) => { $("ai").classList.toggle("primary", on); $("nd").querySelector("[data-close]")?.classList.toggle("primary", !on); };
fetch("/script").then((r) => ($("ai").hidden = r.status !== 204)).catch(() => {}); // 버튼이 보이는지가 곧 "서버에 AI 설정 있음"
const aiTell = (/** @type {AiStatus["s"]} */ s, /** @type {number | undefined} */ a = undefined) => send({ t: "ais", s, a });
const pdfText = async (/** @type {any} */ p) => (await p.getTextContent()).items.map((/** @type {any} */ x) => ("str" in x ? x.str : "")).join(" ").replace(/\s+/g, " ").trim();
// PDF 글자가 부족하면(도형·그림 속 글자) 같은 장의 PPTX 슬라이드 글자, 없으면 브라우저 안 OCR로 읽은 글자를 씀(#95)
const pageText = async (/** @type {any} */ p) => {
  const t = await pdfText(p), x = (doc.pptx?.slides?.[p.pageNumber - 1] ?? ocrTxt.get(p.pageNumber) ?? "").replace(/\s+/g, " ").trim();
  return meat(t) < MIN_MEAT && meat(x) > meat(t) ? x : t;
};
// 브라우저 안 OCR(#95): PDF만 있고 글자가 부족한 장. 처음 필요할 때만 자체 호스팅한 vendor/tesseract를 받고(약 6MB, 이후 브라우저 캐시) 워커 하나를 재사용.
// 그림과 읽은 글자는 이 브라우저 밖으로 나가지 않음(읽은 글자는 동의 후 슬라이드 글자로만 보냄)
// 1280px: 16:9 슬라이드의 18pt 본문이 글자 높이 약 24px로 Tesseract가 잘 읽는 크기(20~30px). 더 키우면 장당 시간만 늘어남
// shortcut: SIMD 코어 하나만 둠(Safari 16.4 미만 등 SIMD 없는 브라우저는 OCR 없이 빈 장으로), 신고가 오면 tesseract-core-lstm도 추가
const OCR = new URL("vendor/tesseract/", location.href).href, OCR_W = 1280;
/** 장 번호 → 읽은 글자(PDF를 열 때 비움) @type {Map<number, string>} */ const ocrTxt = new Map();
/** @type {Promise<any> | null} */ let ocrW = null;
let aiPhase = "";
async function ocrPages(/** @type {number[]} */ ns, /** @type {(a: number, b: number) => void} */ step) {
  if (!ocrW) {
    ocrW = import("./vendor/tesseract/tesseract.esm.min.js").then(({ default: T }) => T.createWorker(["kor", "eng"], 1, { workerPath: OCR + "worker.min.js", corePath: OCR + "tesseract-core-simd-lstm.js", langPath: OCR, workerBlobURL: false }));
    ocrW.catch(() => { ocrW = null; }); // 받기 실패면 다음에 다시
  }
  const d = doc.pdf, w = await ocrW;
  for (let k = 0; k < ns.length; k++) {
    if (d !== doc.pdf) return;
    step(k + 1, ns.length);
    const { data } = await w.recognize(await render(doc.pdf, ns[k], doc.notePdf, OCR_W));
    if (d !== doc.pdf) return;
    ocrTxt.set(ns[k], data.confidence >= 50 ? ocrClean(data.text) : ""); // 평균 확신도가 낮으면 그림을 글자로 잘못 읽은 것
  }
}
const allPages = () => Array.from({ length: doc.pdf?.numPages ?? 0 }, (_, i) => i + 1);
// AI 대본 저장(#82): 이 브라우저 localStorage에만. 같은 PDF(fp)를 다시 열면 복원
const aiKey = () => "cue-ai-" + doc.fp;
const aiLoad = () => { try { const a = JSON.parse(localStorage[aiKey()]); return doc.fp && Array.isArray(a) && a.length === doc.pdf?.numPages && a.every((x) => typeof x === "string") ? /** @type {string[]} */ (a) : null; } catch { return null; } };
const aiSave = () => { if (!doc.fp) return; try { if (doc.aiNotes) localStorage[aiKey()] = JSON.stringify(doc.aiNotes); else localStorage.removeItem(aiKey()); } catch { toast(tr("storageFull")); } };
// 새 문서: 저장해 둔 대본을 불러오고 OCR 결과는 비움
export const aiReset = () => { clearTimeout(aiT); ndOrig = null; ocrTxt.clear(); doc.aiNotes = aiLoad(); doc.aiMiss = []; };
/** @type {ReturnType<typeof setTimeout> | undefined} */ let aiT;
/** list 장들을 /script로 보내 AI 대본을 채움. 60장씩, 덱 전체 장 수(total)와 흐름 참고 장(ctx)을 함께(#82)
 * @param {number[]} list 장 번호(오름차순) @returns {Promise<[AiStatus["s"], number?, number[]?, number?]>} [상태, 노트 없는 장 중 채운 수, 못 만든 장, 글자가 부족해 비운 장 수] */
async function runAi(list) {
  if ($("ai").hidden) return ["off"];
  const d = /** @type {import("./state.js").Doc} */ (doc.pdf), n = d.numPages, { pptx, notePdf } = doc;
  if (list.length > 120 || n > 1000) return ["many"]; // 방당 12회 한도: 전체는 60장씩 2번까지
  if (!net.room) return ["fail"];
  /** @type {AiStatus["s"] | undefined} */ let bad;
  const a = doc.aiNotes || Array(n).fill(""), noted = new Set(), got = new Set(), blank = new Set();
  const before = a.slice();
  if (!pptx?.slides) { // PDF·이미지만 있을 때(대본 파일 노트는 글자가 아니라 OCR 대상): 글자가 부족한 장(흐름 참고 앞 장 포함)은 먼저 브라우저 안에서 그림 속 글자를 읽음(#95)
    try {
      const weak = [];
      for (const i of new Set([...list, list[0] - 1])) if (i >= 1 && !ocrTxt.has(i)) { const p = await d.getPage(i); if (meat((await pageText(p)) + (notePdf ? await pdfNotes(p) : "")) < MIN_MEAT) weak.push(i); }
      if (weak.length) await ocrPages(weak, (x, y) => ($("ais").textContent = aiPhase = tr("aiOcr", { a: x, b: y })));
    } catch {} // 실패하면(그새 문서가 닫힘 포함) 그 장들은 비워 둠
    aiPhase = "";
    if (d !== doc.pdf) return ["fail"];
  }
  for (let k = 0; k < list.length; k += 60) {
    const part = list.slice(k, k + 60), per = Math.min(2000, Math.floor(15000 / part.length)), slides = []; // 글자+노트 합계 30000자 안으로
    try {
      for (const i of part) {
        const p = await d.getPage(i), text = await pageText(p);
        const note = (pptx ? pptx[i - 1] || "" : notePdf ? await pdfNotes(p) : "") || "";
        if (note) noted.add(i);
        // 근거가 부족한 장은 보내지 않고 비워 둠: 제목 한두 단어만 보내면 모델이 "먼저 배경을 말씀드리겠습니다" 같은 빈 문장을 지어냄(#95)
        if (meat(text + note) < MIN_MEAT) { blank.add(i); continue; }
        slides.push({ n: i, text: text.slice(0, per), note: note.slice(0, per) });
      }
      if (!slides.length) continue;
      // 흐름 참고(대본은 안 씀): 장 하나면 앞뒤 2장씩, 묶음이면 바로 앞 장 하나
      const near = part.length === 1 ? [part[0] - 1, part[0] + 1, part[0] - 2, part[0] + 2] : [part[0] - 1], ctx = [];
      for (const c of near) if (c >= 1 && c <= n && !part.includes(c)) ctx.push({ n: c, text: (await pageText(await d.getPage(c))).slice(0, 300) });
      if (d !== doc.pdf) return ["fail"];
      const r = await fetch("/script", { method: "POST", signal: AbortSignal.timeout(90000), body: JSON.stringify({ room: net.room, exp: net.exp, token: net.screen, lang: lang(), total: n, ctx, slides }) });
      if (d !== doc.pdf) return ["fail"]; // 그새 다른 PDF를 열었으면 버림
      if (!r.ok) { bad ??= r.status === 429 ? "busy" : r.status === 422 ? "notext" : r.status === 409 ? "nophone" : "fail"; continue; }
      const { scripts } = await r.json();
      if (d !== doc.pdf || (doc.aiNotes && doc.aiNotes !== a)) return ["fail"];
      // 응답을 기다리는 동안 직접 편집한 문장은 그대로 둔다.
      for (const x of scripts) {
        if (!part.includes(x?.n) || got.has(x.n) || typeof x.script !== "string" || !x.script.trim()) continue;
        if (a[x.n - 1] === before[x.n - 1]) a[x.n - 1] = x.script.trim().slice(0, 3000);
        got.add(x.n);
      }
      doc.aiNotes = a; aiSave(); hooks.show(doc.target); // 묶음마다 바로 반영
    } catch { if (d !== doc.pdf) return ["fail"]; bad ??= "fail"; }
  }
  if (!got.size) return [bad || (blank.size ? "notext" : "fail")];
  return ["done", [...got].filter((i) => !noted.has(i)).length, list.filter((i) => !noted.has(i) && !got.has(i) && !blank.has(i)), blank.size];
}
// 의미 있는 글자(문자·숫자) 수. 10자 미만은 "결론", "Q&A", 쪽 번호 정도라 대본 근거가 안 됨(#95)
const MIN_MEAT = 10, meat = (/** @type {string} */ s) => (s.match(/[\p{L}\p{N}]/gu) || []).length;
const AI_MSG = { done: "aiDone", fail: "aiFail", busy: "aiBusy", many: "aiMany", off: "aiOff", notext: "aiNoText", nophone: "aiNoPhone", run: "aiWait" };
async function aiGo(/** @type {number[]} */ list) {
  if (aiRunning) return aiTell("run"); // 이미 도는 중: 두 번째 요청은 무시
  const source = doc.pdf;
  $("aiclr").disabled = true;
  aiRunning = true; aiTell("run");
  const btn = $("ai"), st = $("ais"), t0 = Date.now();
  for (const b of $("nd").querySelectorAll("#ndl button, #aire")) b.disabled = true;
  btn.disabled = true; btn.classList.add("busy"); btn.setAttribute("aria-busy", "true"); btn.textContent = tr("aiRun");
  const tick = () => (st.textContent = (aiPhase || tr("aiWait")) + " " + tr("aiSec", { s: Math.round((Date.now() - t0) / 1000) }));
  tick(); const iv = setInterval(tick, 1000); // 기다리는 동안 몇 초째인지 보여 멈춘 게 아님을 알림
  const [s, a, miss = [], blank = 0] = await runAi(list);
  $("aiclr").disabled = false;
  if (source === doc.pdf && s === "done") doc.aiMiss = [...doc.aiMiss.filter((i) => !list.includes(i)), ...miss].sort((x, y) => x - y);
  aiPri(false); clearInterval(iv); aiRunning = false; if (source === doc.pdf) aiTell(s, a);
  btn.disabled = false; btn.classList.remove("busy"); btn.removeAttribute("aria-busy"); $("aire").disabled = false;
  if (source !== doc.pdf) { st.textContent = ""; btn.textContent = tr("aiBtn"); return; }
  if ($("nd").open) { const f = document.activeElement?.id; await $("nc").onclick(); if (f) $(f)?.focus(); } // 목록 새로 고침(발표 중 폰에서 부른 거면 창을 띄우지 않음)
  btn.textContent = tr(btn.dataset.i18n || "aiGo");
  if ($("nd").open) $("aiw").hidden = false;
  st.textContent = s !== "done" ? tr(AI_MSG[s], { a }) : miss.length ? tr("aiPart", { a, b: miss.length }) : list.length === 1 ? tr("aiOneDone", { n: list[0] }) : tr("aiDone", { a });
  if (s === "done" && blank) st.textContent += " " + tr("aiBlank", { c: blank });
}
// 폰에서 동의를 받고 보낸 AI 대본 요청(#73). 이미 있으면 PC에서 고친 대본을 덮지 않게 빈 장만 만듦(#82)
export const aiReq = () => {
  const l = doc.aiNotes ? allPages().filter((i) => !doc.aiNotes?.[i - 1]) : allPages();
  if (l.length || aiRunning) aiGo(l); else aiTell("done", doc.aiNotes?.filter(Boolean).length);
};
$("ai").onclick = () => {
  const w = $("aiw");
  if (w.hidden) { w.hidden = false; $("ais").textContent = ""; $("ai").dataset.i18n = "aiGo"; $("ai").textContent = tr("aiGo"); aiPri(true); return; }
  aiGo(allPages());
};
$("aire").onclick = () => aiGo(doc.aiMiss);
// 내보내기(#82): 장 번호를 붙인 발표 대본(원래 노트가 있으면 노트, 없으면 AI 대본)
const aiText = () => allPages().map((i) => tr("slideN", { n: i }) + "\n" + (ndOrig?.[i - 1] || doc.aiNotes?.[i - 1] || tr("noNote"))).join("\n\n") + "\n";
$("aicp").onclick = async () => {
  const b = $("aicp");
  try { await navigator.clipboard.writeText(aiText()); b.textContent = tr("copied"); } catch { b.textContent = tr("copyFail"); }
  setTimeout(() => (b.textContent = tr("aiCopy")), 2000);
};
$("aitx").onclick = () => download("\ufeff" + aiText(), "text/plain;charset=utf-8", tr("txtName"));
const aiClrArm = (/** @type {boolean} */ on) => { const b = $("aiclr"); b.dataset.arm = on ? "1" : ""; b.textContent = tr(on ? "aiClrY" : "aiClr"); };
$("aiclr").onclick = async () => { // 실수로 지우지 않게 두 번 눌러야 지움
  if (!$("aiclr").dataset.arm) return aiClrArm(true);
  doc.aiNotes = null; doc.aiMiss = []; aiSave(); hooks.show(doc.target);
  await $("nc").onclick(); $("ai").focus();
};
