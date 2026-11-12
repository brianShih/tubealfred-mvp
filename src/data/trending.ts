import { fetchInitialData } from "./yt.js";
import { deepFindAll } from "../util.js";
import { toVideoListItem, type VideoListItem } from "./channel.js";

/**
 * Trending is currently walled for keyless callers (verified 2026-11-12):
 * the InnerTube browseId "FEtrending" answers HTTP 400 (with or without
 * browser headers/visitorData/consent cookies), and /feed/trending HTML
 * renders an empty shell. We scan the page anyway in case the wall lifts,
 * and otherwise surface that honestly instead of guessing.
 */
const TRENDING_UNAVAILABLE =
  "YouTube trending is currently unreachable without credentials: the FEtrending browse endpoint returns HTTP 400 for keyless calls and /feed/trending serves an empty shell (verified 2026-11-12). Planned: cookie-session or official-API fallback.";

export async function listTrending(region = "US", max = 20) {
  const r = region.toUpperCase();
  let lastError: unknown = null;
  try {
    const data = await fetchInitialData(`https://www.youtube.com/feed/trending?gl=${r}`);
    const items: VideoListItem[] = [];
    for (const renderer of [...deepFindAll(data, "lockupViewModel"), ...deepFindAll(data, "videoRenderer")]) {
      const item = toVideoListItem(renderer);
      if (item) items.push(item);
      if (items.length >= max) break;
    }
    if (items.length > 0) return { region: r, count: items.length, videos: items };
  } catch (err) {
    lastError = err;
  }
  const detail =
    lastError instanceof Error ? ` (last page error: ${lastError.message})` : "";
  throw new Error(TRENDING_UNAVAILABLE + detail);
}
