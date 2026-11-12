/** Defensive deep-search helpers for YouTube InnerTube responses. */

export function deepFindAll(obj: unknown, key: string, limit = Infinity): any[] {
  const out: any[] = [];
  const seen = new Set<unknown>();
  const walk = (node: any): void => {
    if (out.length >= limit || !node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    for (const [k, v] of Object.entries(node)) {
      if (k === key) {
        out.push(v);
        if (out.length >= limit) return;
      }
      walk(v);
    }
  };
  walk(obj);
  return out;
}

export function deepFind(obj: unknown, key: string): any {
  const found = deepFindAll(obj, key, 1);
  return found.length ? found[0] : undefined;
}

export function clampInt(v: unknown, min: number, max: number, dflt: number): number {
  const n =
    typeof v === "number" && Number.isFinite(v)
      ? v
      : parseInt(String(v ?? ""), 10);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

/** First text of {runs:[{text}]}, {content}, or simpleText shapes. */
export function pickText(any: unknown): string | null {
  if (any == null) return null;
  if (typeof any === "string") return any.trim() ? any : null;
  if (typeof any !== "object") return null;
  const o = any as any;
  if (typeof o.content === "string" && o.content.trim()) return o.content;
  if (typeof o.simpleText === "string" && o.simpleText.trim()) return o.simpleText;
  if (Array.isArray(o.runs)) {
    const joined = o.runs.map((r: any) => r?.text ?? "").join("");
    return joined.trim() ? joined : null;
  }
  return null;
}

export function textOf(value: unknown): string | null {
  return pickText(value);
}

export type InnertubeEndpoint = "browse" | "next" | "search";

/** Opaque continuation we hand back to clients. Prefix records which Innertube route resumes it. */
export function packToken(endpoint: InnertubeEndpoint, token: string | null | undefined): string | null {
  if (!token) return null;
  if (token.startsWith("ta1:")) return token;
  return `ta1:${endpoint}:${token}`;
}

export function unpackToken(raw: string, fallback: InnertubeEndpoint): { endpoint: InnertubeEndpoint; token: string } {
  const m = /^ta1:(browse|next|search):(.*)$/s.exec(raw);
  if (m?.[2]) return { endpoint: m[1] as InnertubeEndpoint, token: m[2] };
  return { endpoint: fallback, token: raw };
}

const CONTINUATION_KEYS = ["continuationItemRenderer", "continuationItemViewModel"];

function endpointFromBlob(blob: string): InnertubeEndpoint {
  if (blob.includes("/youtubei/v1/next")) return "next";
  if (blob.includes("/youtubei/v1/search")) return "search";
  return "browse";
}

/** Token on a continuation renderer, skipping comment-panel continuations. */
function continuationFromRenderer(node: unknown): { token: string; endpoint: InnertubeEndpoint } | null {
  if (!node || typeof node !== "object") return null;
  const blob = JSON.stringify(node);
  if (
    blob.includes("comment-replies-item-") ||
    blob.includes("engagement-panel-comments-section") ||
    blob.includes("comment-item-section")
  ) {
    return null;
  }
  const token = deepFind(node, "token");
  // Header/chip continuations are ~136 chars and resolve to an empty page.
  // Real grid continuations observed in 2026-11 are 168+.
  if (typeof token !== "string" || token.length < 150) return null;
  return { token, endpoint: endpointFromBlob(blob) };
}

function elementHasItem(el: any, itemKeys: string[]): boolean {
  if (!el || typeof el !== "object") return false;
  if (itemKeys.some((k) => k in el)) return true;
  const rich = el.richItemRenderer?.content;
  if (rich && typeof rich === "object" && itemKeys.some((k) => k in rich)) return true;
  return false;
}

/**
 * Continuation that belongs to a listing, not a comments panel or a header chip.
 * Prefer the token that shares an array with the most item renderers (the grid's own tail).
 */
export function listingContinuation(
  data: unknown,
  itemKeys: string[],
): { token: string; endpoint: InnertubeEndpoint } | null {
  const state: { best: { score: number; token: string; endpoint: InnertubeEndpoint; len: number } | null } = { best: null };
  const seen = new Set<unknown>();
  const walk = (node: any): void => {
    if (!node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      let score = 0;
      let found: { token: string; endpoint: InnertubeEndpoint } | null = null;
      for (const el of node) {
        if (elementHasItem(el, itemKeys)) score++;
        if (el && typeof el === "object") {
          for (const key of CONTINUATION_KEYS) {
            if (el[key]) {
              const c = continuationFromRenderer(el[key]);
              if (c) found = c;
            }
          }
        }
      }
      if (score > 0 && found) {
        const cand = { score, token: found.token, endpoint: found.endpoint, len: found.token.length };
        if (!state.best || cand.score > state.best.score || (cand.score === state.best.score && cand.len > state.best.len)) {
          state.best = cand;
        }
      }
      for (const el of node) walk(el);
      return;
    }
    for (const v of Object.values(node)) walk(v);
  };
  walk(data);
  if (state.best) return { token: state.best.token, endpoint: state.best.endpoint };

  const longest: { current: { token: string; endpoint: InnertubeEndpoint } | null } = { current: null };
  const seen2 = new Set<unknown>();
  const walk2 = (node: any): void => {
    if (!node || typeof node !== "object" || seen2.has(node)) return;
    seen2.add(node);
    if (Array.isArray(node)) {
      node.forEach(walk2);
      return;
    }
    for (const [k, v] of Object.entries(node)) {
      if (CONTINUATION_KEYS.includes(k)) {
        const c = continuationFromRenderer(v);
        if (c && (!longest.current || c.token.length > longest.current.token.length)) longest.current = c;
      }
      walk2(v);
    }
  };
  walk2(data);
  return longest.current;
}

/** Token of the LAST continuationItemRenderer — paged lists append it at the end. */
export function lastContinuationToken(obj: unknown): string | null {
  const items = deepFindAll(obj, "continuationItemRenderer");
  for (let i = items.length - 1; i >= 0; i--) {
    const token = deepFind(items[i], "token");
    if (typeof token === "string" && token.length > 20) return token;
  }
  return null;
}

/** Token of the FIRST continuationItemRenderer — pure grids put the grid continuation first. */
export function firstContinuationToken(obj: unknown): string | null {
  const items = deepFindAll(obj, "continuationItemRenderer");
  for (const cont of items) {
    const s = JSON.stringify(cont);
    if (s.includes("comment-replies-item-") || s.includes("buttonRenderer")) continue;
    const token = deepFind(cont, "token");
    if (typeof token === "string" && token.length > 20) return token;
  }
  return null;
}

/** Keep only the named top-level keys. Unknown names are omitted, never invented. */
export function projectFields<T>(data: T, fields: unknown): T {
  if (fields == null || fields === "") return data;
  const keys = String(fields)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!keys.length || !data || typeof data !== "object" || Array.isArray(data)) return data;
  const src = data as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of keys) if (k in src) out[k] = src[k];
  return out as T;
}
