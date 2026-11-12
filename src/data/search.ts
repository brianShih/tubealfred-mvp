import { fetchInitialData, innertube, nextPage } from "./yt.js";
import { deepFindAll, listingContinuation, packToken, textOf, unpackToken } from "../util.js";
import { toVideoListItem, type VideoListItem } from "./channel.js";
import { coerceChannelRef } from "./urlresolve.js";

export interface SearchFilter {
  uploadDate?: string;
  duration?: string;
  sort?: string;
  type?: string;
  features?: string[];
  live?: boolean;
  shorts?: boolean;
  channelId?: string;
}

const UPLOAD: Record<string, number> = { today: 2, week: 3, month: 4, year: 5 };
const TYPE: Record<string, number> = { video: 1, channel: 2, playlist: 3, movie: 4, shorts: 9 };
const DURATION: Record<string, number> = { under_three_mins: 4, over_twenty_mins: 2, three_to_twenty_mins: 5 };
/** Field numbers from the YouTube search-filter chips (captured 2026-11-12). */
const FEATURES: Record<string, number> = {
  hd: 4,
  subtitles: 5,
  creative_commons: 6,
  "3d": 7,
  live: 8,
  purchased: 9,
  "4k": 14,
  "360": 15,
  location: 23,
  hdr: 25,
  vr180: 26,
};

function varint(n: number): number[] {
  const out: number[] = [];
  let x = n >>> 0;
  while (x > 127) {
    out.push((x & 0x7f) | 0x80);
    x >>>= 7;
  }
  out.push(x);
  return out;
}

function fieldVarint(field: number, value: number): Buffer {
  return Buffer.from([...varint((field << 3) | 0), ...varint(value)]);
}

function fieldBytes(field: number, buf: Buffer): Buffer {
  return Buffer.from([...varint((field << 3) | 2), ...varint(buf.length), ...buf]);
}

function normalizeFeature(name: string): string {
  const n = name.trim().toLowerCase().replace(/\s+/g, "_");
  if (n === "cc" || n === "subtitles/cc") return "subtitles";
  if (n === "creativecommons" || n === "creative-commons") return "creative_commons";
  if (n === "vr" || n === "vr_180") return "vr180";
  if (n === "360°" || n === "threesixty") return "360";
  return n;
}

/** Build the InnerTube `params` blob. Undefined when no filter is set. */
export function encodeSearchParams(filter: SearchFilter = {}): string | undefined {
  const innerParts: Array<{ field: number; buf: Buffer }> = [];
  const upload = filter.uploadDate && filter.uploadDate !== "all" ? UPLOAD[filter.uploadDate] : undefined;
  if (filter.uploadDate && filter.uploadDate !== "all" && upload == null) {
    throw new Error(`unsupported search upload_date "${filter.uploadDate}"`);
  }
  if (upload) innerParts.push({ field: 1, buf: fieldVarint(1, upload) });

  let typeName = filter.type && filter.type !== "all" ? filter.type : undefined;
  if (filter.shorts) typeName = "shorts";
  if (typeName) {
    const type = TYPE[typeName];
    if (type == null) throw new Error(`unsupported search type "${typeName}"`);
    innerParts.push({ field: 2, buf: fieldVarint(2, type) });
  }

  const duration = filter.duration && filter.duration !== "all" ? DURATION[filter.duration] : undefined;
  if (filter.duration && filter.duration !== "all" && duration == null) {
    throw new Error(`unsupported search duration "${filter.duration}"`);
  }
  if (duration) innerParts.push({ field: 3, buf: fieldVarint(3, duration) });

  const featureNames = [...(filter.features ?? [])];
  if (filter.live) featureNames.push("live");
  const seenFeat = new Set<number>();
  for (const raw of featureNames) {
    if (!raw.trim()) continue;
    const name = normalizeFeature(raw);
    const field = FEATURES[name];
    if (field == null) throw new Error(`unsupported search feature "${raw}"`);
    if (seenFeat.has(field)) continue;
    seenFeat.add(field);
    innerParts.push({ field, buf: fieldVarint(field, 1) });
  }
  innerParts.sort((a, b) => a.field - b.field);

  const parts: Buffer[] = [];
  if (filter.sort && filter.sort !== "relevance") {
    if (filter.sort !== "popularity") throw new Error(`unsupported search sort "${filter.sort}"`);
    parts.push(fieldVarint(1, 3));
  }
  if (innerParts.length) parts.push(fieldBytes(2, Buffer.concat(innerParts.map((p) => p.buf))));
  if (!parts.length) return undefined;
  return Buffer.concat(parts).toString("base64");
}

function collect(page: unknown, max: number): VideoListItem[] {
  const items: VideoListItem[] = [];
  const seen = new Set<string>();
  const push = (item: VideoListItem | null) => {
    if (!item || seen.has(item.id)) return;
    seen.add(item.id);
    items.push(item);
  };
  for (const r of deepFindAll(page, "videoRenderer")) push(toVideoListItem(r));
  for (const r of deepFindAll(page, "lockupViewModel")) push(toVideoListItem(r));
  for (const r of deepFindAll(page, "shortsLockupViewModel")) {
    const id =
      typeof r?.entityId === "string" && /^shorts-[A-Za-z0-9_-]{11}$/.test(r.entityId)
        ? r.entityId.slice("shorts-".length)
        : null;
    if (!id) continue;
    push({
      id,
      title: typeof r?.overlayMetadata?.primaryText?.content === "string" ? r.overlayMetadata.primaryText.content : null,
      length: "short",
      published: null,
      views: typeof r?.overlayMetadata?.secondaryText?.content === "string" ? r.overlayMetadata.secondaryText.content : null,
      type: "shorts",
    });
  }
  for (const r of deepFindAll(page, "channelRenderer")) {
    const id = typeof r?.channelId === "string" ? r.channelId : null;
    if (!id) continue;
    push({
      id,
      title: textOf(r.title),
      length: null,
      published: null,
      views: textOf(r.subscriberCountText) ?? textOf(r.videoCountText),
      type: "channel",
    });
  }
  for (const r of deepFindAll(page, "playlistRenderer")) {
    const id = typeof r?.playlistId === "string" ? r.playlistId : null;
    if (!id) continue;
    push({
      id,
      title: textOf(r.title),
      length: null,
      published: null,
      views: textOf(r.videoCountText),
      type: "playlist",
      itemCount: textOf(r.videoCountText),
    });
  }
  return items.slice(0, max);
}

function nextOf(page: unknown): string | null {
  const cont = listingContinuation(page, [
    "videoRenderer",
    "lockupViewModel",
    "channelRenderer",
    "playlistRenderer",
    "shortsLockupViewModel",
    "richItemRenderer",
  ]);
  return packToken(cont?.endpoint ?? "search", cont?.token ?? null);
}

const CHAN = /^UC[A-Za-z0-9_-]{22}$/;

async function channelSearch(channelId: string, query: string, max: number, filter: SearchFilter) {
  const ref = coerceChannelRef(channelId);
  let base: string;
  if (CHAN.test(ref)) base = `https://www.youtube.com/channel/${ref}/search`;
  else if (ref.startsWith("@")) base = `https://www.youtube.com/${encodeURI(ref)}/search`;
  else if (ref.startsWith("http")) base = `${ref.replace(/\/$/, "")}/search`;
  else base = `https://www.youtube.com/${encodeURI(`@${ref}`)}/search`;
  const url = new URL(base);
  url.searchParams.set("query", query);
  const sp = encodeSearchParams({ ...filter, channelId: undefined });
  if (sp) url.searchParams.set("sp", sp);
  const page = await fetchInitialData(url.toString());
  const items = collect(page, max);
  return { query, channelId: ref, count: items.length, nextToken: nextOf(page), results: items };
}

export async function searchVideos(query: string, max = 10, filter: SearchFilter = {}, gl = "US") {
  if (filter.channelId) return channelSearch(filter.channelId, query, max, filter);
  const params = encodeSearchParams(filter);
  const body: Record<string, unknown> = { query };
  if (params) body.params = params;
  const page = await innertube("search", body, gl);
  const items = collect(page, max);
  return { query, count: items.length, nextToken: nextOf(page), results: items };
}

export async function searchHashtag(tag: string, max = 10, gl = "US") {
  const clean = tag.replace(/^#+/, "").trim();
  const r = await searchVideos(`#${clean}`, max, {}, gl);
  return { tag: clean, count: r.count, nextToken: r.nextToken, results: r.results };
}

export async function searchVideosPage(continuation: string, max = 10, gl = "US") {
  const { endpoint, token } = unpackToken(continuation, "search");
  if (!token) throw new Error("continuation_token is required");
  const page = endpoint === "search"
    ? await nextPage("search", token, gl)
    : await innertube(endpoint, { continuation: token }, gl);
  const items = collect(page, max);
  return { count: items.length, nextToken: nextOf(page), results: items };
}

export async function searchHashtagPage(continuation: string, max = 10, gl = "US") {
  return searchVideosPage(continuation, max, gl);
}
