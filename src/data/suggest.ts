import { fetchText } from "./yt.js";

/** YouTube search suggestions via the public suggest endpoint (JSONP-wrapped). */
export async function getSearchSuggestions(
  query: string,
  prev?: string,
): Promise<{ query: string; prev?: string; suggestions: string[] }> {
  const url = new URL("https://suggestqueries.google.com/complete/search");
  url.searchParams.set("client", "youtube");
  url.searchParams.set("ds", "yt");
  url.searchParams.set("hl", "en");
  url.searchParams.set("q", query);
  if (prev) url.searchParams.set("pq", prev);
  const raw = await fetchText(url.toString());
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start < 0 || end < 0) return { query, ...(prev ? { prev } : {}), suggestions: [] };
  const arr = JSON.parse(raw.slice(start, end + 1).replace(/\\'/g, "'"));
  const suggestions = (Array.isArray(arr) ? arr[1] : [])
    .map((s: unknown[]) => (Array.isArray(s) && typeof s[0] === "string" ? s[0] : null))
    .filter((s: unknown): s is string => typeof s === "string");
  return { query, ...(prev ? { prev } : {}), suggestions };
}
