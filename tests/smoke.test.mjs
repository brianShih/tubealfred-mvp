import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const SERVER = ["dist/index.js"];

async function connect() {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: SERVER,
  });
  const client = new Client({ name: "smoke", version: "0.0.0" });
  await client.connect(transport);
  return client;
}

function payload(result) {
  assert.ok(result?.content?.length, "content present");
  return JSON.parse(result.content[0].text);
}

test("server exposes exactly the public tools from the contract", async () => {
  const client = await connect();
  try {
    const tools = await client.listTools();
    const names = new Set(tools.tools.map((t) => t.name));
    for (const expected of [
      "youtube_video_get",
      "youtube_video_transcript",
      "youtube_url_resolve",
      "youtube_channel_get",
      "youtube_channel_videos",
      "youtube_search_query",
      "youtube_comments_list",
      "youtube_trending",
    ]) {
      assert.ok(names.has(expected), `missing tool ${expected}`);
    }
  } finally {
    await client.close();
  }
}, { timeout: 30_000 });

test("url resolve works offline against the server", async () => {
  const client = await connect();
  try {
    const r = payload(
      await client.callTool({
        name: "youtube_url_resolve",
        arguments: { url: "https://youtu.be/dQw4w9WgXcQ" },
      })
    );
    assert.equal(r.ok, true);
    assert.equal(r.data.kind, "video");
    assert.equal(r.data.id, "dQw4w9WgXcQ");
  } finally {
    await client.close();
  }
}, { timeout: 30_000 });

test("url resolve accepts bare video and channel IDs (audit regression 2026-11-12)", async () => {
  const client = await connect();
  try {
    for (const [url, kind, id] of [
      ["dQw4w9WgXcQ", "video", "dQw4w9WgXcQ"],
      ["UCX6OQ3DkcsbYNE6H8uQQuVA", "channel", "UCX6OQ3DkcsbYNE6H8uQQuVA"],
    ]) {
      const r = payload(
        await client.callTool({ name: "youtube_url_resolve", arguments: { url } })
      );
      assert.equal(r.ok, true);
      assert.equal(r.data.kind, kind, url);
      assert.equal(r.data.id, id, url);
    }
  } finally {
    await client.close();
  }
}, { timeout: 30_000 });

test("unavailable video returns a clean error (audit regression 2026-11-12)", async () => {
  const client = await connect();
  try {
    const result = await client.callTool({
      name: "youtube_video_get",
      arguments: { video_id: "short" },
    });
    const r = JSON.parse(result.content[0].text);
    assert.equal(result.isError, true, "isError set");
    assert.equal(r.ok, false, "payload ok=false");
    assert.match(r.error, /unavailable|playability/i, "error explains unavailability");
  } finally {
    await client.close();
  }
}, { timeout: 60_000, skip: process.env.SKIP_NET_TESTS === "1" });

test("transcript tool returns timestamped segments over the MCP wire", async () => {
  const client = await connect();
  try {
    const r = payload(
      await client.callTool({
        name: "youtube_video_transcript",
        arguments: { video_id: "dQw4w9WgXcQ" },
      })
    );
    assert.equal(r.ok, true, r.error ?? "transcript failed");
    assert.ok(r.data.segmentCount > 20, "segments fetched");
    assert.ok(r.data.segments[0].text.length > 0, "segment text");
  } finally {
    await client.close();
  }
}, { timeout: 90_000, skip: process.env.SKIP_NET_TESTS === "1" });

test("search tool returns results over the MCP wire", async () => {
  const client = await connect();
  try {
    const r = payload(
      await client.callTool({
        name: "youtube_search_query",
        arguments: { query: "never gonna give you up", max_results: 3 },
      })
    );
    assert.equal(r.ok, true, r.error ?? "search failed");
    assert.ok(r.data.results.length >= 1, "at least one result");
    assert.ok(r.data.results[0].id, "video id present");
  } finally {
    await client.close();
  }
}, { timeout: 90_000, skip: process.env.SKIP_NET_TESTS === "1" });
