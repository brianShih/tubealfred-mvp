import { fetchText } from "./yt.js";

/** YouTube search suggestions via the public suggest endpoint (JSONP-wrapped). */
export async function getSearchSuggestions(query: string): Promise<{ query: string; suggestions: string[] }> {
  const q = encodeURIComponent(query);
  const raw = await fetchText(`https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&hl=en&q=${q}`);
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start < 0 || end < 0) return { query, suggestions: [] };
  const arr = JSON.parse(raw.slice(start, end + 1).replace(/\\'/g, "'"));
  const suggestions = (Array.isArray(arr) ? arr[1] : [])
    .map((s: unknown[]) => (Array.isArray(s) && typeof s[0] === "string" ? s[0] : null))
    .filter((s: unknown): s is string => typeof s === "string");
  return { query, suggestions };
}
