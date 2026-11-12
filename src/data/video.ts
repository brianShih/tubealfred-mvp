import { innertube } from "./yt.js";
import { deepFind } from "../util.js";

export interface CaptionTrack {
  lang: string | null;
  name: string;
  kind: string; // "asr" for auto-generated
  baseUrl: string;
}

export async function getVideoDetails(videoId: string): Promise<unknown> {
  const j = await innertube("player", { videoId });
  const status = j?.playabilityStatus?.status ?? "UNKNOWN";
  const d = j?.videoDetails;
  if (!d && status !== "OK") {
    throw new Error(`video unavailable for ${videoId} (playability: ${status})`);
  }
  const mf = deepFind(j, "playerMicroformatRenderer") ?? {};
  const details = d ?? {};
  return {
    id: details.videoId ?? videoId,
    title: details.title ?? null,
    author: details.author ?? null,
    channelId: details.channelId ?? null,
    viewCount: Number(details.viewCount ?? 0) || null,
    lengthSeconds: Number(details.lengthSeconds ?? 0) || null,
    keywords: details.keywords ?? null,
    isLive: !!details.isLiveContent,
    playability: j?.playabilityStatus?.status ?? "UNKNOWN",
    uploadDate: mf.uploadDate ?? null,
    category: mf.category ?? null,
  };
}

export async function getCaptionTracks(videoId: string): Promise<CaptionTrack[]> {
  const j = await innertube("player", { videoId });
  const tracks =
    j?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  return tracks.map((t: any): CaptionTrack => ({
    lang: t.languageCode ?? null,
    name: t.name?.simpleText ?? t.name?.runs?.[0]?.text ?? "",
    kind: t.kind ?? "manual",
    baseUrl: t.baseUrl,
  }));
}
