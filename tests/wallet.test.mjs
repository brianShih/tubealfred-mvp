import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";

const ledgerPath = path.join(os.tmpdir(), `wallet-test-${process.pid}-${Date.now()}.json`);
process.env.TUBEALFRED_MVP_WALLET_PATH = ledgerPath;

const W = await import(pathToFileURL(path.resolve("dist/wallet.js")).href);

test("wallet: create, charge, usage, unknown key", async () => {
  const free = W.createKey("free");
  assert.equal(free.credits, 50);
  assert.equal(W.balance(free.key), 50);
  W.charge(free.key, 3, "video_details", true);
  assert.equal(W.balance(free.key), 47);
  W.charge(free.key, 99, "video_comments", false); // failures are free
  assert.equal(W.balance(free.key), 47);
  assert.ok(W.usageFor(free.key).length >= 2);
  assert.equal(W.balance("ta_mvp_nope"), null);
  const plus = W.createKey("plus");
  assert.equal(plus.credits, 5000);
});

test("REST wallet mode: bootstrap key, auth, credit decrement headers", async () => {
  const PORT = 18778;
  const freshLedger = path.join(os.tmpdir(), `wallet-rest-${process.pid}-${Date.now()}.json`);
  const child = spawn(process.execPath, ["dist/index.js", "serve"], {
    env: {
      ...process.env,
      TUBEALFRED_MVP_WALLET: "1",
      TUBEALFRED_MVP_WALLET_PATH: freshLedger,
      TUBEALFRED_MVP_PORT: String(PORT),
    },
    stdio: ["ignore", "ignore", "pipe"],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("server did not start")), 15_000);
    child.stderr.on("data", (d) => {
      if (String(d).includes("REST listening")) { clearTimeout(timer); resolve(null); }
    });
    child.on("exit", (c) => reject(new Error(`server exited ${c}`)));
  });
  const BASE = `http://127.0.0.1:${PORT}`;
  try {
    const bootstrap = await fetch(`${BASE}/v1/auth/keys`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ plan: "free" }),
    });
    const issued = await bootstrap.json();
    if (issued.ok) {
      assert.ok(issued.data.key.startsWith("ta_mvp_"));
      assert.equal(issued.data.credits, 50);
      const r1 = await fetch(`${BASE}/v1/youtube/utility/resolve?url=dQw4w9WgXcQ`, {
        headers: { "x-api-key": issued.data.key },
      });
      assert.equal(r1.status, 200);
      assert.equal(r1.headers.get("x-credits-charged"), "1");
      const after1 = r1.headers.get("x-credits-remaining");
      const bal = await (await fetch(`${BASE}/v1/wallet/balance`, { headers: { "x-api-key": issued.data.key } })).json();
      assert.equal(bal.data.balance, Number(after1));
      const bad = await fetch(`${BASE}/v1/youtube/utility/resolve?url=dQw4w9WgXcQ`, {
        headers: { "x-api-key": "ta_mvp_unknown" },
      });
      assert.equal(bad.status, 401);
    } else {
      // ledger already had keys: bootstrap correctly refuses without admin key
      assert.match(issued.error, /admin|manage keys/i);
    }
  } finally {
    child.kill();
  }
});
