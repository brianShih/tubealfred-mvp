import { fetchInitialData } from "./yt.js";
import { deepFindAll } from "../util.js";
import { toVideoListItem, type VideoListItem } from "./channel.js";
import { hasOfficialKey, officialTrending } from "./ytdata.js";

/**
 * Trending is walled for keyless InnerTube calls (verified 2026-11-12 across
 * WEB/ANDROID/TV clients, fresh clientVersions, browser headers, visitorData,
 * consent cookies, and the /feed/trending HTML shell). Paths: (1) official
 * YouTube Data API fallback when TUBEALFRED_MVP_YT_API_KEY is set; (2) legacy
 * HTML scan in case the wall lifts; (3) an honest explanatory error.
 */
export async function listTrending(region = "US", max = 20) {
  const r = region.toUpperCase();
  if (hasOfficialKey()) {
    const page = await officialTrending(r, max);
    return { region: r, count: page.items.length, source: "official-api", videos: page.items, nextToken: page.nextToken };
  }
  let lastError: unknown = null;
  try {
    const data = await fetchInitialData(`https://www.youtube.com/feed/trending?gl=${r}`);
    const items: VideoListItem[] = [];
    for (const renderer of [...deepFindAll(data, "lockupViewModel"), ...deepFindAll(data, "videoRenderer")]) {
      const item = toVideoListItem(renderer);
      if (item) items.push(item);
      if (items.length >= max) break;
    }
    if (items.length > 0) return { region: r, count: items.length, source: "html", videos: items };
  } catch (err) {
    lastError = err;
  }
  throw new Error(
    TRENDS_WALL + (lastError instanceof Error ? ` (last page error: ${lastError.message})` : "")
  );
}

export async function listTrendingShorts(_region = "US", _max = 20): Promise<never> {
  throw new Error(
    "trending shorts is walled keyless: FEtrending is rejected via InnerTube and the official YouTube Data API has no shorts trending chart (verified 2026-11-12)"
  );
}

const TRENDS_WALL =
  "YouTube trending is currently unreachable without credentials: the FEtrending browse endpoint returns HTTP 400 for keyless calls and /feed/trending serves an empty shell (verified 2026-11-12). Set TUBEALFRED_MVP_YT_API_KEY to enable the official-API fallback.";
