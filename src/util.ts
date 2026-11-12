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

/** First text of {runs:[{text}]} or simpleText shapes. */
export function pickText(any: unknown): string | null {
  if (any == null) return null;
  if (typeof any === "string") return any;
  if (typeof any !== "object") return null;
  const o = any as any;
  if (typeof o.simpleText === "string") return o.simpleText;
  if (Array.isArray(o.runs)) {
    return o.runs.map((r: any) => r?.text ?? "").join("") || null;
  }
  return null;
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

/** Token of the FIRST continuationItemRenderer — pure grids (channel tabs) put the grid continuation first and navigation chips after. */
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
