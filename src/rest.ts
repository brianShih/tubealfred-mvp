/** Contract-driven REST API (same handlers as MCP), local-only by default. */

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { loadContract, type ContractParam, type ContractOp } from "./contract.js";
import { HANDLERS } from "./handlers.js";

const API_KEY = process.env.TUBEALFRED_MVP_API_KEY ?? null;
const RATE_PER_MIN = Number(process.env.TUBEALFRED_MVP_RATE ?? 60);

interface Bucket {
  tokens: number;
  refilled: number;
}
const buckets = new Map<string, Bucket>();
const idempotent = new Map<string, { expires: number; status: number; body: string }>();

function send(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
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
  if (op.method === "POST" && body && typeof body === "object") {
    Object.assign(args, body as Record<string, unknown>);
  }
  for (const p of op.parameters ?? []) {
    if (p.in === "path") continue;
    const value = body && typeof body === "object" && op.method === "POST" ? (body as Record<string, unknown>)[p.name] : null;
    const raw = query.get(p.name) ?? value;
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

export function startRestServer(port = Number(process.env.TUBEALFRED_MVP_PORT ?? 0), host = "127.0.0.1"): Promise<void> {
  const contract = loadContract();
  const routes = contract.operations.map((op) => ({ op, matcher: routeMatcher(op.path) }));

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
    const clientKey = `${req.socket.remoteAddress ?? "local"}:${API_KEY ?? "anon"}`;

    if (url.pathname === "/" || url.pathname === "/v1") {
      send(res, 200, {
        ok: true,
        service: "tubealfred-mvp REST",
        version: contract.manifest_version,
        supported: contract.operations.filter((o) => !o.note?.startsWith("unbacked")).map((o) => `${o.method} ${o.path}`),
        walled: contract.operations.filter((o) => o.note?.startsWith("unbacked")).map((o) => `${o.method} ${o.path}`),
      });
      return;
    }

    if (API_KEY && req.headers["x-api-key"] !== API_KEY) {
      send(res, 401, { ok: false, error: "missing or invalid x-api-key" });
      return;
    }

    if (!takeToken(clientKey)) {
      res.writeHead(429, { "retry-after": "30", "content-type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: `rate limit: ${RATE_PER_MIN} requests/minute` }));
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
    const key = req.headers["idempotency-key"];
    if (typeof key === "string") {
      const cached = idempotent.get(key);
      if (cached && cached.expires > Date.now()) {
        res.writeHead(cached.status, {
          "content-type": "application/json; charset=utf-8",
          "idempotency-replayed": "true",
        });
        res.end(cached.body);
        return;
      }
      idempotent.set(key, { expires: Date.now() + 86_400_000, status: 0, body: "" });
    }

    try {
      const args = buildArgs(op, pathParams, url.searchParams, body);
      const data = await handler(args);
      const bodyOut = JSON.stringify({ ok: true, data });
      if (typeof key === "string") idempotent.set(key, { expires: Date.now() + 86_400_000, status: 200, body: bodyOut });
      if (idempotent.size > 1000) idempotent.clear();
      send(res, 200, { ok: true, data });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const bodyOut = JSON.stringify({ ok: false, error: message });
      if (typeof key === "string") idempotent.set(key, { expires: Date.now() + 86_400_000, status: 500, body: bodyOut });
      const status = /unavailable|no captions|no replies|cannot resolve|not found/i.test(message) ? 404 : 500;
      send(res, status, { ok: false, error: message });
    }
  });

  return new Promise((resolve) => {
    server.listen(port, host, () => {
      const address = server.address();
      const bound = typeof address === "object" && address ? address.port : port;
      console.error(`tubealfred-mvp REST listening on http://${host}:${bound}`);
      resolve();
    });
  });
}
