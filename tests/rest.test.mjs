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

test("REST server: auth, contract routes, idempotency, playlists route", { timeout: 120_000 }, async () => {
  const child = await startServer();
  const skipNet = process.env.SKIP_NET_TESTS === "1";
  try {
    // service info (no key needed)
    const root = await getJson("/");
    assert.equal(root.status, 200, "service info before auth");
    assert.ok(root.body.supported.length >= 30, "supported routes listed");
    assert.ok(Array.isArray(root.body.walled), "walled routes listed");
    assert.ok(
      root.body.supported.some((line) => line.includes("/channel/{channel_id}/playlists")),
      "playlists route is supported",
    );

    // 401 without key
    const unauth = await getJson("/v1/youtube/utility/resolve?url=dQw4w9WgXcQ");
    assert.equal(unauth.status, 401);

    // contract route works with key (offline operation)
    const okRoute = await getJson("/v1/youtube/utility/resolve?url=dQw4w9WgXcQ", { "x-api-key": KEY });
    assert.equal(okRoute.status, 200);
    assert.equal(okRoute.body.data.kind, "video");
    assert.equal(okRoute.body.data.id, "dQw4w9WgXcQ");

    // unicode handle in the path is routable (may 404 if the channel cannot be resolved offline-of-network)
    if (!skipNet) {
      const video = await getJson("/v1/youtube/video/dQw4w9WgXcQ", { "x-api-key": KEY });
      assert.equal(video.status, 200);
      assert.equal(video.body.data.id, "dQw4w9WgXcQ");
      assert.ok(video.body.data.uploadDate, "upload date from web microformat");

      const playlists = await getJson("/v1/youtube/channel/UCMUnInmOkrWN4gof9KlhNmQ/playlists", { "x-api-key": KEY });
      assert.equal(playlists.status, 200, playlists.body?.error);
      assert.ok(playlists.body.data.count > 0, "laogao playlists");

      const idem = { "x-api-key": KEY, "content-type": "application/json", "idempotency-key": "audit-idem-1" };
      const b1 = await fetch(`${BASE}/v1/youtube/videos:batch`, {
        method: "POST",
        headers: idem,
        body: JSON.stringify({ ids: ["https://youtu.be/dQw4w9WgXcQ"] }),
      });
      const j1 = await b1.json();
      assert.equal(j1.data.resolved, 1);
      const b2 = await fetch(`${BASE}/v1/youtube/videos:batch`, {
        method: "POST",
        headers: idem,
        body: JSON.stringify({ ids: ["https://youtu.be/dQw4w9WgXcQ"] }),
      });
      assert.equal(b2.headers.get("idempotency-replayed"), "true", "replayed");
    }

    const missing = await getJson("/v1/youtube/nope", { "x-api-key": KEY });
    assert.equal(missing.status, 404);
  } finally {
    child.kill();
  }
});
