// @ts-check
// 화면(PC) 모듈이 함께 쓰는 문서 상태와 작은 도구(#105). 다른 화면 모듈을 import하지 않아 순환이 생기지 않는다.
// 모듈 순서: state.js ← room.js ← rehearsal.js ← ai.js ← app.js. 아래 모듈이 위 모듈 함수를 부를 땐 hooks로(app.js가 채움)

/** pdf.js 문서, PPTX·이미지 어댑터(같은 모양), 웹 덱(장 수만, show가 먼저 deck으로 빠짐)
 * @typedef {{ numPages: number, getPage(n: number): Promise<any>, getOutline(): Promise<any>, getDestination(d: string): Promise<any>, getPageIndex(r: any): Promise<number>,
 *   fingerprints?: string[], noNote?: boolean, lossy?: boolean, lossyPages?: number[], destroy?: () => Promise<void> }} Doc */
/** PPTX 노트(장 순서). slides는 장별 슬라이드 글자. script: 대본 파일 노트, paras·starts: 그 문단과 장마다 시작 문단 번호(#110)
 * @typedef {string[] & { slides?: string[], script?: boolean, paras?: string[], starts?: number[] }} Notes */

/** @type {(id: string) => any} */ // 요소 종류가 제각각이라 any
export const $ = (id) => document.getElementById(id);

export const doc = {
  /** @type {Doc | null} */ pdf: null,
  page: 1, target: 1, rendering: false, black: false,
  notePdf: false,
  /** @type {number | undefined} */ minutes: undefined,
  session: "",
  /** @type {number[]} */ timing: [],
  /** @type {Notes | null} */ pptx: null,
  fp: "", // 문서 지문(localStorage 키)
  /** @type {number[] | null} */ grp: null, // 단계 묶음 첫 장들(#37)
  /** @type {string[] | null} */ aiNotes: null, // AI 대본(장 순서). 이 브라우저 localStorage("cue-ai-"+fp)에만 두고, 노트가 없는 장에만 씀(#82)
  /** @type {number[]} */ aiMiss: [], // 지난번에 못 만든 장 번호(#82)
  /** @type {{ notes?: string, thumb?: string, title?: string }} */ cur: {}, // 폰에 보낼 지금 장 노트·다음 묶음 미리보기
  /** @type {string | undefined} */ curNt: undefined, // 지금 장 원래 노트
  /** @type {{ goals: number[] } | null} */ rh: null, // 리허설: 장별 목표 초
};

/** 위 모듈 함수 자리. 순환 import 대신 app.js가 채움 */
export const hooks = {
  /** @type {(n: number, move?: "next" | "prev") => unknown} */ show: () => undefined,
  /** @type {(on: boolean) => void} */ setBlack: () => {},
  /** @type {(m: { from: number, n: number, big?: true }) => unknown} */ sendThumbs: () => undefined,
  /** @type {(m: Extract<import("../types/msg.js").Control, { t: "ptr" }>) => void} */ onPtr: () => {},
  /** @type {() => [number, number, number]} */ clock: () => [0, 0, 0],
  /** @type {(action: import("../types/msg.js").Timer["action"]) => void} */ timer: () => {},
  /** @type {() => void} */ armRec: () => {},
  /** @type {(fromPhone?: boolean) => void} */ finish: () => {},
  /** @type {() => void} */ aiReq: () => {},
  /** @type {() => boolean} */ matchAsk: () => false,
};

export const demo = new URLSearchParams(location.search).get("demo") === "1";

export const nextStart = (/** @type {number} */ p) => (doc.grp ? doc.grp.find((s) => s > p) ?? (doc.pdf?.numPages ?? 0) + 1 : p + 1); // 다음 묶음의 첫 장(묶음이 없으면 다음 장)
/** @returns {[number, number] | undefined} */
export const sgf = () => { const g = doc.grp, n = doc.pdf?.numPages ?? 0; return g && g.length > 1 && g.length < n && g.length <= 1000 ? [g.filter((s) => s <= doc.page).length, g.length] : undefined; };

// PDF가 아직 없으면 화면 가운데(첫 화면)에, 이미 열린 뒤엔 툴바에 사람 말로 알림
export const err = (/** @type {any} */ e, /** @type {string | undefined} */ msg = undefined) => {
  if (doc.pdf) return ($("info").textContent = tr("errPre") + e.message);
  $("msg").className = ""; $("msg").textContent = msg || tr("readFail"); $("msg").style.display = "block";
};
/** @type {ReturnType<typeof setTimeout> | undefined} */ let toastT;
export const toast = (/** @type {string} */ txt, off = false, ms = 5000) => { const t = $("toast"); t.textContent = txt; t.className = off ? "off" : ""; t.style.display = "flex"; clearTimeout(toastT); if (!off) toastT = setTimeout(() => (t.style.display = "none"), ms); };
export const download = (/** @type {BlobPart} */ data, /** @type {string} */ type, /** @type {string} */ name) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
