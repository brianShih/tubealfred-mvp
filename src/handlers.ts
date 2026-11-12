/** Contract op id → handler. sync-contract.mjs verifies coverage (unbacked ops excepted). */

import { clampInt, projectFields, unpackToken } from "./util.js";
import { getVideoDetails, getVideoEnhanced } from "./data/video.js";
import { fetchTranscript, fetchTranscriptAll } from "./data/transcript.js";
import { coerceChannelRef, coercePlaylistId, coerceVideoId, resolveYouTubeUrl } from "./data/urlresolve.js";
import { getChannelDetails, getChannelAbout, listChannelVideos, resolveBrowseId, parseListedPage } from "./data/channel.js";
import {
  listChannelTab,
  listChannelTabPage,
  listChannelPlaylists,
  listChannelPlaylistsPage,
  listChannelCommunity,
  listChannelCommunityPage,
} from "./data/tabs.js";
import { searchVideos, searchVideosPage, searchHashtag, searchHashtagPage, type SearchFilter } from "./data/search.js";
import { listComments, listCommentsPage, listReplies, listRepliesPage } from "./data/comments.js";
import { listTrending, listTrendingShorts } from "./data/trending.js";
import { getPlaylistMetadata, getPlaylistVideos, getPlaylistVideosPage } from "./data/playlist.js";
import { getRelatedVideos, getRelatedVideosPage } from "./data/related.js";
import { getSearchSuggestions } from "./data/suggest.js";
import { batchVideos, batchChannels } from "./data/batch.js";
import { innertube } from "./data/yt.js";

export type Handler = (args: Record<string, unknown>) => Promise<unknown>;

const idList = (v: unknown): string[] => {
  const ids = Array.isArray(v)
    ? v.map(String)
    : String(v ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
  return [...new Set(ids)];
};

function opt(v: unknown): string | undefined {
  if (v == null) return undefined;
  const s = String(v).trim();
  if (!s || s === "null" || s === "undefined") return undefined;
  return s;
}

function tok(a: Record<string, unknown>): string {
  return String(a.continuation_token ?? a.continuation ?? "").trim();
}

function cap(a: Record<string, unknown>, dflt: number, max = 50): number {
  return clampInt(a.count ?? a.max_results, 1, max, dflt);
}

function vid(a: Record<string, unknown>): string {
  return coerceVideoId(String(a.video_id ?? ""));
}

function chan(a: Record<string, unknown>): string {
  return coerceChannelRef(String(a.channel_id ?? ""));
}

function playlist(a: Record<string, unknown>): string {
  return coercePlaylistId(String(a.playlist_id ?? ""));
}

function flag(v: unknown): boolean {
  return v === true || v === "true" || v === 1 || v === "1";
}

function searchFilter(a: Record<string, unknown>): SearchFilter {
  const features = String(a.features ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    uploadDate: opt(a.upload_date),
    duration: opt(a.duration),
    sort: opt(a.sort),
    type: opt(a.type),
    features,
    live: flag(a.live),
    shorts: flag(a.shorts),
    channelId: opt(a.channel_id),
  };
}

function withFields(fn: Handler): Handler {
  return async (args) => {
    const data = await fn(args ?? {});
    const fields = args?.fields;
    if (fields == null || fields === "") return data;
    if (data && typeof data === "object" && Array.isArray((data as { results?: unknown }).results)) {
      const record = data as { results: Array<Record<string, unknown>> };
      return {
        ...record,
        results: record.results.map((row) =>
          row && row.ok === true && row.data && typeof row.data === "object"
            ? { ...row, data: projectFields(row.data, fields) }
            : row,
        ),
      };
    }
    return projectFields(data, fields);
  };
}

const RAW: Record<string, Handler> = {
  video_details: (a) => getVideoDetails(vid(a)),
  video_enhanced: (a) => getVideoEnhanced(vid(a)),
  video_transcript_fast: (a) => fetchTranscript(vid(a), opt(a.language) ?? opt(a.lang), opt(a.kind)),
  video_transcript_full: (a) => fetchTranscriptAll(vid(a)),
  video_related: async (a) => {
    const id = vid(a);
    const n = cap(a, 20);
    const token = tok(a);
    if (token) return { videoId: id, ...(await getRelatedVideosPage(token, n)) };
    return getRelatedVideos(id, n);
  },
  video_related_page: async (a) => {
    const parsed = await getRelatedVideosPage(tok(a), cap(a, 20));
    return { videoId: opt(a.video_id) ? vid(a) : null, ...parsed };
  },
  video_comments: (a) => listComments(vid(a), cap(a, 20), "US", opt(a.sort)),
  video_comments_page: async (a) => {
    const parsed = await listCommentsPage(tok(a), cap(a, 20));
    return { videoId: opt(a.video_id) ? vid(a) : null, ...parsed };
  },
  video_comment_replies: (a) =>
    listReplies(vid(a), String(a.comment_id ?? "").trim(), cap(a, 20), "US", opt(a.sort)),
  video_comment_replies_page: (a) =>
    listRepliesPage(tok(a), String(a.comment_id ?? "").trim(), cap(a, 20)),
  utility_resolve: (a) => Promise.resolve(resolveYouTubeUrl(String(a.url ?? ""))),
  channel_details: (a) => getChannelDetails(chan(a)),
  channel_about: (a) => getChannelAbout(chan(a)),
  channel_videos: async (a) => {
    const token = tok(a);
    const n = cap(a, 30);
    if (token) {
      const { endpoint, token: raw } = unpackToken(token, "browse");
      const page = await innertube(endpoint, { continuation: raw });
      const parsed = parseListedPage(page, n);
      return { channelId: chan(a), count: parsed.items.length, nextToken: parsed.nextToken, videos: parsed.items };
    }
    return listChannelVideos(chan(a), n);
  },
  channel_videos_page: async (a) => {
    const { endpoint, token } = unpackToken(tok(a), "browse");
    if (!token) throw new Error("continuation_token is required");
    const page = await innertube(endpoint, { continuation: token });
    const parsed = parseListedPage(page, cap(a, 30));
    return { channelId: opt(a.channel_id) ?? null, count: parsed.items.length, nextToken: parsed.nextToken, videos: parsed.items };
  },
  channel_shorts: async (a) => {
    const n = cap(a, 20);
    const token = tok(a);
    if (token) {
      const parsed = await listChannelTabPage(token, n);
      return { count: parsed.items.length, nextToken: parsed.nextToken, shorts: parsed.items };
    }
    const browseId = await resolveBrowseId(chan(a));
    const parsed = await listChannelTab(browseId, "shorts", n);
    return { channelId: browseId, count: parsed.items.length, nextToken: parsed.nextToken, shorts: parsed.items };
  },
  channel_streams: async (a) => {
    const n = cap(a, 20);
    const token = tok(a);
    if (token) {
      const parsed = await listChannelTabPage(token, n);
      return { count: parsed.items.length, nextToken: parsed.nextToken, streams: parsed.items };
    }
    const browseId = await resolveBrowseId(chan(a));
    const parsed = await listChannelTab(browseId, "streams", n);
    return { channelId: browseId, count: parsed.items.length, nextToken: parsed.nextToken, streams: parsed.items };
  },
  channel_shorts_page: async (a) => {
    const parsed = await listChannelTabPage(tok(a), cap(a, 20));
    return { channelId: opt(a.channel_id) ?? null, count: parsed.items.length, nextToken: parsed.nextToken, shorts: parsed.items };
  },
  channel_streams_page: async (a) => {
    const parsed = await listChannelTabPage(tok(a), cap(a, 20));
    return { channelId: opt(a.channel_id) ?? null, count: parsed.items.length, nextToken: parsed.nextToken, streams: parsed.items };
  },
  channel_playlists: async (a) => {
    const token = tok(a);
    const n = cap(a, 30);
    if (token) return listChannelPlaylistsPage(token, n);
    return listChannelPlaylists(chan(a), n);
  },
  channel_playlists_page: (a) => listChannelPlaylistsPage(tok(a), cap(a, 30)),
  channel_community: async (a) => {
    const token = tok(a);
    const n = cap(a, 20);
    if (token) return listChannelCommunityPage(token, n);
    return listChannelCommunity(chan(a), n);
  },
  channel_community_page: (a) => listChannelCommunityPage(tok(a), cap(a, 20)),
  playlist_metadata: (a) => getPlaylistMetadata(playlist(a)),
  playlist_contents: async (a) => {
    const token = tok(a);
    const n = cap(a, 100, 100);
    if (token) return getPlaylistVideosPage(token, n);
    return getPlaylistVideos(playlist(a), n);
  },
  playlist_page: (a) => getPlaylistVideosPage(tok(a), cap(a, 100, 100)),
  search: async (a) => {
    const query = String(a.query ?? "").trim();
    const token = tok(a);
    const n = cap(a, 10);
    if (token) return searchVideosPage(token, n);
    if (!query) throw new Error("query is required");
    return searchVideos(query, n, searchFilter(a));
  },
  search_page: (a) => searchVideosPage(tok(a), cap(a, 10)),
  search_suggestions: (a) => {
    const q = String(a.q ?? a.query ?? "").trim();
    if (!q) throw new Error("q is required");
    return getSearchSuggestions(q, opt(a.prev));
  },
  search_hashtag: async (a) => {
    const tag = String(a.hashtag ?? a.tag ?? "").trim();
    const token = tok(a);
    const n = cap(a, 10);
    if (token) return searchHashtagPage(token, n);
    if (!tag) throw new Error("hashtag is required");
    return searchHashtag(tag, n);
  },
  search_hashtag_page: (a) => searchHashtagPage(tok(a), cap(a, 10)),
  trending: (a) => listTrending(String(a.region ?? "US").trim().toUpperCase() || "US", cap(a, 20)),
  trending_shorts: (a) => listTrendingShorts(String(a.region ?? "US").trim().toUpperCase() || "US", cap(a, 20)),
  videos_batch: (a) => batchVideos(idList(a.ids), a.max_results ? cap(a, 50) : undefined),
  channels_batch: (a) => batchChannels(idList(a.ids), a.max_results ? cap(a, 50) : undefined),
};

export const HANDLERS: Record<string, Handler> = Object.fromEntries(
  Object.entries(RAW).map(([id, fn]) => [id, withFields(fn)]),
);
