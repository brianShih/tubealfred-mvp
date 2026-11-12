import { fetchInitialData, innertube } from "./yt.js";
import { deepFind, deepFindAll, lastContinuationToken, pickText } from "../util.js";

const CHAN = /^UC[A-Za-z0-9_-]{22}$/;

async function ensureBrowseId(channelIdOrHandle: string): Promise<string> {
  const raw = channelIdOrHandle.trim();
  if (CHAN.test(raw)) return raw;
  const handle = raw.startsWith("@") ? raw : `@${raw}`; // treat bare names as handles
  const page = await fetchInitialData(`https://www.youtube.com/${handle}/about`);
  const id = deepFind(page, "browseId");
  if (typeof id === "string" && CHAN.test(id)) return id;
  throw new Error(`cannot resolve channel "${raw}"`);
}

export async function resolveChannel(channelIdOrHandle: string) {
  const browseId = await ensureBrowseId(channelIdOrHandle);
  const page = await innertube("browse", { browseId });
  return { browseId, page };
}

function metadataTexts(node: unknown): string[] {
  return deepFindAll(node, "metadataParts")
    .flat()
    .map((p: any) => {
      const c = p?.text?.content;
      return typeof c === "string" ? c : pickText(p?.text) ?? "";
    })
    .filter(Boolean);
}

export async function getChannelDetails(channelIdOrHandle: string) {
  const { browseId, page } = await resolveChannel(channelIdOrHandle);
  const texts = metadataTexts(page);
  const subscriberCount =
    texts.find((t) => /subscribers?/i.test(t)) ??
    pickText(deepFind(page, "subscriberCountText")) ??
    null;
  const videoCount =
    texts.find((t) => /\d.*\bvideos\b/i.test(t)) ??
    pickText(deepFind(page, "videosCountText")) ??
    null;
  const title =
    (typeof deepFind(page, "pageTitle") === "string"
      ? deepFind(page, "pageTitle")
      : null) ??
    pickText(deepFind(page, "title")) ??
    null;
  const avatarVm = deepFind(page, "avatarViewModel");
  const avatarUrl =
    avatarVm?.image?.sources?.slice(-1)?.[0]?.url ??
    deepFind(page, "avatar")?.thumbnails?.slice(-1)?.[0]?.url ??
    null;
  const base = deepFind(page, "canonicalBaseUrl");
  return {
    channelId: browseId,
    handle: typeof base === "string" && base.startsWith("/@") ? base.slice(1) : null,
    title,
    subscriberCount,
    videoCount,
    description: pickText(deepFind(page, "description")) ?? null,
    avatarUrl,
  };
}

export interface VideoListItem {
  id: string;
  title: string | null;
  length: string | null;
  published: string | null;
  views: string | null;
}
/** New "lockup" items (current channel grid & trending shells). */
function parseLockup(vm: any): VideoListItem | null {
  let id: string | null = typeof vm?.contentId === "string" ? vm.contentId : null;
  if (!id) {
    const thumbUrl: string | undefined = deepFind(vm, "thumbnailViewModel")?.image
      ?.sources?.[0]?.url;
    const m = thumbUrl?.match(/\/vi\/([A-Za-z0-9_-]{11})\//);
    if (m) id = m[1];
  }
  if (!id) return null;
  const meta = vm?.metadata?.lockupMetadataViewModel;
  const title = typeof meta?.title?.content === "string" ? meta.title.content : null;
  const texts = metadataTexts(vm);
  const views = texts.find((t) => /\bviews?\b|\bwatching\b/i.test(t)) ?? null;
  const published =
    texts.find((t) => /\bagain\b|\bago\b|Streamed|Premiered|years?|months?|weeks?|days?|hours?/i.test(t)) ?? null;
  const length =
    deepFindAll(vm, "thumbnailBadgeViewModel")
      .map((b: any) => (typeof b?.text === "string" ? b.text : (pickText(b?.text) ?? "")))
      .find((t: string) => /^\d+(?::\d+){1,2}$/.test(t)) ?? null;
  return { id, title, length, published, views };
}

/** Legacy rich items. */
function parseVideoRenderer(r: any): VideoListItem | null {
  const id = typeof r?.videoId === "string" ? r.videoId : null;
  if (!id) return null;
  return {
    id,
    title: pickText(r.title) ?? null,
    length: pickText(r.lengthText) ?? null,
    published: pickText(r.publishedTimeText) ?? null,
    views: pickText(r.viewCountText) ?? null,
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

/** Generic pagination parse for lockup/video listings (tabs, playlists, related). */
/** Generic pagination parse for lockup/video listings (tabs, playlists, related). */
export function parseListedPage(data: any, max: number, keys = ["lockupViewModel", "videoRenderer"]): ListedPage<VideoListItem> {
  const items: VideoListItem[] = [];
  for (const key of keys) {
    for (const r of deepFindAll(data, key)) {
      const item = toVideoListItem(r);
      if (item) items.push(item);
      if (items.length >= max) break;
    }
    if (items.length >= max) break;
  }
  return { items, nextToken: lastContinuationToken(data) };
}

export async function listChannelVideos(channelIdOrHandle: string, max = 20) {
  const { browseId } = await resolveChannel(channelIdOrHandle);
  // "EgZ2aWRlb3M=" = videos tab (protobuf params for /videos)
  const page = await innertube("browse", { browseId, params: "EgZ2aWRlb3M=" });
  const items: VideoListItem[] = [];
  for (const r of [...deepFindAll(page, "lockupViewModel"), ...deepFindAll(page, "videoRenderer")]) {
    const item = toVideoListItem(r);
    if (item) items.push(item);
    if (items.length >= max) break;
  }
  return { channelId: browseId, count: items.length, nextToken: lastContinuationToken(page), videos: items };
}

export async function getChannelAbout(channelIdOrHandle: string) {
  const { browseId, page } = await resolveChannel(channelIdOrHandle);
  const links = deepFindAll(page, "channelExternalLinkViewModel").map((vm: any) => ({
    title: typeof vm?.title?.content === "string" ? vm.title.content : null,
    url: typeof vm?.link?.content === "string" ? vm.link.content : null,
  }));
  const about = deepFind(page, "aboutChannelViewModel") ?? null;
  return {
    channelId: browseId,
    description: pickText(deepFind(page, "description")) ?? pickText(about?.description) ?? null,
    links,
    joinedDate: pickText(about?.joinedDateText) ?? null,
    totalViews: pickText(about?.viewCountText) ?? null,
    country: pickText(about?.country) ?? pickText(about?.countryText) ?? null,
  };
}
