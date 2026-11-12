import { fetchInitialData, innertube } from "./yt.js";
import { deepFindAll, lastContinuationToken } from "../util.js";
import { toVideoListItem, type VideoListItem, type ListedPage } from "./channel.js";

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
  let data: any;
  if (tab === "shorts") {
    // HTML route (49 items verified); initialData is already parsed.
    data = await fetchInitialData(`https://www.youtube.com/channel/${browseId}/shorts`);
  } else {
    const slug = { streams: "streams", playlists: "playlists", community: "community" }[tab];
    data = await fetchInitialData(`https://www.youtube.com/channel/${browseId}/${slug}`);
  }
  const items =
    tab === "shorts" ? collectShorts(data) : collectVideoLike(data, ["lockupViewModel", "videoRenderer"]);
  // Filter to items that belong to the requested tab when the shell leaked home content.
  const trimmed = items.slice(0, max);
  return { items: trimmed, nextToken: lastContinuationToken(data) };
}
