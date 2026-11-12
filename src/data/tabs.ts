import { fetchInitialData, innertube } from "./yt.js";
import { deepFindAll, listingContinuation, packToken, textOf, unpackToken } from "../util.js";
import { resolveBrowseId, toVideoListItem, type VideoListItem, type ListedPage } from "./channel.js";
import { playlistCardsFrom } from "./playlist.js";
import { hasOfficialKey, officialChannelPlaylists } from "./ytdata.js";

/** Tab protos copied from live channel tab endpoints (verified 2026-11-12). */
export const SHORTS_TAB_PARAMS = "EgZzaG9ydHPyBgUKA5oBAA==";
export const STREAMS_TAB_PARAMS = "EgdzdHJlYW1z8gYECgJ6AA==";
export const PLAYLISTS_TAB_PARAMS = "EglwbGF5bGlzdHPyBgoKCEIGCgIQaCIA";
export const POSTS_TAB_PARAMS = "EgVwb3N0c_IGBAoCSgA=";

const TAB_PARAMS = {
  shorts: SHORTS_TAB_PARAMS,
  streams: STREAMS_TAB_PARAMS,
  playlists: PLAYLISTS_TAB_PARAMS,
  posts: POSTS_TAB_PARAMS,
} as const;

function collectVideoLike(data: any, keys: string[]): VideoListItem[] {
  const items: VideoListItem[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    for (const r of deepFindAll(data, key)) {
      const item = toVideoListItem(r);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
  }
  return items;
}

/** Parse a shorts page: items are shortsLockupViewModel with IDs in entity/urls. */
function collectShorts(data: any): VideoListItem[] {
  const items: VideoListItem[] = [];
  const seen = new Set<string>();
  for (const vm of deepFindAll(data, "shortsLockupViewModel")) {
    const id =
      typeof vm?.entityId === "string" && /^shorts-[A-Za-z0-9_-]{11}$/.test(vm.entityId)
        ? vm.entityId.slice("shorts-".length)
        : (JSON.stringify(vm?.thumbnailViewModel ?? "").match(/\/vi\/([A-Za-z0-9_-]{11})\//) ?? [])[1] ??
          (JSON.stringify(vm?.onTap ?? "").match(/(?:videoId|video_id)"?:"?([A-Za-z0-9_-]{11})/) ?? [])[1] ??
          null;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const title = typeof vm?.overlayMetadata?.primaryText?.content === "string" ? vm.overlayMetadata.primaryText.content : null;
    const views = typeof vm?.overlayMetadata?.secondaryText?.content === "string" ? vm.overlayMetadata.secondaryText.content : null;
    items.push({ id, title, length: "short", published: null, views, type: "shorts" });
  }
  return items;
}

function selectedTabTitle(page: any): string | null {
  const tabs = deepFindAll(page, "tabRenderer");
  const selected = tabs.find((t: any) => t?.selected);
  return typeof selected?.title === "string" ? selected.title : null;
}

function listingToken(page: any, keys: string[]): string | null {
  const cont = listingContinuation(page, keys);
  return packToken(cont?.endpoint ?? "browse", cont?.token ?? null);
}

export interface PlaylistCard {
  playlistId: string;
  title: string | null;
  videoCount: string | null;
}

export interface CommunityPost {
  postId: string | null;
  author: string | null;
  text: string | null;
  published: string | null;
  likes: string | null;
  videoId: string | null;
  imageUrl: string | null;
}

function parsePosts(page: any, max: number): CommunityPost[] {
  const posts: CommunityPost[] = [];
  const seen = new Set<string>();
  for (const r of deepFindAll(page, "backstagePostRenderer")) {
    const postId = typeof r?.postId === "string" ? r.postId : null;
    if (postId && seen.has(postId)) continue;
    if (postId) seen.add(postId);
    const runs = r?.contentText?.runs;
    const text = Array.isArray(runs) ? runs.map((x: any) => x?.text ?? "").join("") : textOf(r?.contentText);
    const published = r?.publishedTimeText?.runs?.[0]?.text ?? textOf(r?.publishedTimeText);
    const likes = r?.voteCount?.simpleText ?? r?.voteCount?.accessibility?.accessibilityData?.label ?? null;
    const attachment = r?.backstageAttachment;
    const videoId = typeof attachment?.videoRenderer?.videoId === "string"
      ? attachment.videoRenderer.videoId
      : null;
    const thumbs = attachment?.backstageImageRenderer?.image?.thumbnails;
    const imageUrl = Array.isArray(thumbs) && thumbs.length ? thumbs[thumbs.length - 1]?.url ?? null : null;
    if (!text && !postId) continue;
    posts.push({
      postId,
      author: textOf(r?.authorText),
      text: text || null,
      published: published || null,
      likes: typeof likes === "string" ? likes : null,
      videoId,
      imageUrl,
    });
    if (posts.length >= max) break;
  }
  return posts;
}

async function browseTab(browseId: string, params: string): Promise<any> {
  return innertube("browse", { browseId, params });
}

/**
 * Channel short-form / live tabs. Shorts and streams try the verified browse
 * proto, then the HTML route. Playlists and posts are separate exports.
 */
export async function listChannelTab(
  browseId: string,
  tab: "shorts" | "streams",
  max: number,
): Promise<ListedPage<VideoListItem>> {
  const params = TAB_PARAMS[tab];
  let data = await browseTab(browseId, params);
  let items = tab === "shorts" ? collectShorts(data) : collectVideoLike(data, ["lockupViewModel", "videoRenderer"]);
  if (!items.length) {
    const route = tab === "shorts" ? "shorts" : "streams";
    data = await fetchInitialData(`https://www.youtube.com/channel/${browseId}/${route}`);
    items = tab === "shorts" ? collectShorts(data) : collectVideoLike(data, ["lockupViewModel", "videoRenderer"]);
  }
  const keys = tab === "shorts" ? ["shortsLockupViewModel"] : ["lockupViewModel", "videoRenderer"];
  return { items: items.slice(0, max), nextToken: listingToken(data, keys) };
}

/** Continuation page for shorts/streams channel tabs. */
export async function listChannelTabPage(continuation: string, max: number): Promise<ListedPage<VideoListItem>> {
  const { endpoint, token } = unpackToken(continuation, "browse");
  if (!token) throw new Error("continuation_token is required");
  const page = await innertube(endpoint, { continuation: token });
  if (deepFindAll(page, "shortsLockupViewModel").length > 0) {
    const items = collectShorts(page).slice(0, max);
    return { items, nextToken: listingToken(page, ["shortsLockupViewModel"]) };
  }
  const items = collectVideoLike(page, ["lockupViewModel", "videoRenderer"]).slice(0, max);
  return { items, nextToken: listingToken(page, ["lockupViewModel", "videoRenderer"]) };
}

function mapOfficialPlaylists(items: any[]): PlaylistCard[] {
  return items.map((p) => ({
    playlistId: String(p.playlistId ?? p.id ?? ""),
    title: p.title ?? null,
    videoCount: p.itemCount != null ? String(p.itemCount) : p.videoCount ?? null,
  })).filter((p) => p.playlistId);
}

export async function listChannelPlaylists(channelRef: string, max = 30) {
  const browseId = await resolveBrowseId(channelRef);
  try {
    const page = await browseTab(browseId, PLAYLISTS_TAB_PARAMS);
    const playlists = playlistCardsFrom(page, max);
    const selected = selectedTabTitle(page);
    if (!playlists.length && selected && !/playlist/i.test(selected)) {
      throw new Error(`playlists tab not found for ${browseId}`);
    }
    return {
      channelId: browseId,
      count: playlists.length,
      nextToken: listingToken(page, ["lockupViewModel", "gridPlaylistRenderer", "playlistRenderer"]),
      playlists,
      source: "innertube" as const,
    };
  } catch (err) {
    if (!hasOfficialKey()) throw err;
    const official = await officialChannelPlaylists(browseId, max);
    return {
      channelId: browseId,
      count: official.items.length,
      nextToken: official.nextToken ? `ta1:api:${browseId}:${official.nextToken}` : null,
      playlists: mapOfficialPlaylists(official.items as any[]),
      source: "official-api" as const,
    };
  }
}

export async function listChannelPlaylistsPage(continuation: string, max = 30) {
  if (continuation.startsWith("ta1:api:")) {
    const rest = continuation.slice("ta1:api:".length);
    const split = rest.indexOf(":");
    const channelId = rest.slice(0, split);
    const pageToken = rest.slice(split + 1);
    const official = await officialChannelPlaylists(channelId, max, pageToken);
    return {
      channelId,
      count: official.items.length,
      nextToken: official.nextToken ? `ta1:api:${channelId}:${official.nextToken}` : null,
      playlists: mapOfficialPlaylists(official.items as any[]),
      source: "official-api" as const,
    };
  }
  const { endpoint, token } = unpackToken(continuation, "browse");
  if (!token) throw new Error("continuation_token is required");
  const page = await innertube(endpoint, { continuation: token });
  const playlists = playlistCardsFrom(page, max);
  return {
    count: playlists.length,
    nextToken: listingToken(page, ["lockupViewModel", "gridPlaylistRenderer", "playlistRenderer"]),
    playlists,
    source: "innertube" as const,
  };
}

export async function listChannelCommunity(channelRef: string, max = 20) {
  const browseId = await resolveBrowseId(channelRef);
  const page = await browseTab(browseId, POSTS_TAB_PARAMS);
  const posts = parsePosts(page, max);
  const selected = selectedTabTitle(page);
  if (!posts.length && selected && !/post|community/i.test(selected)) {
    throw new Error(
      `posts tab not found for ${browseId}: keyless community posts use the channel Posts tab, and the official YouTube Data API has no community endpoint`,
    );
  }
  return {
    channelId: browseId,
    count: posts.length,
    nextToken: listingToken(page, ["backstagePostThreadRenderer", "backstagePostRenderer"]),
    posts,
  };
}

export async function listChannelCommunityPage(continuation: string, max = 20) {
  const { endpoint, token } = unpackToken(continuation, "browse");
  if (!token) throw new Error("continuation_token is required");
  const page = await innertube(endpoint, { continuation: token });
  const posts = parsePosts(page, max);
  return {
    count: posts.length,
    nextToken: listingToken(page, ["backstagePostThreadRenderer", "backstagePostRenderer"]),
    posts,
  };
}
