import { innertube } from "./yt.js";
import { deepFindAll, deepFind, lastContinuationToken, pickText } from "../util.js";
import { toVideoListItem, type VideoListItem } from "./channel.js";

/** A YouTube playlist is browsed as "VL" + playlist id. */
function vlBrowseId(playlistId: string): string {
  return playlistId.startsWith("VL") ? playlistId : `VL${playlistId}`;
}

export async function getPlaylistMetadata(playlistId: string) {
  const id = vlBrowseId(playlistId.trim());
  const page = await innertube("browse", { browseId: id });
  const header = deepFind(page, "pageHeaderRenderer") ?? deepFind(page, "playlistHeaderRenderer") ?? {};
  const ownerName = deepFind(page, "ownerText");
  const countText = pickText(deepFind(page, "statsText")) ?? pickText(deepFind(page, "numVideosText"));
  return {
    playlistId,
    browseId: id,
    title: (typeof header?.pageTitle === "string" ? header.pageTitle : null) ?? pickText(deepFind(page, "title")) ?? null,
    owner: pickText(ownerName) ?? null,
    ownerChannelId: deepFind(page, "browseId") ?? null,
    itemCountText: countText,
    description: pickText(deepFind(page, "descriptionText")) ?? null,
  };
}

export async function getPlaylistVideos(playlistId: string, max = 50) {
  const meta = await getPlaylistMetadata(playlistId);
  const page = await innertube("browse", { browseId: meta.browseId });
  const items: VideoListItem[] = [];
  for (const r of deepFindAll(page, "lockupViewModel")) {
    const item = toVideoListItem(r);
    if (item) items.push(item);
    if (items.length >= max) break;
  }
  return {
    playlistId: meta.playlistId,
    title: meta.title,
    itemCountText: meta.itemCountText,
    owner: meta.owner,
    count: items.length,
    nextToken: lastContinuationToken(page),
    videos: items,
  };
}

export async function getPlaylistVideosPage(continuation: string, max = 50) {
  const page = await innertube("browse", { continuation });
  const items: VideoListItem[] = [];
  for (const r of deepFindAll(page, "lockupViewModel")) {
    const item = toVideoListItem(r);
    if (item) items.push(item);
    if (items.length >= max) break;
  }
  return {
    count: items.length,
    nextToken: lastContinuationToken(page),
    videos: items,
  };
}
