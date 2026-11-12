/** Temp edge-case audit probe across the MCP wire (expected outcomes inline). */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"] });
const client = new Client({ name: "audit-probe", version: "0.0.0" });
await client.connect(transport);

async function call(name, args) {
  const r = await client.callTool({ name, arguments: args });
  let out;
  try { out = JSON.parse(r.content[0].text); } catch { out = r.content[0].text; }
  return { isError: !!r.isError, isErrorFlag: out && out.ok === false ? true : !!r.isError, out };
}

async function expect(name, args, check, label) {
  const r = await call(name, args);
  let pass = false;
  try { pass = check(r); } catch { pass = false; }
  console.log(`${pass ? "✔" : "✘"} ${label} -> ${JSON.stringify(r.out).slice(0, 160)}`);
  return pass;
}

const all = [
  // url resolve offline suite
  await expect("youtube_url_resolve", { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s" },
    (r) => r.out.ok && r.out.data.kind === "video" && r.out.data.id === "dQw4w9WgXcQ", "watch + params"),
  await expect("youtube_url_resolve", { url: "https://www.youtube.com/shorts/abcdefghi98" },
    (r) => r.out.ok && r.out.data.kind === "video" && r.out.data.id === "abcdefghi98", "shorts URL"),
  await expect("youtube_url_resolve", { url: "https://www.youtube.com/playlist?list=PL1234567890" },
    (r) => r.out.ok && r.out.data.kind === "playlist" && r.out.data.id === "PL1234567890", "playlist URL"),
  await expect("youtube_url_resolve", { url: "dQw4w9WgXcQ" },
    (r) => r.out.ok && r.out.data.kind === "video", "bare video ID"),
  await expect("youtube_url_resolve", { url: "UCX6OQ3DkcsbYNE6H8uQQuVA" },
    (r) => r.out.ok && r.out.data.kind === "channel", "bare channel ID"),
  await expect("youtube_url_resolve", { url: "https://example.com/nope" },
    (r) => r.out.ok && r.out.data.kind === "unknown", "foreign URL → unknown"),
  await expect("youtube_url_resolve", { url: "not a url" },
    (r) => r.out.ok && r.out.data.kind === "unknown", "garbage → unknown"),
  // errors must be clean, not crashes
  await expect("youtube_video_get", { video_id: "short" },
    (r) => r.isError === true || (r.out && (r.out.ok === false || r.out.data.playability === "ERROR")), "bad video ID → clean"),
  await expect("youtube_channel_get", { channel_id: "@no-such-handle-zz999" },
    (r) => r.isError === true, "bad handle → clean error"),
  // requesting a language the video does not have is an error, not a silent English fallback
  await expect("youtube_video_transcript", { video_id: "dQw4w9WgXcQ", lang: "zh-TW" },
    (r) => r.out.ok === false && /no captions available for language zh-TW/i.test(r.out.error ?? ""), "missing zh-TW captions stay honest"),
  // max_results cap honours client
  await expect("youtube_comments_list", { video_id: "dQw4w9WgXcQ", max_results: 2 },
    (r) => r.out.ok && r.out.data.comments.length <= 2, "comments cap 2"),
  // emoji robustness
  await expect("youtube_search_query", { query: "never gonna 🎵 give", max_results: 3 },
    (r) => r.isError === false || (r.out && r.out.ok === false), "emoji query → no crash"),
];

const pass = all.filter(Boolean).length;
console.log(`\nedge probe: ${pass}/${all.length} pass`);
await client.close();
