/** Contract op id → handler. sync-contract.mjs verifies coverage (unbacked ops excepted). */

import { clampInt } from "./util.js";
import { getVideoDetails, getVideoEnhanced } from "./data/video.js";
import { fetchTranscript, fetchTranscriptAll } from "./data/transcript.js";
import { resolveYouTubeUrl } from "./data/urlresolve.js";
import { getChannelDetails, getChannelAbout, listChannelVideos, resolveChannel, parseListedPage } from "./data/channel.js";
import { listChannelTab, listChannelTabPage } from "./data/tabs.js";
import { searchVideos, searchVideosPage, searchHashtag, searchHashtagPage } from "./data/search.js";
import { listComments, listCommentsPage, listReplies, listRepliesPage } from "./data/comments.js";
import { listTrending, listTrendingShorts } from "./data/trending.js";
import { getPlaylistMetadata, getPlaylistVideos, getPlaylistVideosPage } from "./data/playlist.js";
import { getRelatedVideos, getRelatedVideosPage } from "./data/related.js";
import { getSearchSuggestions } from "./data/suggest.js";
import { batchVideos, batchChannels } from "./data/batch.js";
import { innertube } from "./data/yt.js";

export type Handler = (args: Record<string, unknown>) => Promise<unknown>;

const idList = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.map(String);
  return String(v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
};

export const HANDLERS: Record<string, Handler> = {
  video_details: (a) => getVideoDetails(String(a.video_id ?? "").trim()),
  video_enhanced: (a) => getVideoEnhanced(String(a.video_id ?? "").trim()),
  video_transcript_fast: (a) =>
    fetchTranscript(String(a.video_id ?? "").trim(), a.lang ? String(a.lang).trim() : undefined),
  video_transcript_full: (a) => fetchTranscriptAll(String(a.video_id ?? "").trim()),
  video_related: (a) =>
    getRelatedVideos(String(a.video_id ?? "").trim(), clampInt(a.max_results, 1, 50, 20)),
  video_related_page: (a) =>
    getRelatedVideosPage(String(a.continuation ?? ""), clampInt(a.max_results, 1, 50, 20)),
  video_comments: (a) =>
    listComments(String(a.video_id ?? "").trim(), clampInt(a.max_results, 1, 50, 20)),
  video_comments_page: (a) =>
    listCommentsPage(String(a.continuation ?? ""), clampInt(a.max_results, 1, 50, 20)),
  video_comment_replies: (a) =>
    listReplies(
      String(a.video_id ?? "").trim(),
      String(a.comment_id ?? "").trim(),
      clampInt(a.max_results, 1, 50, 20)
    ),
  video_comment_replies_page: (a) =>
    listRepliesPage(
      String(a.continuation ?? ""),
      String(a.comment_id ?? "").trim(),
      clampInt(a.max_results, 1, 50, 20)
    ),
  utility_resolve: (a) => Promise.resolve(resolveYouTubeUrl(String(a.url ?? ""))),
  channel_details: (a) => getChannelDetails(String(a.channel_id ?? "").trim()),
  channel_about: (a) => getChannelAbout(String(a.channel_id ?? "").trim()),
  channel_videos: (a) =>
    listChannelVideos(String(a.channel_id ?? "").trim(), clampInt(a.max_results, 1, 50, 20)),
  channel_videos_page: async (a) => {
    const page = await innertube("browse", { continuation: String(a.continuation ?? "") });
    const parsed = parseListedPage(page, clampInt(a.max_results, 1, 50, 20));
    return { count: parsed.items.length, nextToken: parsed.nextToken, videos: parsed.items };
  },
  channel_shorts: async (a) => {
    const { browseId } = await resolveChannel(String(a.channel_id ?? "").trim());
    const parsed = await listChannelTab(browseId, "shorts", clampInt(a.max_results, 1, 50, 20));
    return { channelId: browseId, count: parsed.items.length, nextToken: parsed.nextToken, shorts: parsed.items };
  },
  channel_streams: async (a) => {
    const { browseId } = await resolveChannel(String(a.channel_id ?? "").trim());
    const parsed = await listChannelTab(browseId, "streams", clampInt(a.max_results, 1, 50, 20));
    return { channelId: browseId, count: parsed.items.length, nextToken: parsed.nextToken, streams: parsed.items };
  },
  playlist_metadata: (a) => getPlaylistMetadata(String(a.playlist_id ?? "").trim()),
  playlist_contents: (a) =>
    getPlaylistVideos(String(a.playlist_id ?? "").trim(), clampInt(a.max_results, 1, 50, 50)),
  playlist_page: (a) =>
    getPlaylistVideosPage(String(a.continuation ?? ""), clampInt(a.max_results, 1, 50, 50)),
  channel_shorts_page: async (a) => {
    const parsed = await listChannelTabPage(String(a.continuation ?? ""), clampInt(a.max_results, 1, 50, 20));
    return { count: parsed.items.length, nextToken: parsed.nextToken, shorts: parsed.items };
  },
  channel_streams_page: async (a) => {
    const parsed = await listChannelTabPage(String(a.continuation ?? ""), clampInt(a.max_results, 1, 50, 20));
    return { count: parsed.items.length, nextToken: parsed.nextToken, streams: parsed.items };
  },
  search_hashtag_page: (a) =>
    searchHashtagPage(String(a.continuation ?? ""), clampInt(a.max_results, 1, 50, 10)),
  trending_shorts: (a) =>
    listTrendingShorts(
      String(a.region ?? "US").trim().toUpperCase() || "US",
      clampInt(a.max_results, 1, 50, 20)
    ),
  search: (a) =>
    searchVideos(String(a.query ?? "").trim(), clampInt(a.max_results, 1, 50, 10)),
  search_page: (a) =>
    searchVideosPage(String(a.continuation ?? ""), clampInt(a.max_results, 1, 50, 10)),
  search_suggestions: (a) => getSearchSuggestions(String(a.query ?? "").trim()),
  search_hashtag: (a) =>
    searchHashtag(String(a.tag ?? "").trim(), clampInt(a.max_results, 1, 50, 10)),
  trending: (a) =>
    listTrending(
      String(a.region ?? "US").trim().toUpperCase() || "US",
      clampInt(a.max_results, 1, 50, 20)
    ),
  videos_batch: (a) => batchVideos(idList(a.ids), a.max_results ? clampInt(a.max_results, 1, 50, 50) : undefined),
  channels_batch: (a) => batchChannels(idList(a.ids), a.max_results ? clampInt(a.max_results, 1, 50, 50) : undefined),
};
