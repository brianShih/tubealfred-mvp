/** Real-data battery. One line per check. Network required. */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"] });
const client = new Client({ name: "devcheck", version: "0.0.0" });
await client.connect(transport);

async function call(name, args) {
  const started = Date.now();
  const r = await client.callTool({ name, arguments: args });
  const body = JSON.parse(r.content[0].text);
  return { ms: Date.now() - started, body };
}

const summary = [];
async function check(label, name, args, pred) {
  const { ms, body } = await call(name, args);
  let ok = false;
  let detail = "";
  try {
    ok = pred(body);
    detail = ok ? "" : JSON.stringify(body).slice(0, 180);
  } catch (err) {
    ok = false;
    detail = err instanceof Error ? err.message : String(err);
  }
  summary.push({ label, ok, ms, detail });
  console.log(`${ok ? "✔" : "✘"} ${label} ${ms}ms${detail ? " " + detail : ""}`);
  return body;
}

const UC = "UCX6OQ3DkcsbYNE6H8uQQuVA";
const PL = "PLoSWVnSA9vG9qV0CVCpg5WwEy3LiP7udY";

const video = await check("video_get", "youtube_video_get", { video_id: "dQw4w9WgXcQ" }, (r) => r.ok && r.data.uploadDate && r.data.category && r.data.viewCount > 1e6);
await check("video_get_url", "youtube_video_get", { video_id: "https://youtu.be/dQw4w9WgXcQ", fields: "id,title" }, (r) => r.ok && r.data.id === "dQw4w9WgXcQ" && !("author" in r.data));
await check("video_get_zh", "youtube_video_get", { video_id: "5ZQUuER667w" }, (r) => r.ok && /TGOP|這群人/.test(r.data.title ?? "") && r.data.viewCount > 1000);
await check("video_enhanced", "youtube_video_enhanced", { video_id: "dQw4w9WgXcQ" }, (r) => r.ok && r.data.publishDate && r.data.category && Array.isArray(r.data.captionTracks) && r.data.captionTracks.length > 0);
const transcript = await check("transcript_en", "youtube_video_transcript", { video_id: "dQw4w9WgXcQ", language: "en", kind: "manual" }, (r) => r.ok && r.data.kind === "manual" && r.data.segmentCount > 20);
await check("transcript_zh", "youtube_video_transcript", { video_id: "5ZQUuER667w", language: "zh-TW", kind: "manual" }, (r) => r.ok ? r.data.segmentCount > 5 : /LOGIN_REQUIRED|captions unavailable|no captions/i.test(r.error ?? ""));
await check("transcript_alias", "youtube_video_transcript", { video_id: "dQw4w9WgXcQ", lang: "en" }, (r) => r.ok && r.data.segmentCount > 20);

const related = await check("related", "youtube_related_videos", { video_id: "dQw4w9WgXcQ" }, (r) => r.ok && r.data.count > 0 && r.data.nextToken);
if (related.data?.nextToken) {
  await check("related_page", "youtube_related_videos_page", { video_id: "dQw4w9WgXcQ", continuation_token: related.data.nextToken }, (r) => r.ok && r.data.count > 0);
}
const comments = await check("comments", "youtube_comments_list", { video_id: "dQw4w9WgXcQ", count: 5, sort: "newest" }, (r) => r.ok && r.data.count > 0 && r.data.sort === "newest");
if (comments.data?.nextToken) {
  await check("comments_page", "youtube_comments_page", { video_id: "dQw4w9WgXcQ", continuation_token: comments.data.nextToken, count: 5 }, (r) => r.ok && r.data.count > 0);
}
const parent = comments.data?.comments?.find((c) => c.id);
if (parent?.id) {
  await check("replies", "youtube_replies_list", { video_id: "dQw4w9WgXcQ", comment_id: parent.id, count: 3 }, (r) => r.ok || /no replies/i.test(r.error ?? ""));
}
await check("comments_zh", "youtube_comments_list", { video_id: "Z5L6hwVWWFg", count: 3 }, (r) => r.ok ? r.data.count > 0 : /no comment|LOGIN_REQUIRED|unavailable/i.test(r.error ?? ""));

await check("resolve", "youtube_url_resolve", { url: "https://www.youtube.com/@眾樂樂539" }, (r) => r.ok && r.data.kind === "handle" && r.data.id === "@眾樂樂539");
await check("channel", "youtube_channel_get", { channel_id: "@MrBeast" }, (r) => r.ok && r.data.handle === "@MrBeast" && r.data.subscriberCount);
await check("channel_zh", "youtube_channel_get", { channel_id: "@眾樂樂539" }, (r) => r.ok && r.data.handle === "@眾樂樂539");
await check("channel_about", "youtube_channel_about", { channel_id: "@MrBeast" }, (r) => r.ok && r.data.description && r.data.joinedDate && r.data.country && r.data.links?.length > 0);
const videos = await check("channel_videos", "youtube_channel_videos", { channel_id: UC }, (r) => r.ok && r.data.count > 0 && r.data.nextToken);
if (videos.data?.nextToken) {
  await check("channel_videos_page", "youtube_channel_videos_page", { channel_id: UC, continuation_token: videos.data.nextToken }, (r) => r.ok && r.data.count > 0);
}
const zhong = await check("channel_videos_zh", "youtube_channel_videos", { channel_id: "@眾樂樂539" }, (r) => r.ok && r.data.count > 0);
if (zhong.data?.nextToken) {
  await check("channel_videos_zh_page", "youtube_channel_videos_page", { channel_id: "@眾樂樂539", continuation_token: zhong.data.nextToken }, (r) => r.ok && r.data.count > 0);
}
const shorts = await check("shorts", "youtube_channel_shorts", { channel_id: "@MrBeast" }, (r) => r.ok && r.data.count > 0 && r.data.nextToken);
if (shorts.data?.nextToken) {
  await check("shorts_page", "youtube_channel_shorts_page", { channel_id: "@MrBeast", continuation_token: shorts.data.nextToken }, (r) => r.ok && r.data.count > 0);
}
const streams = await check("streams", "youtube_channel_streams", { channel_id: "UCLA_DiR1FfKNvjuUpBHmylQ" }, (r) => r.ok && r.data.count > 0);
if (streams.data?.nextToken) {
  await check("streams_page", "youtube_channel_streams_page", { channel_id: "UCLA_DiR1FfKNvjuUpBHmylQ", continuation_token: streams.data.nextToken }, (r) => r.ok && r.data.count > 0);
}
const playlists = await check("channel_playlists", "youtube_channel_playlists", { channel_id: "@laogao" }, (r) => r.ok && r.data.count > 0 && r.data.playlists[0].playlistId);
if (playlists.data?.nextToken) {
  await check("channel_playlists_page", "youtube_channel_playlists_page", { channel_id: "@laogao", continuation_token: playlists.data.nextToken }, (r) => r.ok);
}
await check("channel_playlists_mrbeast", "youtube_channel_playlists", { channel_id: "@MrBeast" }, (r) => r.ok === false && /playlists tab not found|API key/i.test(r.error ?? ""));
const posts = await check("community", "youtube_channel_community", { channel_id: "@MrBeast" }, (r) => r.ok && r.data.count > 0 && r.data.posts[0].text);
if (posts.data?.nextToken) {
  await check("community_page", "youtube_channel_community_page", { channel_id: "@MrBeast", continuation_token: posts.data.nextToken }, (r) => r.ok && r.data.count > 0);
}
await check("batch_videos", "youtube_videos_batch", { ids: ["dQw4w9WgXcQ", "https://youtu.be/dQw4w9WgXcQ"] }, (r) => r.ok && r.data.resolved >= 1);
await check("batch_channels", "youtube_channels_batch", { ids: ["@MrBeast", "UCLA_DiR1FfKNvjuUpBHmylQ"] }, (r) => r.ok && r.data.resolved === 2);

const meta = await check("playlist_meta", "youtube_playlist_metadata", { playlist_id: PL }, (r) => r.ok && r.data.title && r.data.owner && r.data.itemCountText);
const playlist = await check("playlist", "youtube_playlist_get", { playlist_id: `https://www.youtube.com/playlist?list=${PL}` }, (r) => r.ok && r.data.count >= 50 && r.data.nextToken && r.data.owner);
if (playlist.data?.nextToken) {
  await check("playlist_page", "youtube_playlist_page", { playlist_id: PL, continuation_token: playlist.data.nextToken }, (r) => r.ok && r.data.count > 0);
}

await check("search", "youtube_search_query", { query: "今彩539" }, (r) => r.ok && r.data.count > 0);
const search = await check("search_en", "youtube_search_query", { query: "never gonna give you up" }, (r) => r.ok && r.data.count > 0 && r.data.nextToken);
if (search.data?.nextToken) {
  await check("search_page", "youtube_search_page", { query: "never gonna give you up", continuation_token: search.data.nextToken }, (r) => r.ok && r.data.count > 0);
}
await check("search_type", "youtube_search_query", { query: "mrbeast", type: "channel" }, (r) => r.ok && r.data.results.every((item) => item.type === "channel"));
await check("search_duration", "youtube_search_query", { query: "mrbeast", duration: "under_three_mins" }, (r) => r.ok && r.data.count > 0);
await check("search_channel", "youtube_search_query", { query: "squid", channel_id: "@MrBeast" }, (r) => r.ok && r.data.count > 0 && /squid/i.test(r.data.results.map((item) => item.title).join(" ")));
await check("suggest", "youtube_search_suggest", { q: "今彩539" }, (r) => r.ok && r.data.suggestions.length > 0);
await check("suggest_alias", "youtube_search_suggest", { query: "never gonna" }, (r) => r.ok && r.data.suggestions.length > 0);
const tag = await check("hashtag", "youtube_search_hashtag", { hashtag: "mrbeast" }, (r) => r.ok && r.data.count > 0 && r.data.nextToken);
if (tag.data?.nextToken) {
  await check("hashtag_page", "youtube_search_hashtag_page", { hashtag: "mrbeast", continuation_token: tag.data.nextToken }, (r) => r.ok && r.data.count > 0);
}
await check("hashtag_zh", "youtube_search_hashtag", { hashtag: "今彩539" }, (r) => r.ok && r.data.count > 0);
await check("trending", "youtube_trending", {}, (r) => r.ok === false && /FEtrending|API key|walled/i.test(r.error ?? ""));
await check("trending_shorts", "youtube_trending_shorts", {}, (r) => r.ok === false && /shorts/i.test(r.error ?? ""));

console.log(JSON.stringify({
  pass: summary.filter((s) => s.ok).length,
  total: summary.length,
  video: video.data && { uploadDate: video.data.uploadDate, category: video.data.category },
  transcript: transcript.data && { lang: transcript.data.lang, segments: transcript.data.segmentCount },
  playlist: meta.data && { title: meta.data.title, owner: meta.data.owner, itemCountText: meta.data.itemCountText, description: meta.data.description },
}, null, 2));
await client.close();
process.exitCode = summary.every((s) => s.ok) ? 0 : 1;
