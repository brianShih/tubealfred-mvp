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
  const d = j?.videoDetails ?? {};
  const mf = deepFind(j, "playerMicroformatRenderer") ?? {};
  return {
    id: d.videoId ?? videoId,
    title: d.title ?? null,
    author: d.author ?? null,
    channelId: d.channelId ?? null,
    viewCount: Number(d.viewCount ?? 0) || null,
    lengthSeconds: Number(d.lengthSeconds ?? 0) || null,
    keywords: d.keywords ?? null,
    isLive: !!d.isLiveContent,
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
