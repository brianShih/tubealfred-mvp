/** Contract-driven REST API (same handlers as MCP/CLI), local-only by default.
 * Auth modes: static key (TUBEALFRED_MVP_API_KEY) or multi-tenant credit wallet
 * (TUBEALFRED_MVP_WALLET=1, keys issued via /v1/auth/keys). */

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { loadContract, type ContractParam, type ContractOp } from "./contract.js";
import { HANDLERS } from "./handlers.js";
import {
  createKey,
  getWalletKey,
  refillIfDue,
  charge,
  chargeFor,
  balance,
  usageFor,
  keyCount,
} from "./wallet.js";

const API_KEY = process.env.TUBEALFRED_MVP_API_KEY ?? null;
const WALLET = process.env.TUBEALFRED_MVP_WALLET === "1";
const ADMIN_KEY = process.env.TUBEALFRED_MVP_ADMIN_KEY ?? null;
const GOOGLE_CLIENT_ID = process.env.TUBEALFRED_MVP_GOOGLE_CLIENT_ID ?? null;
const GOOGLE_CLIENT_SECRET = process.env.TUBEALFRED_MVP_GOOGLE_SECRET ?? null;
const GOOGLE_REDIRECT = process.env.TUBEALFRED_MVP_GOOGLE_REDIRECT ?? null;
const RATE_PER_MIN = Number(process.env.TUBEALFRED_MVP_RATE ?? 60);

interface Bucket {
  tokens: number;
  refilled: number;
}
const buckets = new Map<string, Bucket>();
const idempotent = new Map<string, { expires: number; status: number; body: string }>();

function send(res: ServerResponse, status: number, body: unknown, extraHeaders: Record<string, string> = {}): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", ...extraHeaders });
  res.end(text);
}

function takeToken(key: string): boolean {
  const now = Date.now();
  const bucket = buckets.get(key) ?? { tokens: RATE_PER_MIN, refilled: now };
  if (now - bucket.refilled >= 60_000) {
    bucket.tokens = RATE_PER_MIN;
    bucket.refilled = now;
  }
  if (bucket.tokens <= 0) {
    buckets.set(key, bucket);
    return false;
  }
  bucket.tokens--;
  buckets.set(key, bucket);
  return true;
}

function coerce(param: ContractParam, value: unknown): unknown {
  if (value == null) return value;
  const type = param.schema?.type;
  if (type === "integer" || type === "number") return Number(value);
  if (type === "boolean") return value === true || value === "true";
  if (type === "array") {
    if (Array.isArray(value)) return value.map(String);
    return String(value)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return String(value);
}

function buildArgs(op: ContractOp, pathParams: Record<string, string>, query: URLSearchParams, body: unknown): Record<string, unknown> {
  const args: Record<string, unknown> = { ...pathParams };
  for (const p of op.parameters ?? []) {
    if (p.in !== "path") continue;
    args[p.name] = coerce(p, (body as Record<string, unknown>)?.[p.name] ?? args[p.name]);
  }
  if (op.method === "POST" && body && typeof body === "object") {
    Object.assign(args, body as Record<string, unknown>);
  }
  for (const p of op.parameters ?? []) {
    if (p.in === "path") continue;
    const fromBody = body && typeof body === "object" && op.method === "POST" ? (body as Record<string, unknown>)[p.name] : null;
    const raw = query.get(p.name) ?? fromBody;
    if (raw != null) args[p.name] = coerce(p, raw);
  }
  return args;
}

function routeMatcher(pattern: string): RegExp {
  const regex = pattern.replace(/\{(\w+)\}/g, (_m, name) => `(?<${name}>[A-Za-z0-9._~:@,+%-]+)`);
  return new RegExp(`^${regex}\\/?$`);
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve) => {
    let data = "";
    req.on("data", (c) => {
      data += c;
      if (data.length > 1_000_000) req.destroy();
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : null);
      } catch {
        resolve(null);
      }
    });
  });
}

function isLoopback(req: IncomingMessage): boolean {
  const ip = req.socket.remoteAddress ?? "";
  return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
}

/** OAuth scaffold: a real Google flow when credentials are env-provided. */
async function oauthCallback(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT) {
    send(res, 501, {
      ok: false,
      error:
        "Google OAuth is not configured: set TUBEALFRED_MVP_GOOGLE_CLIENT_ID / _GOOGLE_SECRET / _GOOGLE_REDIRECT to enable sign-in",
    });
    return;
  }
  const code = url.searchParams.get("code");
  if (!code) {
    const redirect = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    redirect.searchParams.set("client_id", GOOGLE_CLIENT_ID);
    redirect.searchParams.set("redirect_uri", GOOGLE_REDIRECT);
    redirect.searchParams.set("response_type", "code");
    redirect.searchParams.set("scope", "openid email");
    res.writeHead(302, { location: redirect.toString() });
    res.end();
    return;
  }
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      redirect_uri: GOOGLE_REDIRECT,
      grant_type: "authorization_code",
    }),
  });
  const token = (await tokenRes.json()) as { id_token?: string };
  if (!token?.id_token) {
    send(res, 401, { ok: false, error: "token exchange failed" });
    return;
  }
  const infoRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token.id_token)}`);
  const info = (await infoRes.json()) as { email?: string };
  if (!info?.email) {
    send(res, 401, { ok: false, error: "id_token validation failed" });
    return;
  }
  const issued = createKey("free", info.email);
  owners.set(issued.key, info.email ?? "");
  send(res, 200, { ok: true, data: { email: info.email, key: issued.key, plan: issued.plan } });
}

// Email ownership side-table (kept in-process for the MVP; a restart drops it).
const owners = new Map<string, string>();
function planNameOf(key: string): string | null {
  return getWalletKey(key)?.plan ?? null;
}

export function startRestServer(
  port = Number(process.env.TUBEALFRED_MVP_PORT ?? 0),
  host = "127.0.0.1"
): Promise<void> {
  const contract = loadContract();
  const routes = contract.operations.map((op) => ({ op, matcher: routeMatcher(op.path) }));

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
    const authHeader = (req.headers["x-api-key"] as string | undefined) ?? null;
    const clientKey = `${req.socket.remoteAddress ?? "local"}:${authHeader ?? "anon"}`;
    let walletKey: string | null = null;

    // OAuth endpoints
    if (url.pathname === "/v1/auth/google/start" || url.pathname === "/v1/auth/google/callback") {
      return void (await oauthCallback(req, res, url));
    }

    // Key issuance (admin-managed, or localhost bootstrap while the wallet is empty)
    if (url.pathname === "/v1/auth/keys" && req.method === "POST") {
      const adminOk = ADMIN_KEY ? req.headers["x-admin-key"] === ADMIN_KEY : isLoopback(req) && keyCount() === 0;
      if (!adminOk) {
        send(res, ADMIN_KEY ? 401 : 409, {
          ok: false,
          error: ADMIN_KEY
            ? "admin key required (x-admin-key)"
            : "wallet already has keys; set TUBEALFRED_MVP_ADMIN_KEY to manage keys",
        });
        return;
      }
      const body = await readBody(req);
      const plan = String((body as Record<string, unknown>)?.plan ?? "free");
      const note = String((body as Record<string, unknown>)?.note ?? "");
      const issued = createKey(plan, note);
      send(res, 200, { ok: true, data: issued });
      return;
    }

    if (url.pathname === "/" || url.pathname === "/v1") {
      send(res, 200, {
        ok: true,
        service: "tubealfred-mvp REST",
        version: contract.manifest_version,
        auth: WALLET ? "credit-wallet keys" : "static key" ,
        supported: contract.operations.filter((o) => !o.note?.startsWith("unbacked")).map((o) => `${o.method} ${o.path}`),
        walled: contract.operations.filter((o) => o.note?.startsWith("unbacked")).map((o) => `${o.method} ${o.path}`),
      });
      return;
    }

    if (!takeToken(clientKey)) {
      res.writeHead(429, { "retry-after": "30", "content-type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: `rate limit: ${RATE_PER_MIN} requests/minute` }));
      return;
    }

    if (WALLET) {
      walletKey = authHeader;
      if (!walletKey) return send(res, 401, { ok: false, error: "x-api-key required" });
      const wk = refillIfDue(walletKey);
      if (!wk) return send(res, 401, { ok: false, error: "unknown api key" });
      if ((balance(walletKey) ?? 0) <= 0) {
        return send(res, 402, { ok: false, error: "insufficient credits", balance: balance(walletKey) });
      }
      // wallet balance endpoint
      if (url.pathname === "/v1/wallet/balance" && req.method === "GET") {
        return void send(res, 200, { ok: true, data: { balance: balance(walletKey), plan: planNameOf(walletKey) } });
      }
      if (url.pathname === "/v1/wallet/usage" && req.method === "GET") {
        return void send(res, 200, { ok: true, data: { usage: usageFor(walletKey) } });
      }
      if (url.pathname.startsWith("/v1/wallet/")) {
        return void send(res, 404, { ok: false, error: "unknown wallet route" });
      }
    } else if (API_KEY && req.headers["x-api-key"] !== API_KEY) {
      send(res, 401, { ok: false, error: "missing or invalid x-api-key" });
      return;
    }

    const match = routes.find((r) => r.matcher.test(url.pathname) && r.op.method === req.method);
    if (!match) {
      const pathMatch = routes.find((r) => r.matcher.test(url.pathname));
      if (pathMatch) return send(res, 405, { ok: false, error: `use ${pathMatch.op.method}` });
      send(res, 404, { ok: false, error: `no route for ${req.method} ${url.pathname}` });
      return;
    }
    const op = match.op;
    const handler = HANDLERS[op.id];
    if (!handler) {
      send(res, 501, { ok: false, error: `not implemented (upstream constraint): ${op.note ?? op.summary}` });
      return;
    }

    const pathParams: Record<string, string> = {};
    const m = url.pathname.match(match.matcher);
    for (const p of op.parameters ?? []) {
      if (p.in === "path" && m?.groups?.[p.name]) pathParams[p.name] = m.groups[p.name];
    }
    const body = req.method === "POST" ? await readBody(req) : null;
    const idemHeader = req.headers["idempotency-key"];
    if (typeof idemHeader === "string") {
      const cached = idempotent.get(idemHeader);
      if (cached && cached.expires > Date.now()) {
        res.writeHead(cached.status, {
          "content-type": "application/json; charset=utf-8",
          "idempotency-replayed": "true",
        });
        res.end(cached.body);
        return;
      }
      idempotent.set(idemHeader, { expires: Date.now() + 86_400_000, status: 0, body: "" });
    }

    try {
      const args = buildArgs(op, pathParams, url.searchParams, body);
      const data = await handler(args);
      let extra: Record<string, string> = {};
      if (WALLET && walletKey) {
        const { balance: after, charged } = charge(walletKey, chargeFor(op.id, data), op.id, true);
        extra["x-credits-charged"] = String(charged);
        extra["x-credits-remaining"] = String(after);
      }
      const bodyOut = JSON.stringify({ ok: true, data });
      if (typeof idemHeader === "string") idempotent.set(idemHeader, { expires: Date.now() + 86_400_000, status: 200, body: bodyOut });
      if (idempotent.size > 1000) idempotent.clear();
      send(res, 200, { ok: true, data }, extra);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const bodyOut = JSON.stringify({ ok: false, error: message });
      if (typeof idemHeader === "string") idempotent.set(idemHeader, { expires: Date.now() + 86_400_000, status: 500, body: bodyOut });
      const status = /unavailable|no captions|no replies|cannot resolve|not found|walled|unreachable/i.test(message) ? 404 : 500;
      send(res, status, { ok: false, error: message });
    }
  });

  return new Promise((resolve) => {
    server.listen(port, host, () => {
      const address = server.address();
      const bound = typeof address === "object" && address ? address.port : port;
      console.error(`tubealfred-mvp REST listening on http://${host}:${bound}${WALLET ? " (credit-wallet mode)" : ""}`);
      resolve();
    });
  });
}
