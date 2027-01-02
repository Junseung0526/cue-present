import { DurableObject } from "cloudflare:workers";
import { aiOn, checkMatch, checkOpts, checkSlides, matchParas, MAX_BODY, writeScripts } from "./script.js";
/** @import { ToRemote, ToScreen } from "../../types/msg.js" */

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

const TTL = 4 * 3600; // 토큰 유효 4시간(초)
const send = (s, d) => { try { s.send(d); } catch {} }; // 닫히는 중인 소켓이 다른 소켓 전송을 막지 않게

/** @param {boolean} on */
const peer = (on) => JSON.stringify(/** @satisfies {ToRemote & ToScreen} */ ({ t: "peer", on }));
/** @param {boolean} on @param {string} id */
const ask = (on, id) => JSON.stringify(/** @satisfies {ToScreen} */ ({ t: "ask", on, id }));
const ASK_MS = 30000; // 새 폰 허용을 기다리는 시간(#100)
// 거절은 메시지로도 알림: 닫힘 프레임이 늦게 닿을 수 있어(로컬 wrangler에선 대기 타이머가 끝날 때까지 밀림) 폰이 바로 안내하게
const deny = (w, busy = false) => { send(w, JSON.stringify(/** @satisfies {ToRemote} */ ({ t: "denied", busy: busy || undefined }))); try { w.close(4003, busy ? "busy" : "denied"); } catch {} };
const live = (ctx, role) => ctx.getWebSockets(role).filter((s) => s.readyState === 1);
// 익명 단계 집계(#26): 단계 이름과 방 생성 뒤 경과 ms만 기록. IP·토큰·방 ID는 넣지 않음. 바인딩이 없으면 건너뜀
const track = (env, step, ms) => { try { env.STEPS?.writeDataPoint({ blobs: [step], doubles: [ms], indexes: [step] }); } catch (e) { console.error("track failed", e?.name); } };
// 버린 메시지 기록(#50): 종류 t만 남김. 내용·토큰·키는 찍지 않는다
const drop = (why, m) => console.warn("drop", why, typeof m?.t === "string" ? m.t.slice(0, 16) : "");
// 화면 오류 이름(#59): 목록 밖 이름은 other로 센다(직접 만든 오류 이름에 개인정보가 섞일 수 있음). 메시지·스택·URL은 받지 않는다
const ERRS = new Set(["Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "EvalError", "URIError", "AggregateError",
  "AbortError", "NotAllowedError", "NotFoundError", "NotSupportedError", "NotReadableError", "InvalidStateError", "SecurityError",
  "NetworkError", "QuotaExceededError", "DataCloneError", "InvalidCharacterError", "UnknownError", "InvalidPDFException",
  "MissingPDFException", "UnexpectedResponseException", "PasswordException", "FormatError", "other"]);
const since = (exp) => Math.max(0, Date.now() - (exp - TTL) * 1000); // 방 생성 시각 = exp - TTL

// 상수 시간 비교(토큰·세션 키 공용)
const safeEq = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

// 한도 키용 IP. IPv6는 한 사람이 보통 /64(코드 대입처럼 공격이 중요한 곳은 /48, n=3) 전체를 받을 수 있어 앞부분으로 묶는다(#101)
const ipOf = (req, n = 4) => {
  const ip = req.headers.get("CF-Connecting-IP") || "local";
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [a, b] = ip.split("::"), h = a ? a.split(":") : [], t = b ? b.split(":") : [];
  if (b !== undefined) while (h.length + t.length < 8) h.push("0");
  return [...h, ...t].slice(0, n).map((x) => parseInt(x, 16).toString(16)).join(":") + "::/" + n * 16;
};
// 저장용 IP: SECRET과 섞은 해시(원래 IP를 남기지 않음)
const ipHash = async (env, req, n = 4) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.SECRET + ipOf(req, n)))).slice(0, 32);

// 본문을 max바이트까지만 읽는다. 넘으면 읽기를 끊고 null
async function readMax(req, max) {
  if (!req.body) return "";
  const r = req.body.getReader(), parts = [];
  for (let n = 0; ;) {
    const { done, value } = await r.read();
    if (done) break;
    if ((n += value.byteLength) > max) { r.cancel().catch(() => {}); return null; }
    parts.push(value);
  }
  return await new Blob(parts).text();
}

// 토큰 = HMAC(SECRET, room.exp.role)의 앞 128비트. 서버는 저장 없이 재계산해서 검증.
async function makeToken(env, room, exp, role) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${room}.${exp}.${role}`))).slice(0, 32);
}

export default {
  async fetch(req, env) {
    // fail closed: SECRET이 64자 hex가 아니면(없음·예시값 포함) 모든 요청 거부
    if (!/^[0-9a-f]{64}$/i.test(env.SECRET || "")) {
      console.error("SECRET invalid");
      return new Response("SECRET must be 64 hex chars (openssl rand -hex 32)", { status: 500 });
    }
    const url = new URL(req.url);
    if (req.method === "POST" && url.pathname === "/rooms") {
      // IP당 1분 30개. 바인딩이 없는 환경(설정 제거 시)에선 건너뜀
      const ip = ipOf(req);
      if (env.ROOMS_LIMIT && !(await env.ROOMS_LIMIT.limit({ key: ip })).success)
        return new Response("too many rooms", { status: 429 });
      const room = hex(crypto.getRandomValues(new Uint8Array(8)));
      const exp = Math.floor(Date.now() / 1000) + TTL;
      const src = url.searchParams.get("src"); // 화이트리스트 밖 값은 room으로 집계. 배포 스모크·가동 감시는 실제 방 수에서 빼 room_probe로(#108)
      track(env, src === "sample" ? "room_sample" : src === "after_sample" ? "room_after_sample" : src === "smoke" || src === "uptime" ? "room_probe" : "room", 0);
      return Response.json({ room, exp, screen: await makeToken(env, room, exp, "screen"), remote: await makeToken(env, room, exp, "remote") });
    }
    if (req.method === "POST" && url.pathname === "/err") {
      const origin = req.headers.get("Origin");
      if (origin && origin !== url.origin) return new Response("forbidden origin", { status: 403 });
      const ip = ipOf(req); // IP당 1분 10개. 한도 키로만 쓰고 기록하지 않음
      if (env.ERR_LIMIT && !(await env.ERR_LIMIT.limit({ key: ip })).success) return new Response("too many", { status: 429 });
      const b = await req.text();
      let e = null;
      try { if (b.length <= 100) e = JSON.parse(b); } catch {}
      if (!e || (e.at !== "pc" && e.at !== "remote") || typeof e.n !== "string") return new Response("bad error", { status: 400 });
      track(env, `err_${e.at}_${ERRS.has(e.n) ? e.n : "other"}`, 0);
      return new Response(null, { status: 204 });
    }
    if (url.pathname === "/script") { // AI 발표 대본: 설정(AI_BASE_URL)이 있을 때만. 슬라이드 글자·노트는 업스트림으로 넘기기만 하고 저장·로그하지 않음
      if (req.method === "GET") return new Response(null, { status: aiOn(env) ? 204 : 404 });
      if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
      const origin = req.headers.get("Origin");
      if (origin && origin !== url.origin) return new Response("forbidden origin", { status: 403 });
      if (Number(req.headers.get("Content-Length")) > MAX_BODY) return new Response("too large", { status: 413 }); // 다 읽기 전에 거름
      const raw = await readMax(req, MAX_BODY); // Content-Length가 없어도 읽으면서 세다 넘으면 끊음(#106)
      if (raw === null) return new Response("too large", { status: 413 });
      let b = null;
      try { b = JSON.parse(raw); } catch {}
      if (!b || typeof b.room !== "string" || !/^[0-9a-f]{16}$/.test(b.room) || !Number.isInteger(b.exp) || b.exp < Date.now() / 1000
        || !safeEq(b.token, await makeToken(env, b.room, b.exp, "screen"))) return new Response("unauthorized", { status: 401 });
      const match = b.mode === "match" ? checkMatch(b.paras, b.slides) : null; // 대본 파일 장 매칭(#110): 대본 문단·장별 슬라이드 글자. 한도는 아래를 같이 씀
      const slides = match ? [] : checkSlides(b.slides), opts = slides && !match && checkOpts(b.total, b.ctx, slides);
      if (b.mode === "match" ? !match : !slides || !opts) return new Response("bad slides", { status: 400 });
      // 설정 확인(503)은 한도 검사 뒤에 한다: 설정 없는 테스트 환경에서도 짝짓기·한도를 확인하려고. 설정이 없으면 학과 서버는 부르지 않음
      const ip = ipOf(req); // IP당 1분 10회. 한도 키로만 쓰고 기록하지 않음
      if (env.AI_LIMIT && !(await env.AI_LIMIT.limit({ key: ip })).success) return new Response("too many", { status: 429 });
      // 방(screen 토큰)은 누구나 만들 수 있어(#101): 폰이 짝지어진 방만, 방당 12회(장 하나 다시 쓰기 포함, #82). 방 DO 호출은 값싼 검사를 다 통과한 뒤 한 번
      const rs = await env.ROOM.get(env.ROOM.idFromName(b.room)).aiRoom(12);
      if (rs) return new Response(rs === 409 ? "not paired" : "quota", { status: rs });
      // 학과 서버 비용 상한: 전체 하루 AI_DAILY회(기본 200), 한 사람이 다 못 쓰게 IP(/64)당 하루 AI_IP_DAILY회(기본 50)
      if (!(await inst(env, "ai").aiTake(await ipHash(env, req), Number(env.AI_IP_DAILY) || 50, Number(env.AI_DAILY) || 200))) return new Response("quota", { status: 429 });
      if (!aiOn(env)) return new Response("ai not configured", { status: 503 });
      if (match) { // 틀린 답·업스트림 실패는 비례 배분으로 대체(fallback). 로그엔 고정 문구만
        const m = await matchParas(env, b.lang, match);
        track(env, m.fallback ? "ai_fail" : "ai_ok", 0); if (m.fallback) console.warn("ai match fallback", m.why);
        return Response.json({ starts: m.starts, fallback: m.fallback });
      }
      try {
        const scripts = await writeScripts(env, b.lang, /** @type {any} */ (slides), fetch, opts || undefined);
        track(env, "ai_ok", 0);
        return Response.json({ scripts });
      } catch (e) {
        track(env, "ai_fail", 0); console.warn("ai fail", e?.name, /^(upstream \d+|too large|no content|no json array|not array|empty|no text)$/.test(e?.message) ? e.message : ""); // 우리가 만든 고정 메시지(상태 코드 등)만. 그 밖의 메시지엔 업스트림 응답이 섞일 수 있음
        if (e?.message === "no text") return new Response("no text", { status: 422 }); // 모든 장에 글자·노트가 없음(#74)
        return new Response("upstream failed", { status: 502 });
      }
    }
    if (req.method === "POST" && url.pathname === "/codes") { // 6자리 연결 코드 발급(#31): PC의 screen 토큰이 있어야 함
      const origin = req.headers.get("Origin");
      if (origin && origin !== url.origin) return new Response("forbidden origin", { status: 403 });
      // 코드를 잔뜩 발급해 맞히기 쉽게 만드는 것 방지(#101): IP당 1분 30회. 바인딩이 없으면 건너뜀
      if (env.CODES_LIMIT && !(await env.CODES_LIMIT.limit({ key: ipOf(req) })).success) return new Response("too many", { status: 429 });
      const b = (await req.json().catch(() => null)) || {};
      if (typeof b.room !== "string" || !/^[0-9a-f]{16}$/.test(b.room) || !Number.isInteger(b.exp) || b.exp < Date.now() / 1000
        || !safeEq(b.token, await makeToken(env, b.room, b.exp, "screen"))) return new Response("unauthorized", { status: 401 });
      return Response.json(await inst(env, "codes:" + shard(b.room)).issue(b.room, b.exp, (Number(env.CODE_TTL) || 600) * 1000, shard(b.room)));
    }
    if (req.method === "POST" && url.pathname === "/codes/claim") { // 코드 → remote 링크. 시도 제한은 codes DO가 정확히 셈
      const origin = req.headers.get("Origin"); // 다른 사이트가 방문자 브라우저로 대입하는 것 방지
      if (origin && origin !== url.origin) return new Response("forbidden origin", { status: 403 });
      const b = (await req.json().catch(() => null)) || {};
      if (typeof b.code !== "string" || !/^\d{6}$/.test(b.code)) return new Response("bad code", { status: 400 });
      // 틀린 시도 IP 집계는 코드 인스턴스와 따로(어느 첫 자리를 노려도 한 IP는 10회). 먼저 한 번을 예약(확인+증가를 한 호출로)하고 실패가 아니면 돌려줌:
      // 확인과 기록을 나누면 동시에 몰린 요청이 모두 확인을 통과함. 막힌 IP는 코드를 보지도 않음
      const ip = await ipHash(env, req, 3), lim = inst(env, "ipf:" + ip[0]);
      const prev = await lim.ipReserve(ip);
      if (prev === false) return new Response("too many attempts", { status: 429 });
      const r = await inst(env, "codes:" + b.code[0]).claim(b.code, Number(env.CODE_FAILS) || 10, Number(env.CODE_FAILS_MAX) || 50, prev > 0);
      if (r.status !== 404) await lim.ipRefund(ip); // 맞았거나 전체 한도(429)라 이 IP의 실패가 아님
      if (r.status) return new Response(r.status === 429 ? "too many attempts" : "no such code", { status: r.status });
      const p = await env.ROOM.get(env.ROOM.idFromName(r.room)).canPair(); // 넘겨받기 창이면 h(문자열). 옛 DO는 true/false
      if (!p) return new Response("paired", { status: 410 });
      return Response.json({ room: r.room, exp: r.exp, remote: await makeToken(env, r.room, r.exp, "remote"), h: typeof p === "string" ? p : undefined });
    }
    const m = url.pathname.match(/^\/rooms\/([0-9a-f]{16})\/ws$/);
    if (!m) return new Response("not found", { status: 404 });
    const origin = req.headers.get("Origin"); // 브라우저가 보낸 다른 사이트 Origin 거부. 없으면 토큰으로 판단
    if (origin && origin !== url.origin) return new Response("forbidden origin", { status: 403 });
    const role = url.searchParams.get("role");
    if (role !== "remote" && role !== "screen") return new Response("bad role", { status: 400 });
    const t = url.searchParams.get("token") || ""; // token은 Workers Logs가 값을 가림(구버전 이름 t는 #106에서 없앰)
    const exp = Number(url.searchParams.get("exp"));
    if (!Number.isInteger(exp) || exp < Date.now() / 1000 || !safeEq(t, await makeToken(env, m[1], exp, role)))
      return new Response("unauthorized", { status: 401 });
    if (req.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(req);
  },
};

// 코드·한도 저장은 Room 클래스의 이름 붙은 인스턴스를 쓴다(방 이름은 16hex라 겹치지 않음). 새 클래스·마이그레이션 없이.
// 하나에 몰리지 않게 나눔(#103): 코드는 첫 자리별 "codes:0"~"codes:9"(방마다 첫 자리가 정해져 방 → 코드 매핑도 같은 곳), 틀린 시도 IP 집계는 IP 해시 첫 글자별 "ipf:0"~"ipf:f", AI 한도는 "ai".
// 예전 "codes" 하나에 있던 값은 옮기지 않는다: 코드는 10분짜리라 배포 순간 떠 있던 코드만 404(PC가 새로 받으면 됨), AI 하루 횟수는 그날만 새로 센다. 예전 인스턴스는 alarm이 만료 뒤 스스로 비운다
const inst = (env, name) => env.ROOM.get(env.ROOM.idFromName(name));
const shard = (room) => String(parseInt(room.slice(0, 8), 16) % 10);
const WIN = 600000, IP_FAILS = 10; // 실패 집계 창 10분, IP당 실패 10회
const endAt = (v) => v.until ?? v.w + WIN;
/** 10분 창 집계를 읽음(창이 지났으면 0부터) @returns {Promise<{ w: number, n: number }>} */
const win = async (s, k, now) => { const v = (await s.get(k)) || { w: now, n: 0 }; if (now - v.w >= WIN) { v.w = now; v.n = 0; } return v; };

const unit = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
const validSession = (v) => typeof v === "string" && /^[a-zA-Z0-9-]{1,64}$/.test(v);
const validMinutes = (v) => Number.isInteger(v) && v >= 0 && v <= 1440;
const validPace = (v) => Array.isArray(v) && v.length === 3 &&
  v.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 8640000000) &&
  v[1] > 0 && v[0] + v[1] <= v[2];
const int = (n) => Number.isInteger(n) && n >= 1 && n <= 100000;

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); // DO를 깨우지 않는 keepalive
    /** @type {ReturnType<typeof setTimeout> | undefined} */ this.askT = undefined; // 새 폰 허용 대기 타이머(#100). 답하면 바로 풀어 DO가 쉬게
  }

  async fetch(req) {
    const q = new URL(req.url).searchParams;
    const role = q.get("role");
    const [client, server] = Object.values(new WebSocketPair());
    const reject = (code, why) => { this.ctx.acceptWebSocket(server, [role]); server.close(code, why); return new Response(null, { status: 101, webSocket: client }); };
    // 역할별 접속 1분 20회: QR(remote)로 접속을 채워도 PC(screen) 재접속은 막히지 않게
    const now = Date.now();
    const c = /** @type {{ w: number, n: number } | undefined} */ (await this.ctx.storage.get("conn:" + role)) || { w: now, n: 0 };
    if (now - c.w >= 60000) { c.w = now; c.n = 0; }
    c.n++;
    await this.ctx.storage.put("conn:" + role, c);
    if (c.n > 20) return reject(1013, "too many connections");
    if (await this.ctx.storage.get("ended")) return reject(4010, "ended"); // 발표 끝내기로 닫힌 방
    let key = /** @type {string | null | undefined} */ (await this.ctx.storage.get("key"));
    let why = "replaced", fresh = false; // fresh: 새 폰이 짝을 넘겨받음
    if (role === "remote") {
      if (key && !safeEq(q.get("session_key") || "", key)) { // 이미 다른 폰과 짝지어짐. 넘겨받기 창(repair)이 열려 있을 때만 새 폰이 대체
        // PC의 넘겨받기 창(open)과 폰의 넘겨주기 창(ho, 1회용 h 필요)은 따로 둔다. 한쪽이 다른 쪽을 덮어쓰지 않게
        const o = /** @type {{ until: number, h?: string } | undefined} */ (await this.ctx.storage.get("open")), ho = /** @type {{ until: number, h: string } | undefined} */ (await this.ctx.storage.get("ho"));
        if (o && o.until >= now && o.h && safeEq(q.get("h") || "", o.h)) why = "repair"; // 1회용 h가 든 새 QR만(#100). 예전 QR(h 없음)은 4003
        else if (ho && ho.until >= now && safeEq(q.get("h") || "", ho.h)) why = "handoff";
        else return reject(4003, "paired");
        key = null;
      }
    } else for (const o of this.ctx.getWebSockets("screen")) { try { o.close(4009, "replaced"); } catch {} } // screen은 방당 1개
    if (why === "repair") { // 기존 폰을 두고 PC에 허용을 묻는다(#100). 한 번에 한 폰만 묻고(대기 중 새 폰은 거절), h는 바로 새로 바꿔 1회용으로
      if (live(this.ctx, "wait").length) { this.ctx.acceptWebSocket(server, [role]); deny(server, true); return new Response(null, { status: 101, webSocket: client }); }
      const o = /** @type {{ until: number }} */ (await this.ctx.storage.get("open")), h = hex(crypto.getRandomValues(new Uint8Array(16)));
      const id = hex(crypto.getRandomValues(new Uint8Array(8))); // 허용을 이 대기 폰에만 묶음(PC가 같은 id로 답해야 키를 줌)
      await this.ctx.storage.put("open", { until: o.until, h });
      this.ctx.acceptWebSocket(server, ["wait"]);
      server.serializeAttachment({ role: "wait", id, w: now, n: 0, exp: Number(q.get("exp")) });
      send(server, JSON.stringify(/** @satisfies {ToRemote} */ ({ t: "wait" })));
      for (const sc of live(this.ctx, "screen")) { send(sc, ask(true, id)); send(sc, JSON.stringify(/** @satisfies {ToScreen} */ ({ t: "repair", h, until: o.until }))); }
      // 대기 중엔 타이머가 DO를 깨어 있게 둠. 배포·퇴거로 DO가 내려가면 소켓도 끊기므로 따로 저장하지 않음
      this.askT = setTimeout(() => { if (server.readyState === 1) { deny(server); for (const sc of live(this.ctx, "screen")) send(sc, ask(false, id)); } }, ASK_MS);
      return new Response(null, { status: 101, webSocket: client });
    }
    if (role === "remote") for (const o of this.ctx.getWebSockets("remote")) { try { o.close(4009, why); } catch {} } // 새 리모컨이 이전 연결을 대체
    this.ctx.acceptWebSocket(server, [role]);
    const exp = Number(q.get("exp"));
    server.serializeAttachment({ role, w: Date.now(), n: 0, exp });
    await this.ctx.storage.setAlarm(Date.now() + 6 * 3600 * 1000); // 접속마다 6시간 뒤로 갱신
    if (role === "remote") {
      if (!key) {
        await this.ctx.storage.delete(["open", "ho"]); fresh = true;
        key = hex(crypto.getRandomValues(new Uint8Array(16)));
        await this.ctx.storage.put("key", key);
        send(server, JSON.stringify(/** @satisfies {ToRemote} */ ({ t: "paired", key })));
      }
      const s = await this.ctx.storage.get("state");
      if (s) send(server, s);
      for (const sc of live(this.ctx, "screen")) send(sc, peer(true)); // PC는 받으면 state 재전송
      send(server, peer(live(this.ctx, "screen").length > 0));
      if (fresh) for (const sc of live(this.ctx, "screen")) send(sc, '{"t":"paired"}'); // PC에 새 폰 연결 알림
      if (!(await this.ctx.storage.get("c1"))) { await this.ctx.storage.put("c1", 1); track(this.env, "connect", since(exp)); }
    } else {
      for (const r of live(this.ctx, "remote")) send(r, peer(true));
      if (live(this.ctx, "remote").length) send(server, peer(true));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  // 짝짓기 전(키 없음)이면 true, PC의 넘겨받기 창(open)이 열린 동안이면 그 창의 h(새 폰도 PC 허용을 거침, #100), 아니면 false
  async canPair() {
    if (await this.ctx.storage.get("ended")) return false;
    if (!(await this.ctx.storage.get("key"))) return true;
    const o = /** @type {{ until: number, h?: string } | undefined} */ (await this.ctx.storage.get("open"));
    return o && o.until >= Date.now() && o.h || false;
  }

  // AI 대본(방 인스턴스): 폰과 짝지어진 적 없거나 끝난 방은 409, 방당 perRoom회 넘으면 429, 되면 0. 횟수는 방 저장소와 함께 alarm이 지움
  async aiRoom(perRoom) {
    const s = this.ctx.storage;
    if (!(await s.get("key")) || (await s.get("ended"))) return 409;
    const n = /** @type {number} */ ((await s.get("ai")) || 0);
    if (n >= perRoom) return 429;
    await s.put("ai", n + 1);
    return 0;
  }

  // AI 대본 호출 한도(codes 인스턴스): IP당 UTC 하루 perIp회, 전체 하루 perDay회. 넘으면 false
  async aiTake(ip, perIp, perDay) {
    const s = this.ctx.storage, now = Date.now(), day = Math.floor(now / 864e5);
    const get = async (/** @type {string} */ k) => { const v = /** @type {{ n: number, day: number, until: number } | undefined} */ (await s.get(k)); return v && v.day === day ? v : { n: 0, day, until: (day + 1) * 864e5 }; };
    const d = await get("ai:d"), i = await get("ai:i:" + ip);
    if (d.n >= perDay || i.n >= perIp) return false;
    d.n++; i.n++;
    await s.put({ kind: "codes", "ai:d": d, ["ai:i:" + ip]: i }); // kind=codes라 alarm이 until 지난 항목을 지움
    if (!(await s.getAlarm())) await s.setAlarm(now + WIN);
    return true;
  }

  // 아래 issue·claim은 "codes:<d>" 인스턴스에서만 쓴다. 코드 첫 자리는 d. 방당 코드 1개, 새로 발급하면 이전 코드는 무효
  async issue(room, exp, ttl, d) {
    const s = this.ctx.storage, now = Date.now(), old = /** @type {{ code: string } | undefined} */ (await s.get("r:" + room));
    if (old) await s.delete("c:" + old.code);
    let code;
    for (let i = 0; ; i++) {
      if (i > 20) throw new Error("code space full");
      const n = crypto.getRandomValues(new Uint32Array(1))[0];
      if (n >= 4294000000) continue; // 10^6의 배수 아래만 써서 치우침 없게
      code = d + String(n % 100000).padStart(5, "0");
      const c = /** @type {{ until: number } | undefined} */ (await s.get("c:" + code));
      if (!c || c.until < now) break;
    }
    const t = Math.min(now + ttl, exp * 1000);
    await s.put({ kind: "codes", ["c:" + code]: { room, exp, until: t }, ["r:" + room]: { code, until: t } });
    if (!(await s.getAlarm())) await s.setAlarm(now + WIN);
    return { code, ms: t - now };
  }

  // 맞으면 코드를 바로 지우고 돌려줌. 틀리면 404. 확인·조회·증가가 한 호출이라 동시 요청도 어긋나지 않음. 이 첫 자리의 틀린 시도가 10분에
  // soft회(기본 10, 합 100)에 닿으면 경보 로그와 함께 이번 창에 틀린 적 있는 IP 묶음(seen)만 429(처음 시도하는 사람은 통과시켜 IP 몇 개로 모두가 막히지 않게, #101),
  // hard회(기본 50, 합 500)면 모두 429(최후 방어선). 활성 코드 100개면 10분 대입 성공 확률은 soft까지 약 1%, hard까지 약 5%. 코드는 짝지어지면 바로 무효
  async claim(code, soft, hard, seen) {
    const s = this.ctx.storage, now = Date.now(), g = await win(s, "g", now);
    if (g.n >= hard || (g.n >= soft && seen)) return { status: 429 };
    const c = /** @type {{ room: string, exp: number, until: number } | undefined} */ (await s.get("c:" + code));
    if (c && c.until >= now) { await s.delete(["c:" + code, "r:" + c.room]); return c; } // 성공은 한도에 안 셈(#92)
    if (++g.n === soft || g.n === hard) console.warn("code fails cap", g.n); // 몇 번인지만. 코드·IP는 찍지 않음
    await s.put({ kind: "codes", g });
    if (!(await s.getAlarm())) await s.setAlarm(now + WIN);
    return { status: 404 };
  }

  // 틀린 시도 IP 집계("ipf:<x>" 인스턴스): IP(IPv6는 /48)당 10분 10회 넘으면 맞는 코드도 429.
  // 한 호출 안에선 저장소 읽기·쓰기 사이에 다른 요청이 끼지 않아(DO 입력 게이트) 확인과 증가가 원자적. 실패가 아니면 ipRefund로 되돌림
  // 막혔으면 false, 아니면 예약 전 횟수(이번 창에서 이미 틀린 수)
  async ipReserve(ip) {
    const s = this.ctx.storage, now = Date.now(), i = await win(s, "ip:" + ip, now);
    if (i.n >= IP_FAILS) return false;
    i.n++;
    await s.put({ kind: "codes", ["ip:" + ip]: i });
    if (!(await s.getAlarm())) await s.setAlarm(now + WIN);
    return i.n - 1;
  }
  async ipRefund(ip) {
    const s = this.ctx.storage, i = /** @type {{ w: number, n: number } | undefined} */ (await s.get("ip:" + ip));
    if (i && i.n > 0) { i.n--; await s.put("ip:" + ip, i); }
  }

  async alarm() {
    const s = this.ctx.storage;
    if ((await s.get("kind")) === "codes") { // 만료된 코드·집계만 지우고, 남은 게 있으면 10분 뒤 다시. 한꺼번에 읽지 않게 512개씩(#103)
      const now = Date.now();
      let after = "", left = 0;
      for (;;) {
        const page = await s.list(after ? { limit: 512, startAfter: after } : { limit: 512 }), old = [];
        for (const [k, v] of page) { after = k; if (k !== "kind") endAt(v) < now ? old.push(k) : left++; }
        for (let i = 0; i < old.length; i += 128) await s.delete(old.slice(i, i + 128));
        if (page.size < 512) break;
      }
      if (left) await s.setAlarm(now + WIN); else await s.deleteAll();
      return;
    }
    if (this.ctx.getWebSockets().length) await this.ctx.storage.setAlarm(Date.now() + 6 * 3600 * 1000);
    else await this.ctx.storage.deleteAll();
  }

  // 종료 알림만 보낸다(여기서 ws.close()를 부르지 않음). 거부된 소켓(attachment 없음)과 새 연결이 대체한 경우는 알리지 않음
  async webSocketClose(ws) {
    const a = ws.deserializeAttachment();
    if (a?.role === "wait") { if (!live(this.ctx, "wait").length) clearTimeout(this.askT); for (const sc of live(this.ctx, "screen")) send(sc, ask(false, a.id)); return; } // 대기 폰이 떠나면 PC 확인창을 닫음(같은 id일 때만)
    if (!a || live(this.ctx, a.role).length) return;
    for (const o of live(this.ctx, a.role === "remote" ? "screen" : "remote")) send(o, peer(false));
  }

  async webSocketMessage(ws, data) {
    const a = ws.deserializeAttachment();
    if (a.role === "wait") return; // PC 허용 전인 폰은 아무것도 보낼 수 없음(#100)
    const now = Date.now();
    // 레이저 좌표(#35)는 조작 메시지와 따로 세어 초당 40개까지 허용(부드럽게 따라오도록)
    const isPtr = a.role === "remote" && typeof data === "string" && data.startsWith('{"t":"ptr"');
    if (now - a.w >= 1000) { a.w = now; a.n = 0; a.p = 0; }
    if (isPtr ? (a.p = (a.p || 0) + 1) > 40 : ++a.n > (a.role === "remote" ? 10 : 30)) return ws.close(1008, "rate limit");
    ws.serializeAttachment(a);

    if (typeof data !== "string" || data.length > 70000) return drop("size");
    let m;
    try { m = JSON.parse(data); } catch { return drop("json"); }
    if (!m || typeof m !== "object") return drop("shape");
    if (isPtr && m.t !== "ptr") return drop("shape"); // 접두어만 ptr로 꾸며 조작 제한을 피하는 것 방지(중복 키)

    // 사전 점검·목표 시간은 현재 연결에만 전달하고 첫 조작 통계와 저장에서 제외한다.
    if (m.t === "probe") {
      if (!int(m.id)) return drop("probe", m);
      const out = JSON.stringify(/** @satisfies {ToScreen & ToRemote} */ ({ t: "probe", id: m.id }));
      for (const peer of live(this.ctx, a.role === "remote" ? "screen" : "remote")) send(peer, out);
      return;
    }
    if (a.role === "remote" && m.t === "timer") {
      if (!validSession(m.session) || !["start", "reset", "undo"].includes(m.action)) return drop("timer", m);
      const out = JSON.stringify(/** @satisfies {ToScreen} */ ({ t: "timer", action: m.action, session: m.session }));
      for (const sc of live(this.ctx, "screen")) send(sc, out);
      return;
    }
    if (a.role === "remote" && m.t === "duration") {
      if (!validMinutes(m.minutes) || !validSession(m.session)) return drop("duration", m);
      const out = JSON.stringify(/** @satisfies {ToScreen} */ ({ t: "duration", minutes: m.minutes, session: m.session }));
      for (const screen of live(this.ctx, "screen")) send(screen, out);
      return;
    }
    if (a.role === "remote" && m.t === "handoff") { // 다른 폰에 넘겨주기(#36): 1회용 h를 이 폰에만 알려 줌. 2분 뒤 만료, 새로 만들면 이전 h는 무효
      if (m.off !== undefined && m.off !== true) return drop("remote", m);
      if (m.off) { await this.ctx.storage.delete("ho"); return; } // PC의 repair 창은 건드리지 않음
      const h = hex(crypto.getRandomValues(new Uint8Array(16))), until = now + 120000;
      await this.ctx.storage.put("ho", { until, h });
      return send(ws, JSON.stringify(/** @satisfies {ToRemote} */ ({ t: "handoff", h, until })));
    }
    if (a.role === "remote") {
      const ok = m.t === "go" ? int(m.page) : m.t === "black" ? typeof m.on === "boolean"
        : m.t === "thumbs" ? int(m.from) && Number.isInteger(m.n) && m.n >= 1 && m.n <= 8 && (m.big === undefined || (m.big === true && m.n === 1)) // 요청형 썸네일(#33)
        : m.t === "ptr" ? ((m.x === undefined && m.y === undefined) || (unit(m.x) && unit(m.y))) && (m.s === undefined || ["dot", "spot", "trail"].includes(m.s)) // 레이저 포인터(#35). 좌표가 없으면 끄기. s는 효과(#68)
        : ["next", "prev", "end", "ai"].includes(m.t); // ai: PC에 AI 대본 생성을 부탁(#73). 생성은 PC가 /script로
      if (!ok) return drop("remote", m);
      // thumbs·ptr는 조작이 아니라서 첫 조작(first) 집계에서 뺌
      if (m.t !== "thumbs" && m.t !== "ptr" && !(await this.ctx.storage.get("n1"))) { await this.ctx.storage.put("n1", 1); track(this.env, "first", since(a.exp)); }
      const out = JSON.stringify(/** @satisfies {ToScreen} */ (m.t === "go" ? { t: "go", page: m.page } : m.t === "black" ? { t: "black", on: m.on } : m.t === "thumbs" ? { t: "thumbs", from: m.from, n: m.n, big: m.big } : m.t === "ptr" ? { t: "ptr", x: m.x === undefined ? undefined : Math.floor(m.x * 1000) / 1000, y: m.y === undefined ? undefined : Math.floor(m.y * 1000) / 1000, s: m.s } : { t: m.t }));
      for (const s of this.ctx.getWebSockets("screen")) send(s, out);
    } else if (m.t === "repair") { // 넘겨받기 창: 기존 폰은 유지. 새 폰은 PC가 받은 1회용 h로 붙고 PC가 허용해야 교체(#100). off면 창만 닫음. 최대 10분
      if (m.off === true) return void (await this.ctx.storage.delete("open"));
      const h = hex(crypto.getRandomValues(new Uint8Array(16))), until = now + 10 * 60 * 1000;
      await this.ctx.storage.put("open", { until, h });
      send(ws, JSON.stringify(/** @satisfies {ToScreen} */ ({ t: "repair", h, until })));
    } else if (m.t === "ask") { // 대기 폰 허용/거부(#100). 허용하면 새 세션 키를 주고 다시 붙게 함(대기 소켓은 태그를 바꿀 수 없어서)
      if (typeof m.ok !== "boolean" || typeof m.id !== "string") return drop("ask", m);
      const w = live(this.ctx, "wait").find((x) => safeEq(x.deserializeAttachment()?.id, m.id));
      if (!w) return;
      clearTimeout(this.askT);
      if (!m.ok) return deny(w);
      const key = hex(crypto.getRandomValues(new Uint8Array(16)));
      await this.ctx.storage.put("key", key); await this.ctx.storage.delete(["open", "ho"]);
      for (const o of this.ctx.getWebSockets("remote")) { try { o.close(4009, "repair"); } catch {} }
      send(w, JSON.stringify(/** @satisfies {ToRemote} */ ({ t: "paired", key }))); w.close(4011, "approved"); // 새 폰은 paired를 받으면 바로 다시 붙음(옛 remote.js는 닫힌 뒤 보통 재연결로 붙음)
      for (const sc of live(this.ctx, "screen")) send(sc, '{"t":"paired"}');
    } else if (m.t === "thumbs") { // 요청한 장들의 작은 이미지. 저장 안 함
      const okImg = (x) => x && typeof x === "object" && int(x.page) && typeof x.img === "string" && x.img.startsWith("data:image/jpeg;base64,") && x.img.length <= 60000;
      if (!Array.isArray(m.list) || m.list.length < 1 || m.list.length > 8 || !m.list.every(okImg)) return drop("thumbs", m);
      const out = JSON.stringify(/** @satisfies {ToRemote} */ ({ t: "thumbs", list: m.list.map(({ page, img }) => ({ page, img })) }));
      for (const s of this.ctx.getWebSockets("remote")) send(s, out);
    } else if (m.t === "ais") { // AI 대본 진행 상태(#73)를 폰에 알림. 저장 안 함
      if (!["run", "done", "fail", "busy", "many", "off", "notext"].includes(m.s) || (m.a !== undefined && !(Number.isInteger(m.a) && m.a >= 0 && m.a <= 1000))) return drop("ais", m);
      const out = JSON.stringify(/** @satisfies {ToRemote} */ ({ t: "ais", s: m.s, a: m.a }));
      for (const s of this.ctx.getWebSockets("remote")) send(s, out);
    } else if (m.t === "end") { // 발표 끝내기: 방을 닫고 리모컨을 내보냄. 이후 접속은 4010
      await this.ctx.storage.put("ended", 1); await this.ctx.storage.delete("state");
      track(this.env, "end", since(a.exp));
      for (const o of [...this.ctx.getWebSockets("remote"), ...this.ctx.getWebSockets("wait")]) { try { o.close(4010, "ended"); } catch {} }
    } else if (m.t === "state" && int(m.page) && int(m.total) && typeof m.black === "boolean") {
      // 선택 필드가 잘못되면 그 필드만 빼고 장 번호는 계속 전달(#87). 모두 저장 안 함
      const opt = (k, ok) => { if (m[k] === undefined || ok(m[k])) return m[k]; drop(k, m); return undefined; };
      const session = opt("session", validSession);
      const minutes = opt("minutes", validMinutes);
      const pace = opt("pace", validPace);
      const clock = opt("clock", v => Array.isArray(v) && v.length === 3 &&
        v.every(n => Number.isSafeInteger(n) && n >= 0 && n <= 8640000000) && v[2] <= v[1]);
      const notes = opt("notes", (v) => typeof v === "string" && v.length <= 8000);
      const thumb = opt("thumb", (v) => typeof v === "string" && v.startsWith("data:image/jpeg;base64,") && v.length <= 60000);
      const goal = opt("goal", (v) => Number.isInteger(v) && v >= 1 && v <= 86400); // 리허설 장별 목표(초)
      const title = opt("title", (v) => typeof v === "string" && v.length <= 80);
      const sg = opt("sg", (v) => Array.isArray(v) && v.length === 2 && int(v[0]) && int(v[1]) && v[1] <= 1000 && v[0] <= v[1]); // 단계 번호·수
      const nx = opt("nx", (v) => int(v) && v <= m.total); // 다음 묶음 첫 장 번호(#89)
      const base = /** @satisfies {ToRemote} */ ({ t: "state", page: m.page, total: m.total, black: m.black });
      const saved = JSON.stringify(base); // notes·thumb·goal·title은 저장 안 함
      if (saved !== (await this.ctx.storage.get("state"))) await this.ctx.storage.put("state", saved);
      const out = JSON.stringify(/** @satisfies {ToRemote} */ ({ ...base, notes, thumb, goal, title, sg, nx, session, minutes, pace, clock }));
      for (const s of this.ctx.getWebSockets("remote")) send(s, out);
    } else drop("screen", m); // 허용 안 된 종류 또는 잘못된 state
  }

  async webSocketError(ws, e) { console.error("ws error", e?.name); }
}
