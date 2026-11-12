import { innertube, nextPage } from "./yt.js";
import { deepFindAll, lastContinuationToken } from "../util.js";
import { toVideoListItem, type VideoListItem } from "./channel.js";

function collect(page: unknown, max: number, excludeId?: string): VideoListItem[] {
  const items: VideoListItem[] = [];
  for (const r of [...deepFindAll(page, "videoRenderer"), ...deepFindAll(page, "lockupViewModel")]) {
    const item = toVideoListItem(r);
    if (item && item.id !== excludeId) items.push(item);
    if (items.length >= max) break;
  }
  return items;
}

export async function searchVideos(query: string, max = 10, gl = "US") {
  const page = await innertube("search", { query }, gl);
  const items = collect(page, max);
  return { query, count: items.length, nextToken: lastContinuationToken(page), results: items };
}

export async function searchHashtag(tag: string, max = 10, gl = "US") {
  const clean = tag.replace(/^#+/, "").trim();
  const r = await searchVideos(`#${clean}`, max, gl);
  return { tag: clean, count: r.count, nextToken: r.nextToken, results: r.results };
}

export async function searchHashtagPage(continuation: string, max = 10, gl = "US") {
  const page = await nextPage("search", continuation, gl);
  const items = collect(page, max);
  return { count: items.length, nextToken: lastContinuationToken(page), results: items };
}

export async function searchVideosPage(continuation: string, max = 10, gl = "US") {
  const page = await nextPage("search", continuation, gl);
  const items = collect(page, max);
  return { count: items.length, nextToken: lastContinuationToken(page), results: items };
}
