import { innertube } from "./yt.js";
import { deepFindAll, lastContinuationToken } from "../util.js";
import { toVideoListItem, type VideoListItem } from "./channel.js";

/** Videos related to a video, from the watch-next rail of the watch page. */
export async function getRelatedVideos(videoId: string, max = 20) {
  const page = await innertube("next", { videoId });
  const items: VideoListItem[] = [];
  for (const r of deepFindAll(page, "lockupViewModel")) {
    const item = toVideoListItem(r);
    if (item && item.id !== videoId) items.push(item);
    if (items.length >= max) break;
  }
  return {
    videoId,
    count: items.length,
    nextToken: lastContinuationToken(page),
    videos: items,
  };
}

export async function getRelatedVideosPage(continuation: string, max = 20) {
  const page = await innertube("next", { continuation });
  const items: VideoListItem[] = [];
  for (const r of deepFindAll(page, "lockupViewModel")) {
    const item = toVideoListItem(r);
    if (item) items.push(item);
    if (items.length >= max) break;
  }
  return { count: items.length, nextToken: lastContinuationToken(page), videos: items };
}
