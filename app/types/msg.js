// WebSocket 메시지 모양의 유일한 정의(#57). 타입 검사 전용: 런타임에 import하지 않으므로 배포물은 바뀌지 않는다.
// 실제 거르기(검증)는 worker/src/index.js webSocketMessage. 필드를 바꾸면 이 파일부터 고치고 `tsc`가 보내는 쪽·받는 쪽을 잡는다.

/** @typedef {{ t: "probe", id: number }} Probe */
/** @typedef {{ t: "timer", session: string, action: "start" | "reset" | "undo" }} Timer */
/** @typedef {{ t: "duration", session: string, minutes: number }} Duration */
/** @typedef {"dot" | "spot" | "trail"} PtrStyle */

// 폰 → 서버 → PC 조작(서버가 같은 모양으로 다시 만들어 중계)
/**
 * @typedef {{ t: "next" } | { t: "prev" } | { t: "end" } | { t: "ai" }
 *   | { t: "go", page: number }
 *   | { t: "black", on: boolean }
 *   | { t: "thumbs", from: number, n: number, big?: true }
 *   | { t: "ptr", x?: number, y?: number, s?: PtrStyle }} Control
 */

/** @typedef {{ t: "peer", on: boolean }} Peer */

/** PC → 서버 → 폰: 폰에서 요청한 AI 대본(#73) 진행 상태. a는 채운 장 수 @typedef {{ t: "ais", s: "run" | "done" | "fail" | "busy" | "many" | "off" | "notext" | "nophone", a?: number }} AiStatus */ /* nophone: 폰이 짝지어지지 않아 서버가 409(#101). PC에만 표시 */

/** @typedef {{ page: number, img: string }} Thumb */
/** @typedef {{ t: "thumbs", list: Thumb[] }} ThumbList */

/**
 * PC → 서버 → 폰. 서버는 page·total·black만 저장. nx = 다음 장 번호(단계 묶음이면 다음 묶음 첫 장, #89)
 * @typedef {{ t: "state", page: number, total: number, black: boolean,
 *   clock?: [number, number, number], session?: string, minutes?: number, pace?: [number, number, number], notes?: string, thumb?: string, goal?: number, title?: string, sg?: [number, number], nx?: number }} State
 */

/** 폰 → 서버 @typedef {Probe | Duration | Timer | Control | { t: "handoff", off?: true }} FromRemote */
/** PC → 서버 @typedef {Probe | State | ThumbList | AiStatus | { t: "repair", off?: true } | { t: "ask", ok: boolean, id: string } | { t: "end" }} FromScreen */
/** 서버 → PC. repair: 넘겨받기 창의 1회용 h(QR에 넣음), ask: 새 폰 허용 확인 열기/닫기(#100) @typedef {Probe | Duration | Timer | Control | Peer | { t: "paired" } | { t: "repair", h: string, until: number } | { t: "ask", on: boolean, id: string }} ToScreen */
/** 서버 → 폰 @typedef {Probe | State | ThumbList | AiStatus | Peer | { t: "paired", key: string } | { t: "handoff", h: string, until: number } | { t: "wait" } | { t: "denied", busy?: true }} ToRemote */

export {};
