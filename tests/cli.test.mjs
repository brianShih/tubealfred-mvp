import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

function cli(args, env = {}) {
  const r = spawnSync(process.execPath, ["dist/index.js", ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
    timeout: 60_000,
  });
  return { stdout: r.stdout, status: r.status, stderr: r.stderr };
}

test("CLI help lists contract commands", () => {
  const r = cli(["help"]);
  assert.equal(r.status, 0);
  assert.match(r.stderr, /video_details/);
  assert.match(r.stderr, /videos_batch/);
});

test("CLI offline resolve by alias", () => {
  const r = cli(["resolve", "--url", "https://youtu.be/dQw4w9WgXcQ"]);
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, true);
  assert.equal(out.data.id, "dQw4w9WgXcQ");
});

test("CLI help lists the formerly unbacked channel tools", () => {
  const r = cli(["help"]);
  assert.equal(r.status, 0);
  assert.match(r.stderr, /channel-playlists/);
  assert.match(r.stderr, /channel-community/);
  assert.match(r.stderr, /channel_playlists_page/);
});

test("CLI network transcript by op id", { timeout: 90_000, skip: process.env.SKIP_NET_TESTS === "1" }, () => {
  const r = cli(["video_transcript_fast", "--video_id", "dQw4w9WgXcQ"]);
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, true);
  assert.ok(out.data.segmentCount > 20);
});
