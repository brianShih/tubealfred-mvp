import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { resolveYouTubeUrl, coerceVideoId, coerceChannelRef, coercePlaylistId } from "../dist/data/urlresolve.js";
import { encodeSearchParams } from "../dist/data/search.js";
import { listingContinuation, projectFields } from "../dist/util.js";
import { selectCaptionTrack } from "../dist/data/transcript.js";

const skipNet = process.env.SKIP_NET_TESTS === "1";

test("url resolver accepts unicode handles, playlist URLs, and watch URLs", () => {
  const handle = resolveYouTubeUrl("https://www.youtube.com/@%E7%9C%BE%E6%A8%82%E6%A8%82539");
  assert.equal(handle.kind, "handle");
  assert.equal(handle.id, "@眾樂樂539");
  const raw = resolveYouTubeUrl("https://www.youtube.com/@眾樂樂539/videos");
  assert.equal(raw.kind, "handle");
  assert.equal(raw.id, "@眾樂樂539");
  assert.equal(coerceVideoId("https://youtu.be/dQw4w9WgXcQ?t=12"), "dQw4w9WgXcQ");
  assert.equal(coerceVideoId("https://www.youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(coerceVideoId("dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(
    coercePlaylistId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLoSWVnSA9vG9qV0CVCpg5WwEy3LiP7udY"),
    "PLoSWVnSA9vG9qV0CVCpg5WwEy3LiP7udY",
  );
  assert.equal(coercePlaylistId("VLPLoSWVnSA9vG9qV0CVCpg5WwEy3LiP7udY"), "PLoSWVnSA9vG9qV0CVCpg5WwEy3LiP7udY");
  assert.equal(coerceChannelRef("https://www.youtube.com/channel/UCX6OQ3DkcsbYNE6H8uQQuVA"), "UCX6OQ3DkcsbYNE6H8uQQuVA");
  assert.equal(coerceChannelRef("@%E7%9C%BE%E6%A8%82%E6%A8%82539"), "@眾樂樂539");
  const watch = resolveYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLxxxxxxxxxxxxxxxxxxxxxx");
  assert.equal(watch.kind, "video");
  assert.equal(watch.id, "dQw4w9WgXcQ");
});

test("search filter protobuf matches the live YouTube chip params", () => {
  assert.equal(encodeSearchParams({ type: "video" }), "EgIQAQ==");
  assert.equal(encodeSearchParams({ type: "shorts" }), "EgIQCQ==");
  assert.equal(encodeSearchParams({ type: "channel" }), "EgIQAg==");
  assert.equal(encodeSearchParams({ type: "playlist" }), "EgIQAw==");
  assert.equal(encodeSearchParams({ shorts: true }), "EgIQCQ==");
  assert.equal(encodeSearchParams({ duration: "under_three_mins" }), "EgIYBA==");
  assert.equal(encodeSearchParams({ duration: "three_to_twenty_mins" }), "EgIYBQ==");
  assert.equal(encodeSearchParams({ duration: "over_twenty_mins" }), "EgIYAg==");
  assert.equal(encodeSearchParams({ uploadDate: "today" }), "EgIIAg==");
  assert.equal(encodeSearchParams({ uploadDate: "week" }), "EgIIAw==");
  assert.equal(encodeSearchParams({ uploadDate: "month" }), "EgIIBA==");
  assert.equal(encodeSearchParams({ uploadDate: "year" }), "EgIIBQ==");
  assert.equal(encodeSearchParams({ features: ["live"] }), "EgJAAQ==");
  assert.equal(encodeSearchParams({ live: true }), "EgJAAQ==");
  assert.equal(encodeSearchParams({ features: ["hd"] }), "EgIgAQ==");
  assert.equal(encodeSearchParams({ features: ["4k"] }), "EgJwAQ==");
  assert.equal(encodeSearchParams({ features: ["vr180"] }), "EgPQAQE=");
  assert.equal(encodeSearchParams({ features: ["location"] }), "EgO4AQE=");
  assert.equal(encodeSearchParams({ sort: "popularity" }), "CAM=");
  assert.equal(encodeSearchParams({ sort: "relevance" }), undefined);
  assert.equal(encodeSearchParams({ uploadDate: "week", type: "video" }), "EgQIAxAB");
});

test("listing continuation prefers the token beside the items", () => {
  const playlistToken = `PLAYLIST_NEXT_${"p".repeat(160)}`;
  const chipToken = `CHIP_${"c".repeat(160)}`;
  const page = {
    contents: {
      sectionListRenderer: {
        contents: [
          {
            itemSectionRenderer: {
              contents: [
                { lockupViewModel: { contentId: "aaaaaaaaaaa" } },
                { lockupViewModel: { contentId: "bbbbbbbbbbb" } },
                {
                  continuationItemViewModel: {
                    continuationCommand: {
                      innertubeCommand: {
                        commandMetadata: { webCommandMetadata: { apiUrl: "/youtubei/v1/browse" } },
                        continuationCommand: { token: playlistToken },
                      },
                    },
                  },
                },
              ],
            },
          },
          {
            continuationItemViewModel: {
              continuationCommand: {
                innertubeCommand: { continuationCommand: { token: chipToken } },
              },
            },
          },
        ],
      },
    },
  };
  const picked = listingContinuation(page, ["lockupViewModel"]);
  assert.equal(picked.token, playlistToken);
  assert.equal(picked.endpoint, "browse");

  const relatedToken = "y".repeat(180);
  const commentsToken = "x".repeat(180);
  const related = {
    panel: {
      continuationItemRenderer: {
        continuationEndpoint: {
          commandMetadata: { webCommandMetadata: { apiUrl: "/youtubei/v1/next" } },
          continuationCommand: {
            token: commentsToken,
            command: { showReloadUiCommand: { targetId: "engagement-panel-comments-section" } },
          },
        },
      },
    },
    results: [
      { lockupViewModel: { contentId: "vid11111111" } },
      {
        continuationItemRenderer: {
          continuationEndpoint: {
            commandMetadata: { webCommandMetadata: { apiUrl: "/youtubei/v1/next" } },
            continuationCommand: { token: relatedToken },
          },
        },
      },
    ],
  };
  assert.equal(listingContinuation(related, ["lockupViewModel"]).token, relatedToken);
});

test("fields projection keeps only requested top-level keys", () => {
  const projected = projectFields({ id: "a", title: "t", uploadDate: null, extra: 1 }, "title,id,missing");
  assert.deepEqual(projected, { title: "t", id: "a" });
});

test("caption kind and language selection does not invent a track", () => {
  const tracks = [
    { lang: "en", name: "English", kind: "manual", baseUrl: "https://example/en" },
    { lang: "en", name: "English auto", kind: "asr", baseUrl: "https://example/enasr" },
    { lang: "zh-TW", name: "Chinese", kind: "manual", baseUrl: "https://example/zh" },
  ];
  assert.equal(selectCaptionTrack(tracks, "zh-TW", "manual").lang, "zh-TW");
  assert.equal(selectCaptionTrack(tracks, "zh", "any").lang, "zh-TW");
  assert.equal(selectCaptionTrack(tracks, "en", "auto").kind, "asr");
  assert.throws(() => selectCaptionTrack(tracks, "ja"), /no captions available for language ja/);
  assert.throws(() => selectCaptionTrack(tracks, "zh-TW", "auto"), /no auto captions/);
});

test("hosted-compatible calls return real data", { timeout: 240_000, skip: skipNet }, async () => {
  const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"] });
  const client = new Client({ name: "regress", version: "0.0.0" });
  await client.connect(transport);
  const problems = [];
  async function call(name, args) {
    const r = await client.callTool({ name, arguments: args });
    return JSON.parse(r.content[0].text);
  }
  function check(label, cond, detail) {
    if (!cond) problems.push(`${label}: ${detail}`);
  }
  try {
    const alias = await call("youtube_search_suggest", { query: "今彩539" });
    check("suggest alias query", alias.ok && alias.data.suggestions?.length > 0, JSON.stringify(alias).slice(0, 180));

    const video = await call("youtube_video_get", { video_id: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", fields: "id,title,uploadDate,category" });
    check("video url + fields", video.ok && video.data.id === "dQw4w9WgXcQ" && video.data.uploadDate && video.data.category && !("author" in video.data), JSON.stringify(video.data));

    const enhanced = await call("youtube_video_enhanced", { video_id: "dQw4w9WgXcQ" });
    check("enhanced dates", enhanced.ok && enhanced.data.publishDate && enhanced.data.category && enhanced.data.isFamilySafe !== null, JSON.stringify({
      publishDate: enhanced.data?.publishDate, category: enhanced.data?.category, family: enhanced.data?.isFamilySafe, countries: enhanced.data?.availableCountries?.length,
    }));

    const tr = await call("youtube_video_transcript", { video_id: "5ZQUuER667w", language: "zh-TW", kind: "manual" });
    if (tr.ok) {
      check("zh-TW manual", /zh/i.test(tr.data.lang ?? "") && tr.data.isAutoGenerated === false && tr.data.segmentCount > 5, tr.data?.lang);
    } else {
      check("zh-TW honest player wall", /LOGIN_REQUIRED|captions unavailable|no captions/i.test(tr.error ?? ""), tr.error);
    }
    const enKind = await call("youtube_video_transcript", { video_id: "dQw4w9WgXcQ", language: "en", kind: "manual" });
    check("en manual kind", enKind.ok && enKind.data.kind === "manual" && enKind.data.isAutoGenerated === false && enKind.data.segmentCount > 20, enKind.error ?? enKind.data?.kind);
    const zhVideo = await call("youtube_video_get", { video_id: "5ZQUuER667w" });
    check("zh video", zhVideo.ok && /TGOP|這群人/.test(zhVideo.data.title ?? "") && zhVideo.data.viewCount > 1000, JSON.stringify(zhVideo.data ?? zhVideo.error).slice(0, 220));

    const channel = await call("youtube_channel_get", { channel_id: "https://www.youtube.com/@%E7%9C%BE%E6%A8%82%E6%A8%82539" });
    check("unicode handle", channel.ok && channel.data.handle === "@眾樂樂539", channel.data?.handle ?? channel.error);

    const about = await call("youtube_channel_about", { channel_id: "@MrBeast" });
    check("about", about.ok && about.data.description && about.data.joinedDate && about.data.country && Array.isArray(about.data.links) && about.data.links.length > 0, JSON.stringify({
      joined: about.data?.joinedDate, country: about.data?.country, links: about.data?.links?.length, desc: (about.data?.description ?? "").slice(0, 40),
    }));

    const videos = await call("youtube_channel_videos", { channel_id: "@眾樂樂539" });
    check("zhong videos", videos.ok && videos.data.count > 0 && videos.data.nextToken, `count=${videos.data?.count} token=${!!videos.data?.nextToken} ${videos.error ?? ""}`);
    if (videos.data?.nextToken) {
      const page = await call("youtube_channel_videos_page", { channel_id: "@眾樂樂539", continuation_token: videos.data.nextToken });
      const ids = new Set((videos.data.videos ?? []).map((v) => v.id));
      const fresh = (page.data?.videos ?? []).filter((v) => !ids.has(v.id));
      check("zhong videos page", page.ok && page.data.count > 0 && fresh.length > 0, `count=${page.data?.count} fresh=${fresh.length} ${page.error ?? ""}`);
    }

    const related = await call("youtube_related_videos", { video_id: "dQw4w9WgXcQ" });
    check("related", related.ok && related.data.count > 0 && related.data.nextToken, `count=${related.data?.count}`);
    if (related.data?.nextToken) {
      const page = await call("youtube_related_videos_page", { video_id: "dQw4w9WgXcQ", continuation_token: related.data.nextToken });
      check("related page", page.ok && page.data.count > 0, `count=${page.data?.count} ${page.error ?? ""}`);
    }

    const comments = await call("youtube_comments_list", { video_id: "dQw4w9WgXcQ", count: 3, sort: "newest" });
    check("newest comments", comments.ok && comments.data.count > 0 && comments.data.sort === "newest", comments.error ?? comments.data?.sort);

    const playlist = await call("youtube_playlist_get", { playlist_id: "https://www.youtube.com/playlist?list=PLoSWVnSA9vG9qV0CVCpg5WwEy3LiP7udY" });
    check("playlist", playlist.ok && playlist.data.count >= 50 && playlist.data.nextToken && playlist.data.owner, JSON.stringify({
      count: playlist.data?.count, owner: playlist.data?.owner, items: playlist.data?.itemCountText, token: !!playlist.data?.nextToken,
    }));
    const meta = await call("youtube_playlist_metadata", { playlist_id: "PLoSWVnSA9vG9qV0CVCpg5WwEy3LiP7udY" });
    check("playlist meta", meta.ok && meta.data.owner && meta.data.itemCountText && /\d/.test(meta.data.itemCountText), JSON.stringify(meta.data));
    if (playlist.data?.nextToken) {
      const page = await call("youtube_playlist_page", { playlist_id: "PLoSWVnSA9vG9qV0CVCpg5WwEy3LiP7udY", continuation_token: playlist.data.nextToken });
      const first = new Set((playlist.data.videos ?? []).map((v) => v.id));
      const fresh = (page.data?.videos ?? []).filter((v) => !first.has(v.id));
      check("playlist page", page.ok && page.data.count > 0 && fresh.length > 0, `count=${page.data?.count} fresh=${fresh.length} ${page.error ?? ""}`);
    }

    const pls = await call("youtube_channel_playlists", { channel_id: "@laogao" });
    check("channel playlists", pls.ok && pls.data.count > 0 && pls.data.playlists?.[0]?.playlistId, pls.error ?? `count=${pls.data?.count}`);
    if (pls.data?.nextToken) {
      const page = await call("youtube_channel_playlists_page", { channel_id: "@laogao", continuation_token: pls.data.nextToken });
      check("playlists page", page.ok && page.data.count >= 0, page.error ?? "page");
    }

    const posts = await call("youtube_channel_community", { channel_id: "@MrBeast" });
    check("community", posts.ok && posts.data.count > 0 && posts.data.posts?.[0]?.text, posts.error ?? `count=${posts.data?.count}`);
    if (posts.data?.nextToken) {
      const page = await call("youtube_channel_community_page", { channel_id: "@MrBeast", continuation_token: posts.data.nextToken });
      check("community page", page.ok && page.data.count > 0, `count=${page.data?.count} ${page.error ?? ""}`);
    }

    const filtered = await call("youtube_search_query", { query: "mrbeast", type: "channel", upload_date: "year" });
    check("search filters", filtered.ok && filtered.data.count > 0 && filtered.data.results.every((r) => r.type === "channel" || r.id?.startsWith("UC")), `count=${filtered.data?.count} type=${filtered.data?.results?.[0]?.type}`);

    const scoped = await call("youtube_search_query", { query: "squid", channel_id: "@MrBeast" });
    check("channel search", scoped.ok && scoped.data.count > 0 && /squid/i.test(scoped.data.results.map((r) => r.title).join(" ")), scoped.data?.results?.slice(0, 3).map((r) => r.title).join(" | ") ?? scoped.error);

    const trending = await call("youtube_trending", {});
    check("trending walled", trending.ok === false && /FEtrending|walled|API key/i.test(trending.error ?? ""), trending.error);

    assert.equal(problems.length, 0, problems.join("\n"));
  } finally {
    await client.close();
  }
});
