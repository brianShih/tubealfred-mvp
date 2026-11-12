import { fetchInitialData, innertube } from "./yt.js";
import { deepFindAll, firstContinuationToken, lastContinuationToken } from "../util.js";
import { toVideoListItem, type VideoListItem, type ListedPage } from "./channel.js";
import { hasOfficialKey, officialChannelPlaylists } from "./ytdata.js";

/** The WEB "shorts" browse-tab proto (verified against production 2026-11-12). */
export const SHORTS_TAB_PARAMS = "EgZzaG9ydHPyBgUKA5oBAA==";

function collectVideoLike(data: any, keys: string[]): VideoListItem[] {
  const items: VideoListItem[] = [];
  for (const key of keys) {
    for (const r of deepFindAll(data, key)) {
      const item = toVideoListItem(r);
      if (item) items.push(item);
    }
  }
  return items;
}

/** Parse a shorts page: items are shortsLockupViewModel with IDs in entity/urls. */
function collectShorts(data: any): VideoListItem[] {
  const items: VideoListItem[] = [];
  for (const vm of deepFindAll(data, "shortsLockupViewModel")) {
    const id =
      typeof vm?.entityId === "string" && /^shorts-[A-Za-z0-9_-]{11}$/.test(vm.entityId)
        ? vm.entityId.slice("shorts-".length)
        : (JSON.stringify(vm?.thumbnailViewModel ?? "").match(/\/vi\/([A-Za-z0-9_-]{11})\//) ?? [])[1] ??
          (JSON.stringify(vm?.onTap ?? "").match(/(?:videoId|video_id)"?:"?([A-Za-z0-9_-]{11})/) ?? [])[1] ??
          null;
    if (!id) continue;
    const title = typeof vm?.overlayMetadata?.primaryText?.content === "string" ? vm.overlayMetadata.primaryText.content : null;
    const views = typeof vm?.overlayMetadata?.secondaryText?.content === "string" ? vm.overlayMetadata.secondaryText.content : null;
    items.push({ id, title, length: "short", published: null, views });
  }
  return items;
}

/**
 * Channel short-form / live tabs. "shorts" uses the verified InnerTube proto;
 * "streams" / "playlists" / "community" have no accepted keyless browse proto
 * (verified 2026-11-12), so their pages are read from the channel HTML route.
 */
export async function listChannelTab(
  browseId: string,
  tab: "shorts" | "streams" | "playlists" | "community",
  max: number
): Promise<ListedPage<VideoListItem>> {
  if (tab === "playlists" && hasOfficialKey()) {
    return (await officialChannelPlaylists(browseId, max)) as unknown as ListedPage<VideoListItem>;
  }
  if (tab === "community") {
    throw new Error(
      "channel community posts are walled: no accepted keyless tab proto, HTML route renders a shell, and the official YouTube Data API has no community endpoint (2026-11-12)"
    );
  }
  let data: any;
  if (tab === "shorts") {
    // HTML route (49 items verified); initialData is already parsed.
    data = await fetchInitialData(`https://www.youtube.com/channel/${browseId}/shorts`);
  } else if (tab === "streams") {
    data = await fetchInitialData(`https://www.youtube.com/channel/${browseId}/streams`);
  } else {
    data = await fetchInitialData(`https://www.youtube.com/channel/${browseId}/playlists`);
  }
  if (tab === "playlists") {
    // Detected shell: the playlists HTML route hydrates server-side only for
    // shorts/streams. Without an official key, surface the constraint.
    const shellLeaked = deepFindAll(data, "gridPlaylistRenderer").length === 0;
    if (shellLeaked || data == null) {
      throw new Error(
        "channel playlists are walled keyless: tab proto rejected and HTML route renders a shell (2026-11-12); set TUBEALFRED_MVP_YT_API_KEY for the official-API fallback"
      );
    }
    const items = collectVideoLike(data, ["lockupViewModel"]).slice(0, max);
    return { items, nextToken: firstContinuationToken(data) };
  }
  const items = tab === "shorts" ? collectShorts(data) : collectVideoLike(data, ["lockupViewModel", "videoRenderer"]);
  const trimmed = items.slice(0, max);
  return { items: trimmed, nextToken: firstContinuationToken(data) };
}

/** Continuation page for shorts/streams/community-style channel tabs. */
export async function listChannelTabPage(continuation: string, max: number): Promise<ListedPage<VideoListItem>> {
  const page = await innertube("browse", { continuation });
  if (deepFindAll(page, "shortsLockupViewModel").length > 0) {
    const items = collectShorts(page).slice(0, max);
    return { items, nextToken: firstContinuationToken(page) };
  }
  const items = collectVideoLike(page, ["lockupViewModel", "videoRenderer"]).slice(0, max);
  return { items, nextToken: firstContinuationToken(page) };
}
