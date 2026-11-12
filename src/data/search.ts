import { innertube } from "./yt.js";
import { deepFindAll } from "../util.js";
import { toVideoListItem, type VideoListItem } from "./channel.js";

export async function searchVideos(query: string, max = 10, gl = "US") {
  const page = await innertube("search", { query }, gl);
  const items: VideoListItem[] = [];
  for (const r of deepFindAll(page, "videoRenderer")) {
    const item = toVideoListItem(r);
    if (item) items.push(item);
    if (items.length >= max) break;
  }
  return { query, count: items.length, results: items };
}
