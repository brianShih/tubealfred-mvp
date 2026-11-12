import { fetchText } from "./yt.js";
import { getCaptionTracks, type CaptionTrack } from "./video.js";
import { coerceVideoId } from "./urlresolve.js";

export interface TranscriptSegment {
  start: number; // seconds
  dur: number; // seconds
  text: string;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");
}

/** Parse the default XML timedtext format: <p t="ms" d="ms">text</p> */
function parseTimedtextXml(xml: string): TranscriptSegment[] {
  const segments: TranscriptSegment[] = [];
  const re = /<p\s+t="(\d+)"(?:\s+d="(\d+)")?[^>]*>([\s\S]*?)<\/p>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const text = decodeEntities(m[3].replace(/<[^>]+>/g, " "))
      .replace(/\s+/g, " ")
      .trim();
    if (!text) continue;
    segments.push({
      start: Math.round(Number(m[1])) / 1000,
      dur: Math.round(Number(m[2] ?? 0)) / 1000,
      text,
    });
  }
  return segments;
}

/** Parse json3 format: {events:[{tStartMs,dDurationMs,segs:[{utf8}]}]} */
function parseJson3(raw: string): TranscriptSegment[] {
  const j = JSON.parse(raw);
  const segments: TranscriptSegment[] = [];
  for (const ev of j.events ?? []) {
    const text = (ev.segs ?? [])
      .map((s: any) => s.utf8 ?? "")
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    if (!text) continue;
    segments.push({
      start: Math.round(Number(ev.tStartMs ?? 0)) / 1000,
      dur: Math.round(Number(ev.dDurationMs ?? 0)) / 1000,
      text,
    });
  }
  return segments;
}

function parseBody(raw: string): TranscriptSegment[] {
  const trimmed = raw.trimStart();
  if (trimmed.startsWith("<")) return parseTimedtextXml(raw);
  if (trimmed.startsWith("{")) return parseJson3(raw);
  return [];
}

export function selectCaptionTrack(tracks: CaptionTrack[], lang?: string, kind?: string): CaptionTrack {
  let pool = tracks;
  if (kind === "manual") pool = tracks.filter((t) => t.kind !== "asr");
  else if (kind === "auto") pool = tracks.filter((t) => t.kind === "asr");
  else if (kind && kind !== "any") throw new Error(`unsupported caption kind "${kind}"`);
  if (!pool.length) {
    throw new Error(kind && kind !== "any" ? `no ${kind} captions available` : "no captions available");
  }
  const want = (lang ?? "").trim().toLowerCase();
  if (!want) return pool[0];
  const matches = pool.filter((t) => {
    const code = (t.lang ?? "").toLowerCase();
    return code === want || code.startsWith(`${want}-`) || code.startsWith(want);
  });
  if (!matches.length) {
    throw new Error(
      kind && kind !== "any"
        ? `no ${kind} captions available for language ${lang}`
        : `no captions available for language ${lang}`,
    );
  }
  if (!kind || kind === "any") {
    const manual = matches.find((t) => t.kind !== "asr");
    if (manual) return manual;
  }
  return matches.find((t) => (t.lang ?? "").toLowerCase() === want) ?? matches[0];
}

function captionUrls(videoId: string, track: CaptionTrack): string[] {
  const urls: string[] = [];
  if (track.baseUrl) {
    urls.push(track.baseUrl);
    if (!/[?&]fmt=/.test(track.baseUrl)) {
      urls.push(`${track.baseUrl}${track.baseUrl.includes("?") ? "&" : "?"}fmt=json3`);
    }
  }
  const timed = new URL("https://www.youtube.com/api/timedtext");
  timed.searchParams.set("v", videoId);
  if (track.lang) timed.searchParams.set("lang", track.lang);
  timed.searchParams.set("fmt", "json3");
  if (track.kind === "asr") timed.searchParams.set("kind", "asr");
  const plain = timed.toString();
  if (!urls.includes(plain)) urls.push(plain);
  return urls;
}

async function loadCaption(videoId: string, track: CaptionTrack): Promise<string> {
  let last: unknown;
  for (const url of captionUrls(videoId, track)) {
    try {
      const raw = await fetchText(url, url === track.baseUrl ? 4 : 2);
      if (parseBody(raw).length || raw.trim().length > 40) return raw;
      last = new Error(`captions empty for ${videoId} (lang ${track.lang})`);
    } catch (err) {
      last = err;
    }
  }
  throw last instanceof Error ? last : new Error(`fetch captions failed for ${videoId}`);
}

export async function fetchTranscript(videoId: string, lang?: string, kind?: string) {
  const id = coerceVideoId(videoId);
  const tracks = await getCaptionTracks(id);
  if (!tracks.length) throw new Error(`no captions available for ${id}`);
  let track: CaptionTrack;
  try {
    track = selectCaptionTrack(tracks, lang, kind);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.startsWith("no ")) throw new Error(`${message} for ${id}`);
    throw err;
  }
  const raw = await loadCaption(id, track);
  const segments = parseBody(raw);
  if (!segments.length) throw new Error(`captions empty for ${id} (lang ${track.lang})`);
  return {
    videoId: id,
    lang: track.lang,
    trackName: track.name,
    isAutoGenerated: track.kind === "asr",
    kind: track.kind === "asr" ? "auto" : "manual",
    segmentCount: segments.length,
    segments,
    text: segments.map((s) => s.text).join(" "),
  };
}

/** All available caption tracks (REST/CLI only — not a public MCP tool). */
export async function fetchTranscriptAll(videoId: string, maxTracks = 4) {
  const id = coerceVideoId(videoId);
  const tracks = await getCaptionTracks(id);
  if (!tracks.length) throw new Error(`no captions available for ${id}`);
  const out: Array<Record<string, unknown>> = [];
  for (const track of tracks.slice(0, maxTracks)) {
    try {
      const raw = await loadCaption(id, track);
      const segments = parseBody(raw);
      if (!segments.length) continue;
      out.push({
        lang: track.lang,
        trackName: track.name,
        isAutoGenerated: track.kind === "asr",
        kind: track.kind === "asr" ? "auto" : "manual",
        segmentCount: segments.length,
        segments,
        text: segments.map((s) => s.text).join(" "),
      });
    } catch {
      /* skip broken tracks */
    }
  }
  if (!out.length) throw new Error(`no readable captions for ${id}`);
  return { videoId: id, trackCount: tracks.length, tracks: out };
}
