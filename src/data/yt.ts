/** Keyless InnerTube client with a tiny TTL cache. No YouTube API key required. */

const BASE = "https://www.youtube.com";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
/** Generic, non-personal consent cookies: stabilise HTML pages for all regions. */
const ANON_COOKIE = "CONSENT=YES+cb.20210328-17-p0.en+FX+419; SOCS=CAI";

const RETRY_AFTER_CAP_MS = 10_000;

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

/** Post/GET transport with a 429/5xx single retry per upstream guidance. */
async function fetchOnce(url: string, init: RequestInit): Promise<{ res: Response; text: string }> {
  const res = await fetch(url, init);
  const text = await res.text();
  if ((res.status === 429 || (res.status >= 500 && res.status < 600)) && init.method === "POST") {
    const retry = Math.min(Number(res.headers.get("retry-after") ?? 5) * 1000, RETRY_AFTER_CAP_MS);
    if (retry > 0) {
      await new Promise((r) => setTimeout(r, retry));
      const second = await fetch(url, init);
      return { res: second, text: await second.text() };
    }
  }
  return { res, text };
}

/** POST to a youtubei endpoint and return parsed JSON (any). */
export async function innertube(endpoint: string, body: Record<string, unknown>, gl = "US"): Promise<any> {
  const key = `i:${endpoint}:${gl}:${JSON.stringify(body)}`;
  return (await cached(key, async () => {
    const { res, text } = await fetchOnce(`${BASE}/youtubei/v1/${endpoint}?prettyPrint=false`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": UA,
        "accept-language": "en",
        cookie: ANON_COOKIE,
      },
      body: JSON.stringify({
        context: endpoint === "player" ? ANDROID_CONTEXT : WEB_CONTEXT(gl),
        ...body,
      }),
    });
    if (!res.ok) {
      let detail = text.slice(0, 160);
      try { detail = JSON.parse(text)?.error?.message ?? detail; } catch { /* raw */ }
      throw new Error(`innertube ${endpoint} HTTP ${res.status}: ${detail}`);
    }
    return JSON.parse(text);
  })) as any;
}

/** GET an arbitrary URL (caption tracks, pages) as text. */
export async function fetchText(url: string): Promise<string> {
  const key = `t:${url}`;
  return (await cached(key, async () => {
    const res = await fetch(url, {
      headers: { "user-agent": UA, "accept-language": "en", cookie: ANON_COOKIE },
    });
    if (!res.ok) throw new Error(`fetch HTTP ${res.status} for ${new URL(url).host}`);
    return res.text();
  })) as string;
}

/** Fetch a continuation page for a listing endpoint with the shared token. */
export async function nextPage(endpoint: "browse" | "next" | "search", token: string, gl = "US"): Promise<any> {
  return innertube(endpoint, { continuation: token }, gl);
}

/**
 * Extract `var ytInitialData = {...};` from a YouTube HTML page with a
 * balanced-brace scan (string- and escape-aware) and parse it.
 */
export async function fetchInitialData(path: string): Promise<any> {
  const html = await fetchText(path.startsWith("http") ? path : `${BASE}${path}`);
  const marker = "var ytInitialData = ";
  const i = html.indexOf(marker);
  if (i < 0) throw new Error("ytInitialData not found in page");
  const start = html.indexOf("{", i);
  if (start < 0) throw new Error("ytInitialData malformed in page");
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
  throw new Error("ytInitialData unbalanced in page");
}

export { WEB_CONTEXT, ANDROID_CONTEXT, BASE };
