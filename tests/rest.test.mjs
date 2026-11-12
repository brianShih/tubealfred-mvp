import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const PORT = 18777;
const KEY = "test-key-123";
const BASE = `http://127.0.0.1:${PORT}`;

async function startServer() {
  const child = spawn(process.execPath, ["dist/index.js", "serve"], {
    env: { ...process.env, TUBEALFRED_MVP_API_KEY: KEY, TUBEALFRED_MVP_PORT: String(PORT) },
    stdio: ["ignore", "ignore", "pipe"],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("server did not start")), 15_000);
    child.stderr.on("data", (d) => {
      if (String(d).includes("REST listening")) {
        clearTimeout(timer);
        resolve(null);
      }
    });
    child.on("exit", (code) => reject(new Error(`server exited ${code}`)));
  });
  return child;
}

const getJson = async (path, headers = {}) => {
  const res = await fetch(`${BASE}${path}`, { headers });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text.startsWith("{") ? JSON.parse(text) : text };
};

test("REST server: auth, contract routes, idempotency, unbacked 501", async () => {
  const child = await startServer();
  try {
    // service info (no key needed)
    const root = await getJson("/");
    assert.equal(root.status, 200, "service info before auth");
    assert.ok(root.body.supported.length >= 20, "supported routes listed");
    assert.ok(Array.isArray(root.body.walled) && root.body.walled.length >= 1, "walled routes listed");

    // 401 without key
    const unauth = await getJson("/v1/youtube/utility/resolve?url=dQw4w9WgXcQ");
    assert.equal(unauth.status, 401);

    // contract route works with key (offline operation)
    const okRoute = await getJson("/v1/youtube/utility/resolve?url=dQw4w9WgXcQ", { "x-api-key": KEY });
    assert.equal(okRoute.status, 200);
    assert.equal(okRoute.body.data.kind, "video");
    assert.equal(okRoute.body.data.id, "dQw4w9WgXcQ");

    // path param route (network op)
    const video = await getJson("/v1/youtube/video/dQw4w9WgXcQ", { "x-api-key": KEY });
    assert.equal(video.status, 200);
    assert.equal(video.body.data.id, "dQw4w9WgXcQ");

    // unbacked op → 501 with explanation
    const unbacked = await getJson(`/v1/youtube/channel/UCX6OQ3DkcsbYNE6H8uQQuVA/playlists`, { "x-api-key": KEY });
    assert.equal(unbacked.status, 501);
    assert.match(unbacked.body.error, /not implemented/);

    // idempotent POST replays without re-execution
    const idem = { "x-api-key": KEY, "content-type": "application/json", "idempotency-key": "audit-idem-1" };
    const b1 = await fetch(`${BASE}/v1/youtube/videos:batch`, {
      method: "POST",
      headers: idem,
      body: JSON.stringify({ ids: ["dQw4w9WgXcQ"] }),
    });
    const j1 = await b1.json();
    assert.equal(j1.data.resolved, 1);
    const b2 = await fetch(`${BASE}/v1/youtube/videos:batch`, {
      method: "POST",
      headers: idem,
      body: JSON.stringify({ ids: ["dQw4w9WgXcQ"] }),
    });
    const j2 = await b2.json();
    assert.equal(b2.headers.get("idempotency-replayed"), "true", "replayed");

    // 404 unknown route
    const missing = await getJson("/v1/youtube/nope", { "x-api-key": KEY });
    assert.equal(missing.status, 404);
  } finally {
    child.kill();
  }
}, { timeout: 120_000 });
