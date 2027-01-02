// @ts-check
import { $, doc } from "./state.js";
import { pdfNotes } from "./notes.js";
import { probePhone } from "./room.js";

/** @typedef {{ pdf: import("./state.js").Doc, extract: boolean, checked: number,
 *   failed: number[], unreadableNotes: number[], hasNote: boolean[] }} Scan */
/** @type {Scan | undefined} */
let current;
let probeId = 0;

/** @param {string} ko @param {string} en */
const label = (ko, en) => lang() === "ko" ? ko : en;

/** @param {string} text @param {string} [status] */
function row(text, status = "") {
  const p = document.createElement("p");
  p.className = status;
  p.textContent = text;
  return p;
}

/** @param {number[]} pages */
function pageList(pages) {
  return pages.slice(0, 5).join(", ") + (pages.length > 5 ? "…" : "");
}

/** @param {Scan} scan */
function showPages(scan) {
  const { pdf, checked, failed, unreadableNotes, hasNote } = scan;
  const total = pdf.numPages;
  const rows = [];
  if (checked < total) {
    rows.push(row(label("슬라이드 확인 중", "Checking slides") + " · " + checked + " / " + total));
  } else {
    if (failed.length) {
      rows.push(row(label("열지 못한 장", "Could not open slides") + " · " + pageList(failed), "error"));
    } else {
      rows.push(row(label(`슬라이드 ${total}장 읽기 완료`, `Read all ${total} slides`), "pass"));
    }
    // 대본 수정 및 AI 생성 결과는 창을 열 때마다 다시 반영한다.
    let count = 0;
    for (let i = 0; i < total; i++) {
      if (hasNote[i] || (doc.pptx?.[i] || doc.aiNotes?.[i])?.trim()) count++;
    }
    rows.push(row(label("노트가 있는 장", "Slides with notes") + " · " + count + " / " + total, count === total ? "pass" : ""));
    if (unreadableNotes.length) {
      rows.push(row(label("PDF 노트 확인 실패", "Could not read PDF notes") + " · " + pageList(unreadableNotes), "caution"));
    }
  }
  if (doc.pptx && doc.pptx.length !== total) rows.push(row(tr("mismatch", { a: doc.pptx.length, b: total }), "caution"));
  if (pdf.lossy) {
    const pages = pdf.lossyPages?.length ? " · " + label("확인할 장 ", "Check slides ") + pageList(pdf.lossyPages) : "";
    rows.push(row(tr("pptxLossy") + pages, "caution"));
  }
  $("projectBtn").toggleAttribute("data-check-error", failed.length > 0 || unreadableNotes.length > 0);
  $("checkPages").replaceChildren(...rows);
}

/** @param {Scan} scan */
async function readPages(scan) {
  const { pdf, extract } = scan;
  let last = performance.now();
  for (let n = 1; n <= pdf.numPages; n++) {
    if (scan !== current || doc.pdf !== pdf) return;
    try {
      const page = await pdf.getPage(n);
      const { width, height } = page.getViewport({ scale: 1 });
      if (!(width > 0 && height > 0 && Number.isFinite(width + height))) scan.failed.push(n);
      if (extract) {
        try { scan.hasNote[n - 1] = !!(await pdfNotes(page)).trim(); }
        catch { scan.unreadableNotes.push(n); }
      }
    } catch {
      scan.failed.push(n);
    }
    if (scan !== current || doc.pdf !== pdf) return;
    scan.checked = n;
    const now = performance.now();
    if (now - last >= 200 || n === pdf.numPages) {
      showPages(scan);
      last = now;
    }
    // 뒤에서 한 장씩 검사하며 슬라이드 넘김과 키보드 입력에 시간을 내준다.
    if (n % 8 === 0) await new Promise(resolve => setTimeout(resolve, 0));
  }
}

async function checkPhone() {
  const id = ++probeId;
  const output = $("checkPhone");
  if (!$("project").open) return;
  if (!$("peer").classList.contains("on")) {
    output.replaceChildren(row(tr("peerOff") + " · " + label("PC 방향키로 넘길 수 있어요", "Use the PC arrow keys")));
    return;
  }
  output.replaceChildren(row(label("폰 응답 확인 중…", "Checking phone response…")));
  const ms = await probePhone().catch(() => null);
  if (id !== probeId || !$("project").open) return;
  if (ms === null) {
    output.replaceChildren(row(label("폰에서 응답이 없어요. 연결을 확인해 주세요", "No reply from the phone. Check its connection."), "caution"));
  } else {
    output.replaceChildren(row(tr("peerOn") + " · " + label("왕복 ", "Round trip ") + Math.round(ms) + " ms", "pass"));
  }
}

export function checkReady() {
  const { pdf } = doc;
  if (!pdf || !pdf.getPage) return;
  const pages = document.createElement("div");
  pages.id = "checkPages";
  const phone = document.createElement("div");
  phone.id = "checkPhone";
  $("checks").replaceChildren(pages, phone);
  $("checks").setAttribute("role", "status");
  const extract = doc.notePdf && !doc.pptx;
  if (current?.pdf !== pdf || current.extract !== extract) {
    current = { pdf, extract, checked: 0, failed: [], unreadableNotes: [], hasNote: [] };
    void readPages(current);
  }
  showPages(current);
  void checkPhone();
}

$("recheck").onclick = () => {
  current = undefined;
  checkReady();
};
new MutationObserver(() => {
  if ($("project").open) void checkPhone();
}).observe($("peer"), { attributes: true, attributeFilter: ["class"] });
addEventListener("langchange", () => {
  if ($("project").open) checkReady();
});
