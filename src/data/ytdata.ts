/** Official YouTube Data API v3 fallback layer (optional, env-keyed). */

const API_BASE = "https://www.googleapis.com/youtube/v3";
import type { VideoListItem } from "./channel.js";
import type { ListedPage } from "./channel.js";

export function hasOfficialKey(): boolean {
  return !!process.env.TUBEALFRED_MVP_YT_API_KEY;
}

function requireKey(): string {
  const key = process.env.TUBEALFRED_MVP_YT_API_KEY;
  if (!key) {
    throw new Error(
      "this listing is walled for keyless InnerTube calls; set TUBEALFRED_MVP_YT_API_KEY (official YouTube Data API) to enable the fallback"
    );
  }
  return key;
}

async function official(path: string, params: URLSearchParams, gl?: string): Promise<any> {
  const key = requireKey();
  params.set("key", key);
  if (gl) params.set("regionCode", gl);
  const res = await fetch(`${API_BASE}${path}?${params}`, { headers: { accept: "application/json" } });
  const text = await res.text();
  let j: any;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error(`official API HTTP ${res.status}`);
  }
  if (!res.ok) {
    throw new Error(`official API HTTP ${res.status}: ${j?.error?.message ?? text.slice(0, 120)}`);
  }
  return j;
}

function toListItem(snippet: any, stats?: any): VideoListItem {
  return {
    id: snippet?.resourceId?.videoId ?? snippet?.id ?? null,
    title: snippet?.title ?? null,
    length: null,
    published: snippet?.publishedAt ? String(snippet.publishedAt).slice(0, 10) : null,
    views: stats?.viewCount != null ? `${stats.viewCount} views` : null,
  };
}

/** Trending via the official videos.list chart (the wall-free path). */
export async function officialTrending(region: string, max: number): Promise<ListedPage<VideoListItem> & { region: string }> {
  const j = await official("/videos", new URLSearchParams({ part: "snippet,statistics", chart: "mostPopular", maxResults: String(Math.min(max, 50)) }), region);
  const items: VideoListItem[] = (j.items ?? []).map((v: any) => ({
    ...toListItem(v.snippet, v.statistics),
    id: v.id,
    author: v.snippet?.channelTitle ?? null,
  }));
  return { region, items, nextToken: j.nextPageToken ?? null };
}

/** Channel playlists via the official playlists.list (the wall-free path). */
export async function officialChannelPlaylists(channelId: string, max: number, pageToken?: string): Promise<ListedPage<unknown>> {
  const params = new URLSearchParams({
    part: "snippet,contentDetails",
    channelId,
    maxResults: String(Math.min(max, 50)),
  });
  if (pageToken) params.set("pageToken", pageToken);
  const j = await official("/playlists", params);
  const items = (j.items ?? []).map((p: any) => ({
    playlistId: p.id,
    title: p.snippet?.title ?? null,
    description: p.snippet?.description ?? null,
    itemCount: p.contentDetails?.itemCount ?? null,
    published: p.snippet?.publishedAt ?? null,
  }));
  return { items, nextToken: j.nextPageToken ?? null };
}
