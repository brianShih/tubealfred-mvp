/** Keyless InnerTube client with a tiny TTL cache. No YouTube API key required. */

const BASE = "https://www.youtube.com";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
/** Generic, non-personal consent cookies: stabilise HTML pages for all regions. */
const ANON_COOKIE = "CONSENT=YES+cb.20210328-17-p0.en+FX+419; SOCS=CAI";

const RETRY_AFTER_CAP_MS = 10_000;
const GET_ATTEMPTS = 4;
const POST_ATTEMPTS = 3;

const CACHE_TTL_MS = 90_000;
const cache = new Map<string, { expires: number; value: unknown }>();

const WEB_CONTEXT = (gl: string) => ({
  client: { clientName: "WEB", clientVersion: "2.20240726.00.00", hl: "en", gl },
});

const ANDROID_CONTEXT = {
  client: {
    clientName: "ANDROID",
    clientVersion: "20.09.38",
    androidSdkVersion: 30,
    hl: "en",
  },
};

async function cached(key: string, load: () => Promise<unknown>): Promise<unknown> {
  const hit = cache.get(key);
  const now = Date.now();
  if (hit && hit.expires > now) return hit.value;
  const value = await load();
  cache.set(key, { expires: now + CACHE_TTL_MS, value });
  return value;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Honor Retry-After (delta-seconds or HTTP-date). Fall back to exponential backoff, capped at 10s. */
export function retryWaitMs(res: Response, attempt: number): number {
  const header = res.headers.get("retry-after");
  if (header) {
    const secs = Number(header);
    if (Number.isFinite(secs) && secs >= 0) return Math.min(secs * 1000, RETRY_AFTER_CAP_MS);
    const when = Date.parse(header);
    if (Number.isFinite(when)) return Math.min(Math.max(0, when - Date.now()), RETRY_AFTER_CAP_MS);
  }
  return Math.min(1000 * 2 ** attempt, RETRY_AFTER_CAP_MS);
}

function retryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status < 600);
}

async function requestWithRetry(
  url: string,
  init: RequestInit,
  attempts: number,
): Promise<{ res: Response; text: string }> {
  let last: { res: Response; text: string } | null = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const res = await fetch(url, init);
    if (!retryableStatus(res.status) || attempt === attempts - 1) {
      const text = await res.text();
      return { res, text };
    }
    const wait = retryWaitMs(res, attempt);
    await res.body?.cancel().catch(() => undefined);
    if (wait > 0) await sleep(wait);
    last = { res, text: "" };
  }
  return last ?? { res: new Response("", { status: 599 }), text: "" };
}

/** POST to a youtubei endpoint and return parsed JSON (any). */
export async function innertube(
  endpoint: string,
  body: Record<string, unknown>,
  gl = "US",
  client?: "WEB" | "ANDROID",
): Promise<any> {
  const which = client ?? (endpoint === "player" ? "ANDROID" : "WEB");
  const key = `i:${which}:${endpoint}:${gl}:${JSON.stringify(body)}`;
  return (await cached(key, async () => {
    const { res, text } = await requestWithRetry(
      `${BASE}/youtubei/v1/${endpoint}?prettyPrint=false`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "user-agent": UA,
          "accept-language": "en",
          cookie: ANON_COOKIE,
          origin: BASE,
        },
        body: JSON.stringify({
          context: which === "ANDROID" ? ANDROID_CONTEXT : WEB_CONTEXT(gl),
          ...body,
        }),
      },
      POST_ATTEMPTS,
    );
    if (!res.ok) {
      let detail = text.slice(0, 160);
      try { detail = JSON.parse(text)?.error?.message ?? detail; } catch { /* raw */ }
      throw new Error(`innertube ${endpoint} HTTP ${res.status}: ${detail}`);
    }
    return JSON.parse(text);
  })) as any;
}

/** GET an arbitrary URL (caption tracks, pages) as text. Retries 429/5xx. */
export async function fetchText(url: string, attempts = GET_ATTEMPTS): Promise<string> {
  const key = `t:${attempts}:${url}`;
  return (await cached(key, async () => {
    const { res, text } = await requestWithRetry(
      url,
      { headers: { "user-agent": UA, "accept-language": "en", cookie: ANON_COOKIE } },
      attempts,
    );
    if (!res.ok) throw new Error(`fetch HTTP ${res.status} for ${safeHost(url)}`);
    return text;
  })) as string;
}

function safeHost(url: string): string {
  try { return new URL(url).host; } catch { return "upstream"; }
}

/** Fetch a continuation page for a listing endpoint with the shared token. */
export async function nextPage(endpoint: "browse" | "next" | "search", token: string, gl = "US"): Promise<any> {
  return innertube(endpoint, { continuation: token }, gl);
}

/** Balanced-brace JSON object starting at the first `{` after `marker`. */
export function extractEmbeddedJson(html: string, marker: string): any | null {
  const i = html.indexOf(marker);
  if (i < 0) return null;
  const start = html.indexOf("{", i);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let pos = start; pos < html.length; pos++) {
    const ch = html[pos];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inString) {
      if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return JSON.parse(html.slice(start, pos + 1));
      }
    }
  }
  return null;
}

/**
 * Extract `var ytInitialData = {...};` from a YouTube HTML page with a
 * balanced-brace scan (string- and escape-aware) and parse it.
 */
export async function fetchInitialData(path: string): Promise<any> {
  const html = await fetchText(path.startsWith("http") ? path : `${BASE}${path}`);
  const data = extractEmbeddedJson(html, "var ytInitialData = ") ?? extractEmbeddedJson(html, "ytInitialData");
  if (!data) throw new Error("ytInitialData not found in page");
  return data;
}

export { WEB_CONTEXT, ANDROID_CONTEXT, BASE };
