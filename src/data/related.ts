import { innertube } from "./yt.js";
import { parseListedPage } from "./channel.js";
import { unpackToken } from "../util.js";
import { coerceVideoId } from "./urlresolve.js";

/** Videos related to a video, from the watch-next rail of the watch page. */
export async function getRelatedVideos(videoId: string, max = 20) {
  const id = coerceVideoId(videoId);
  const page = await innertube("next", { videoId: id });
  const parsed = parseListedPage(page, max + 1, ["lockupViewModel", "compactVideoRenderer", "videoRenderer"]);
  const videos = parsed.items.filter((item) => item.id !== id).slice(0, max);
  return { videoId: id, count: videos.length, nextToken: parsed.nextToken, videos };
}

export async function getRelatedVideosPage(continuation: string, max = 20) {
  const { endpoint, token } = unpackToken(continuation, "next");
  if (!token) throw new Error("continuation_token is required");
  const page = await innertube(endpoint, { continuation: token });
  const parsed = parseListedPage(page, max, ["lockupViewModel", "compactVideoRenderer", "videoRenderer"]);
  return { count: parsed.items.length, nextToken: parsed.nextToken, videos: parsed.items };
}
