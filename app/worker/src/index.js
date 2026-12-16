import { DurableObject } from "cloudflare:workers";

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

// 토큰 = HMAC(SECRET, room)의 앞 128비트. 서버는 저장 없이 재계산해서 검증.
async function makeToken(env, room) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(room))).slice(0, 32);
}

export default {
  async fetch(req, env) {
    // fail closed: SECRET이 없거나 약하면 모든 요청 거부
    if (typeof env.SECRET !== "string" || env.SECRET.length < 32 || env.SECRET === "dev-only-secret")
      return new Response("server misconfigured", { status: 500 });
    const url = new URL(req.url);
    if (req.method === "POST" && url.pathname === "/rooms") {
      const room = hex(crypto.getRandomValues(new Uint8Array(8)));
      return Response.json({ room, token: await makeToken(env, room) });
    }
    const m = url.pathname.match(/^\/rooms\/([0-9a-f]{16})\/ws$/);
    if (!m) return new Response("not found", { status: 404 });
    const t = url.searchParams.get("t") || "";
    if (t !== (await makeToken(env, m[1]))) return new Response("unauthorized", { status: 401 });
    const role = url.searchParams.get("role");
    if (role !== "remote" && role !== "screen") return new Response("bad role", { status: 400 });
    if (req.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(req);
  },
};

const int = (n) => Number.isInteger(n) && n >= 1 && n <= 100000;

export class Room extends DurableObject {
  async fetch(req) {
    const role = new URL(req.url).searchParams.get("role");
    const [client, server] = Object.values(new WebSocketPair());
    const old = role === "remote" ? this.ctx.getWebSockets("remote") : [];
    this.ctx.acceptWebSocket(server, [role]);
    server.serializeAttachment({ role, w: Date.now(), n: 0 });
    if (role === "remote") {
      for (const o of old) o.close(4009, "replaced"); // 새 리모컨이 이전 연결을 대체
      const s = await this.ctx.storage.get("state");
      if (s) server.send(s);
      for (const sc of this.ctx.getWebSockets("screen")) sc.send('{"t":"hello"}'); // PC가 state 재전송
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, data) {
    const a = ws.deserializeAttachment();
    const now = Date.now();
    if (now - a.w >= 1000) { a.w = now; a.n = 0; }
    if (++a.n > 10) return ws.close(1008, "rate limit");
    ws.serializeAttachment(a);

    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== "object") return;

    if (a.role === "remote") {
      const ok = m.t === "go" ? int(m.page) : m.t === "black" ? typeof m.on === "boolean" : ["next", "prev"].includes(m.t);
      if (!ok) return;
      const out = JSON.stringify(m.t === "go" ? { t: "go", page: m.page } : m.t === "black" ? { t: "black", on: m.on } : { t: m.t });
      for (const s of this.ctx.getWebSockets("screen")) s.send(out);
    } else if (m.t === "state" && int(m.page) && int(m.total) && typeof m.black === "boolean") {
      const { notes, thumb } = m;
      if (notes !== undefined && (typeof notes !== "string" || notes.length > 8000)) return;
      if (thumb !== undefined && (typeof thumb !== "string" || !thumb.startsWith("data:image/jpeg;base64,") || thumb.length > 60000)) return;
      const base = { t: "state", page: m.page, total: m.total, black: m.black };
      await this.ctx.storage.put("state", JSON.stringify(base)); // notes·thumb는 저장 안 함
      const out = JSON.stringify({ ...base, notes, thumb });
      for (const s of this.ctx.getWebSockets("remote")) s.send(out);
    }
  }

  webSocketClose(ws, code) { ws.close(code === 1005 ? 1000 : code); }
}
