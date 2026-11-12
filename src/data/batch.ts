import { getVideoDetails } from "./video.js";
import { getChannelDetails } from "./channel.js";
import { coerceChannelRef, coerceVideoId } from "./urlresolve.js";

/** Batch lookups mirror TubeAlfred's ≤50 IDs per call, one credit-resolution each. */
const MAX_IDS = 50;

export async function batchVideos(ids: string[], maxResults?: number) {
  const cap = maxResults ?? MAX_IDS;
  const list = ids.slice(0, cap);
  const settled = await Promise.allSettled(list.map((id) => getVideoDetails(coerceVideoId(id.trim()))));
  const results = settled.map((r, i) =>
    r.status === "fulfilled"
      ? { id: list[i], ok: true as const, data: r.value }
      : { id: list[i], ok: false as const, error: r.reason instanceof Error ? r.reason.message : String(r.reason) }
  );
  const resolved = results.filter((r) => r.ok).length;
  return { requested: list.length, resolved, results };
}

export async function batchChannels(ids: string[], maxResults?: number) {
  const cap = maxResults ?? MAX_IDS;
  const list = ids.slice(0, cap);
  const settled: PromiseSettledResult<unknown>[] = [];
  for (let i = 0; i < list.length; i += 5) {
    settled.push(...(await Promise.allSettled(list.slice(i, i + 5).map((id) => getChannelDetails(coerceChannelRef(id.trim()))))));
  }
  const results = settled.map((r, i) =>
    r.status === "fulfilled"
      ? { id: list[i], ok: true as const, data: r.value }
      : { id: list[i], ok: false as const, error: r.reason instanceof Error ? r.reason.message : String(r.reason) }
  );
  const resolved = results.filter((r) => r.ok).length;
  return { requested: list.length, resolved, results };
}
