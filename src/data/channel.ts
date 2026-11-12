import { fetchInitialData, innertube } from "./yt.js";
import { deepFind, deepFindAll, listingContinuation, packToken, textOf } from "../util.js";
import { coerceChannelRef } from "./urlresolve.js";

const CHAN = /^UC[A-Za-z0-9_-]{22}$/;

/** Videos tab proto taken from the channel tab endpoint (verified 2026-11-12). */
export const VIDEOS_TAB_PARAMS = "EgZ2aWRlb3PyBgQKAjoA";

function decodeHandle(base: unknown): string | null {
  if (typeof base !== "string") return null;
  let value = base;
  try { value = decodeURIComponent(base); } catch { /* keep raw */ }
  const m = value.match(/@([^/]+)/);
  return m?.[1] ? `@${m[1]}` : null;
}

function pickChannelId(page: any, fallback: string): string {
  const aboutId = deepFind(page, "aboutChannelViewModel")?.channelId;
  if (typeof aboutId === "string" && CHAN.test(aboutId)) return aboutId;
  const ids = deepFindAll(page, "browseId").filter((id: unknown) => typeof id === "string" && CHAN.test(id as string));
  if (typeof ids[0] === "string") return ids[0];
  if (CHAN.test(fallback)) return fallback;
  throw new Error(`cannot resolve channel "${fallback}"`);
}

function aboutUrl(ref: string): string {
  if (CHAN.test(ref)) return `https://www.youtube.com/channel/${ref}/about`;
  if (ref.startsWith("http")) return ref.includes("/about") ? ref : `${ref.replace(/\/$/, "")}/about`;
  const handle = ref.startsWith("@") ? ref : `@${ref}`;
  return `https://www.youtube.com/${encodeURI(handle)}/about`;
}

async function loadAbout(channelIdOrHandle: string): Promise<{ browseId: string; page: any }> {
  const ref = coerceChannelRef(channelIdOrHandle);
  const page = await fetchInitialData(aboutUrl(ref));
  return { browseId: pickChannelId(page, ref), page };
}

export async function resolveBrowseId(channelIdOrHandle: string): Promise<string> {
  const ref = coerceChannelRef(channelIdOrHandle);
  if (CHAN.test(ref)) return ref;
  const { browseId } = await loadAbout(ref);
  return browseId;
}

export async function resolveChannel(channelIdOrHandle: string) {
  const browseId = await resolveBrowseId(channelIdOrHandle);
  const page = await innertube("browse", { browseId });
  return { browseId, page };
}

function metadataTexts(node: unknown): string[] {
  return deepFindAll(node, "metadataParts")
    .flat()
    .map((p: any) => {
      const c = p?.text?.content;
      return typeof c === "string" ? c : textOf(p?.text) ?? "";
    })
    .filter(Boolean);
}

export async function getChannelDetails(channelIdOrHandle: string) {
  const { browseId, page } = await resolveChannel(channelIdOrHandle);
  const texts = metadataTexts(page);
  const subscriberCount =
    texts.find((t) => /subscribers?|訂閱/i.test(t)) ??
    textOf(deepFind(page, "subscriberCountText")) ??
    null;
  const videoCount =
    texts.find((t) => /\d/.test(t) && (/\bvideos?\b|影片/i.test(t))) ??
    textOf(deepFind(page, "videosCountText")) ??
    null;
  const title =
    (typeof deepFind(page, "pageTitle") === "string" ? deepFind(page, "pageTitle") : null) ??
    textOf(deepFind(page, "title")) ??
    null;
  const avatarVm = deepFind(page, "avatarViewModel");
  const avatarUrl =
    avatarVm?.image?.sources?.slice(-1)?.[0]?.url ??
    deepFind(page, "avatar")?.thumbnails?.slice(-1)?.[0]?.url ??
    null;
  return {
    channelId: browseId,
    handle: decodeHandle(deepFind(page, "canonicalBaseUrl")),
    title,
    subscriberCount,
    videoCount,
    description: textOf(deepFind(page, "description")) ?? null,
    avatarUrl,
  };
}

export interface VideoListItem {
  id: string;
  title: string | null;
  length: string | null;
  published: string | null;
  views: string | null;
  type?: string;
  itemCount?: string | null;
}

function lockupType(vm: any): string | undefined {
  const t = String(vm?.contentType ?? "");
  if (t.includes("PLAYLIST")) return "playlist";
  if (t.includes("CHANNEL")) return "channel";
  if (t.includes("SHORT")) return "shorts";
  if (t.includes("VIDEO")) return "video";
  return undefined;
}

/** New "lockup" items (current channel grid & trending shells). */
function parseLockup(vm: any): VideoListItem | null {
  let id: string | null = typeof vm?.contentId === "string" ? vm.contentId : null;
  if (!id) {
    const thumbUrl: string | undefined = deepFind(vm, "thumbnailViewModel")?.image?.sources?.[0]?.url;
    const m = thumbUrl?.match(/\/vi\/([A-Za-z0-9_-]{11})\//);
    if (m) id = m[1];
  }
  if (!id) return null;
  const meta = vm?.metadata?.lockupMetadataViewModel;
  const title = typeof meta?.title?.content === "string" ? meta.title.content : null;
  const texts = metadataTexts(vm);
  const views = texts.find((t) => /\bviews?\b|\bwatching\b|觀看/i.test(t)) ?? null;
  const itemCount = texts.find((t) => /\d/.test(t) && /\bvideos?\b|影片/i.test(t) && !/\bviews?\b/i.test(t)) ?? null;
  const published =
    texts.find((t) => /\bagain\b|\bago\b|Streamed|Premiered|years?|months?|weeks?|days?|hours?|前/i.test(t)) ?? null;
  const length =
    deepFindAll(vm, "thumbnailBadgeViewModel")
      .map((b: any) => (typeof b?.text === "string" ? b.text : (textOf(b?.text) ?? "")))
      .find((t: string) => /^\d+(?::\d+){1,2}$/.test(t)) ?? null;
  return { id, title, length, published, views, type: lockupType(vm), itemCount };
}

/** Legacy rich items. */
function parseVideoRenderer(r: any): VideoListItem | null {
  const id = typeof r?.videoId === "string" ? r.videoId : null;
  if (!id) return null;
  return {
    id,
    title: textOf(r.title) ?? null,
    length: textOf(r.lengthText) ?? null,
    published: textOf(r.publishedTimeText) ?? null,
    views: textOf(r.viewCountText) ?? null,
    type: "video",
  };
}

export function toVideoListItem(r: any): VideoListItem | null {
  return r?.metadata?.lockupMetadataViewModel || typeof r?.contentId === "string"
    ? parseLockup(r)
    : parseVideoRenderer(r);
}

export interface ListedPage<T> {
  items: T[];
  nextToken: string | null;
}

const LISTING_KEYS = ["lockupViewModel", "videoRenderer", "richItemRenderer", "gridVideoRenderer", "playlistVideoRenderer"];

/** Generic pagination parse for lockup/video listings (tabs, playlists, related). */
export function parseListedPage(data: any, max: number, keys = ["lockupViewModel", "videoRenderer"]): ListedPage<VideoListItem> {
  const items: VideoListItem[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    for (const r of deepFindAll(data, key)) {
      const item = toVideoListItem(r);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
      if (items.length >= max) break;
    }
    if (items.length >= max) break;
  }
  const cont = listingContinuation(data, [...keys, ...LISTING_KEYS]);
  return { items, nextToken: packToken(cont?.endpoint ?? "browse", cont?.token ?? null) };
}

export async function listChannelVideos(channelIdOrHandle: string, max = 30) {
  const browseId = await resolveBrowseId(channelIdOrHandle);
  const page = await innertube("browse", { browseId, params: VIDEOS_TAB_PARAMS });
  const parsed = parseListedPage(page, max);
  return { channelId: browseId, count: parsed.items.length, nextToken: parsed.nextToken, videos: parsed.items };
}

function parseLinks(about: any, page: any): Array<{ title: string | null; url: string | null }> {
  const wrapped = Array.isArray(about?.links) ? about.links : [];
  const raw = [
    ...wrapped.map((vm: any) => vm?.channelExternalLinkViewModel ?? vm),
    ...deepFindAll(page, "channelExternalLinkViewModel"),
  ];
  const seen = new Set<string>();
  const links: Array<{ title: string | null; url: string | null }> = [];
  for (const vm of raw) {
    const title = textOf(vm?.title);
    const url = textOf(vm?.link) ?? textOf(vm?.url) ?? null;
    const key = `${title ?? ""}|${url ?? ""}`;
    if ((!title && !url) || seen.has(key)) continue;
    seen.add(key);
    links.push({ title, url });
  }
  return links;
}

export async function getChannelAbout(channelIdOrHandle: string) {
  const { browseId, page } = await loadAbout(channelIdOrHandle);
  const about = deepFind(page, "aboutChannelViewModel") ?? {};
  const description =
    (typeof about.description === "string" ? about.description : null) ??
    textOf(about.description) ??
    null;
  const country = typeof about.country === "string" ? about.country : textOf(about.country);
  return {
    channelId: browseId,
    description,
    links: parseLinks(about, page),
    joinedDate: textOf(about.joinedDateText),
    totalViews: textOf(about.viewCountText),
    country,
    subscriberCount: textOf(about.subscriberCountText),
    videoCount: textOf(about.videoCountText),
  };
}
