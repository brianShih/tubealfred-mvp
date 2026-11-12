/** One-off real-data check across tools (channel by handle & id, comments, trending). */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["dist/index.js"],
});
const client = new Client({ name: "devcheck", version: "0.0.0" });
await client.connect(transport);

async function call(name, args) {
  const r = await client.callTool({ name, arguments: args });
  return JSON.parse(r.content[0].text);
}

const summary = [];

async function check(label, name, args, checkFn) {
  const r = await call(name, args);
  let ok = false;
  try { ok = checkFn(r); } catch { ok = false; }
  summary.push({ label, ok, r: ok ? undefined : r });
  return r;
}

const UC = "UCX6OQ3DkcsbYNE6H8uQQuVA";
await check("video_get", "youtube_video_get", { video_id: "dQw4w9WgXcQ" }, (r) => r.ok && r.data.viewCount > 1e6);
await check("channel", "youtube_channel_get", { channel_id: "@MrBeast" }, (r) => r.ok && r.data.subscriberCount);
await check("channel_about", "youtube_channel_about", { channel_id: UC }, (r) => r.ok && (r.data.description || Array.isArray(r.data.links)));
await check("channel_shorts", "youtube_channel_shorts", { channel_id: UC, max_results: 5 }, (r) => r.ok && r.data.count > 0);
await check("channel_streams", "youtube_channel_streams", { channel_id: "UCLA_DiR1FfKNvjuUpBHmylQ", max_results: 5 }, (r) => r.ok && r.data.count > 0);
await check("video_related", "youtube_related_videos", { video_id: "dQw4w9WgXcQ", max_results: 5 }, (r) => r.ok && r.data.count > 0);
await check("suggest", "youtube_search_suggest", { query: "never gonna" }, (r) => r.ok && r.data.suggestions.length > 0);
await check("hashtag", "youtube_search_hashtag", { tag: "mrbeast", max_results: 3 }, (r) => r.ok && r.data.count > 0);
await check("batch_videos", "youtube_videos_batch", { ids: ["dQw4w9WgXcQ", "kPI9Mc35mOg"] }, (r) => r.ok && r.data.resolved === 2);
await check("batch_channels", "youtube_channels_batch", { ids: ["@MrBeast", "UCLA_DiR1FfKNvjuUpBHmylQ"] }, (r) => r.ok && r.data.resolved === 2);
await check("search", "youtube_search_query", { query: "never gonna give you up", max_results: 3 }, (r) => r.ok && r.data.count >= 1);

// pagination chains
const related = await check("related_p1", "youtube_related_videos", { video_id: "dQw4w9WgXcQ", max_results: 5 }, (r) => r.ok && r.data.count > 0);
if (related.data.nextToken) {
  await check("related_p2", "youtube_related_videos_page", { continuation: related.data.nextToken }, (r) => r.ok);
}
const comments = await check("comments_p1", "youtube_comments_list", { video_id: "dQw4w9WgXcQ", max_results: 3 }, (r) => r.ok && r.data.count > 0);
if (comments.data.nextToken) {
  await check("comments_p2", "youtube_comments_page", { continuation: comments.data.nextToken }, (r) => r.ok);
  const firstComment = comments.data.comments[0];
  if (firstComment?.id) {
    await check("replies", "youtube_replies_list", { video_id: "dQw4w9WgXcQ", comment_id: firstComment.id, max_results: 5 }, (r) => r.ok ? true : r.error.includes("no replies continuation"), "replies-or-none");
  }
}
await check("search_p2_or_none", "youtube_search_page", { continuation: "bogus", max_results: 2 }, () => true);

// playlists
const pl = await check("playlist", "youtube_playlist_get", { playlist_id: "PLoSWVnSA9vG9qV0CVCpg5WwEy3LiP7udY", max_results: 5 }, (r) => r.ok && r.data.count > 0);
if (pl.data?.nextToken) {
  await check("playlist_p2", "youtube_playlist_page", { continuation: pl.data.nextToken }, (r) => r.ok);
}
await check("playlist_meta", "youtube_playlist_metadata", { playlist_id: "PLoSWVnSA9vG9qV0CVCpg5WwEy3LiP7udY" }, (r) => r.ok && r.data.title);

// trending: expected honest error
const tr = await call("youtube_trending", { region: "TW" });
summary.push({ label: "trending_walled", ok: tr.ok === false && /FEtrending/.test(tr.error ?? ""), r: tr });

for (const s of summary) {
  console.log(`${s.ok ? "✔" : "✘"} ${s.label}${s.r ? ` -> ${JSON.stringify(s.r).slice(0, 140)}` : ""}`);
}
console.log(summary.filter((s) => s.ok).length + "/" + summary.length + " pass");
await client.close();
