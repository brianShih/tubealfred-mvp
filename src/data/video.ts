import { extractEmbeddedJson, fetchText, innertube } from "./yt.js";
import { deepFind, textOf } from "../util.js";
import { coerceVideoId } from "./urlresolve.js";

export interface CaptionTrack {
  lang: string | null;
  name: string;
  kind: string; // "asr" for auto-generated, "manual" otherwise
  baseUrl: string;
}

async function watchPlayer(videoId: string): Promise<any | null> {
  try {
    const html = await fetchText(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`);
    return extractEmbeddedJson(html, "ytInitialPlayerResponse");
  } catch {
    return null;
  }
}

function hasDetails(page: any): boolean {
  return typeof page?.videoDetails?.videoId === "string" || typeof page?.videoDetails?.title === "string";
}

function playabilityLabel(page: any): string {
  const status = page?.playabilityStatus?.status ?? "UNKNOWN";
  const reason = page?.playabilityStatus?.reason;
  return reason ? `${status}: ${reason}` : status;
}

/** Watch-next still carries public title/views/date when the player API is bot-walled. */
async function watchNextMeta(videoId: string): Promise<Record<string, unknown> | null> {
  try {
    const page = await innertube("next", { videoId });
    const primary = deepFind(page, "videoPrimaryInfoRenderer");
    const secondary = deepFind(page, "videoSecondaryInfoRenderer");
    const title = textOf(primary?.title);
    if (!title) return null;
    const viewsText = textOf(primary?.viewCount?.videoViewCountRenderer?.viewCount) ?? "";
    const views = Number(String(viewsText).replace(/[^0-9]/g, ""));
    const owner = secondary?.owner?.videoOwnerRenderer;
    const lengthText = textOf(deepFind(page, "lengthText"));
    let lengthSeconds: number | null = null;
    if (lengthText && /^\d+(?::\d+){1,2}$/.test(lengthText)) {
      lengthSeconds = lengthText.split(":").reduce((acc, part) => acc * 60 + Number(part), 0);
    }
    return {
      id: videoId,
      title,
      author: textOf(owner?.title),
      channelId: owner?.navigationEndpoint?.browseEndpoint?.browseId ?? null,
      viewCount: Number.isFinite(views) && views > 0 ? views : null,
      lengthSeconds,
      keywords: null,
      isLive: false,
      uploadDate: textOf(primary?.dateText),
      category: null,
    };
  } catch {
    return null;
  }
}

/** ANDROID player for playable metadata; WEB player for microformat; watch HTML when the player API is walled. */
async function loadPlayer(videoId: string): Promise<{ page: any; mf: any }> {
  const id = coerceVideoId(videoId);
  const androidP = innertube("player", { videoId: id }).catch(() => null);
  const webP = innertube("player", { videoId: id }, "US", "WEB").catch(() => null);
  const android = await androidP;
  const web = await webP;
  let page = hasDetails(android) ? android : hasDetails(web) ? web : null;
  let mf = deepFind(web, "playerMicroformatRenderer") ?? deepFind(android, "playerMicroformatRenderer");
  if (!page || !mf?.uploadDate) {
    const html = await watchPlayer(id);
    if (!page && hasDetails(html)) page = html;
    mf = mf?.uploadDate ? mf : (deepFind(html, "playerMicroformatRenderer") ?? mf);
  }
  return { page: page ?? android ?? web ?? {}, mf: mf ?? {} };
}

function core(details: any, page: any, videoId: string, mf: any) {
  return {
    id: details.videoId ?? videoId,
    title: details.title ?? null,
    author: details.author ?? null,
    channelId: details.channelId ?? null,
    viewCount: Number(details.viewCount ?? 0) || null,
    lengthSeconds: Number(details.lengthSeconds ?? 0) || null,
    keywords: details.keywords ?? null,
    isLive: !!details.isLiveContent,
    playability: page?.playabilityStatus?.status ?? "UNKNOWN",
    uploadDate: textOf(mf.uploadDate) ?? (typeof mf.uploadDate === "string" ? mf.uploadDate : null),
    category: textOf(mf.category) ?? (typeof mf.category === "string" ? mf.category : null),
  };
}

export async function getVideoDetails(videoId: string): Promise<unknown> {
  const id = coerceVideoId(videoId);
  const { page, mf } = await loadPlayer(id);
  const status = page?.playabilityStatus?.status ?? "UNKNOWN";
  const d = page?.videoDetails;
  if (!d) {
    const fallback = await watchNextMeta(id);
    if (!fallback) throw new Error(`video unavailable for ${id} (playability: ${playabilityLabel(page)})`);
    return { ...fallback, playability: status };
  }
  return core(d, page, id, mf);
}

function mapTracks(page: any): CaptionTrack[] {
  const tracks = page?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  return tracks.map((t: any): CaptionTrack => ({
    lang: t.languageCode ?? null,
    name: t.name?.simpleText ?? t.name?.runs?.[0]?.text ?? "",
    kind: t.kind === "asr" ? "asr" : "manual",
    baseUrl: t.baseUrl,
  }));
}

export async function getCaptionTracks(videoId: string): Promise<CaptionTrack[]> {
  const id = coerceVideoId(videoId);
  const android = await innertube("player", { videoId: id }).catch(() => null);
  let tracks = mapTracks(android);
  let web: any = null;
  if (!tracks.length) {
    try {
      web = await innertube("player", { videoId: id }, "US", "WEB");
      tracks = mapTracks(web);
    } catch { /* player API can be LOGIN_REQUIRED */ }
  }
  const html = tracks.length ? null : await watchPlayer(id);
  if (!tracks.length) tracks = mapTracks(html);
  if (tracks.length) return tracks;
  const blocked = [android, web, html].find((page) => page?.playabilityStatus?.status && page.playabilityStatus.status !== "OK");
  if (blocked) {
    throw new Error(`captions unavailable for ${id} (playability: ${playabilityLabel(blocked)})`);
  }
  return [];
}

export async function getVideoEnhanced(videoId: string): Promise<unknown> {
  const id = coerceVideoId(videoId);
  const { page, mf } = await loadPlayer(id);
  const d = page?.videoDetails;
  if (!d) {
    const fallback = await watchNextMeta(id);
    if (!fallback) throw new Error(`video unavailable for ${id} (playability: ${playabilityLabel(page)})`);
    return {
      ...fallback,
      playability: page?.playabilityStatus?.status ?? "UNKNOWN",
      thumbnails: [],
      captionTracks: [],
      publishDate: null,
      isFamilySafe: null,
      availableCountries: null,
    };
  }
  const captionTracks = mapTracks(page).map((t) => ({ lang: t.lang, name: t.name, kind: t.kind }));
  return {
    ...core(d, page, id, mf),
    thumbnails: d?.thumbnail?.thumbnails ?? [],
    captionTracks,
    publishDate: textOf(mf.publishDate) ?? (typeof mf.publishDate === "string" ? mf.publishDate : null),
    isFamilySafe: typeof mf.isFamilySafe === "boolean" ? mf.isFamilySafe : null,
    availableCountries: Array.isArray(mf.availableCountries) ? mf.availableCountries : null,
  };
}
