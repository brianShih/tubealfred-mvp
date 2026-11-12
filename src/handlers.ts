/** Contract op id → handler. sync-contract.mjs verifies every contract id has a key here. */

import { clampInt } from "./util.js";
import { getVideoDetails } from "./data/video.js";
import { fetchTranscript } from "./data/transcript.js";
import { resolveYouTubeUrl } from "./data/urlresolve.js";
import { getChannelDetails, listChannelVideos } from "./data/channel.js";
import { searchVideos } from "./data/search.js";
import { listComments } from "./data/comments.js";
import { listTrending } from "./data/trending.js";

export type Handler = (args: Record<string, unknown>) => Promise<unknown>;

export const HANDLERS: Record<string, Handler> = {
  video_details: (a) => getVideoDetails(String(a.video_id ?? "").trim()),
  video_transcript_fast: (a) =>
    fetchTranscript(String(a.video_id ?? "").trim(), a.lang ? String(a.lang).trim() : undefined),
  utility_resolve: (a) => Promise.resolve(resolveYouTubeUrl(String(a.url ?? ""))),
  channel_details: (a) => getChannelDetails(String(a.channel_id ?? "").trim()),
  channel_videos: (a) =>
    listChannelVideos(
      String(a.channel_id ?? "").trim(),
      clampInt(a.max_results, 1, 50, 20)
    ),
  search: (a) =>
    searchVideos(
      String(a.query ?? "").trim(),
      clampInt(a.max_results, 1, 50, 10)
    ),
  video_comments: (a) =>
    listComments(String(a.video_id ?? "").trim(), clampInt(a.max_results, 1, 50, 20)),
  trending: (a) =>
    listTrending(
      String(a.region ?? "US").trim().toUpperCase() || "US",
      clampInt((a as any).max_results, 1, 50, 20)
    ),
};
