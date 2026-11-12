/** Resolve any YouTube URL into { kind, id } — pure, no network calls. */

export interface ResolvedUrl {
  kind: "video" | "channel" | "playlist" | "handle" | "unknown";
  id: string | null;
  raw: string;
}

const VID = /^[A-Za-z0-9_-]{11}$/;
const CHAN = /^UC[A-Za-z0-9_-]{22}$/;

function decodePath(pathname: string): string {
  try { return decodeURIComponent(pathname); } catch { return pathname; }
}

export function resolveYouTubeUrl(input: string): ResolvedUrl {
  const raw = String(input ?? "").trim();
  const result = (kind: ResolvedUrl["kind"], id: string | null): ResolvedUrl => ({
    kind,
    id,
    raw,
  });
  // Bare IDs first — the https:// fallback below would otherwise wrap them
  // into a fake host URL and lose this branch (found in audit 2026-11-12).
  if (VID.test(raw)) return result("video", raw);
  if (CHAN.test(raw)) return result("channel", raw);
  let u: URL | null = null;
  try {
    u = new URL(raw);
  } catch {
    try {
      u = new URL(`https://${raw}`);
    } catch {
      /* fallthrough */
    }
  }

  if (!u) return result("unknown", null);
  const host = u.hostname.replace(/^www\.|^m\./, "");
  const path = decodePath(u.pathname);

  if (host === "youtu.be") {
    const id = path.split("/").filter(Boolean)[0] ?? "";
    return VID.test(id) ? result("video", id) : result("unknown", null);
  }
  if (host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com")) {
    const v = u.searchParams.get("v");
    if (v && VID.test(v)) return result("video", v);
    const shorts = path.match(/^\/(?:shorts|live|embed|v)\/([A-Za-z0-9_-]{11})/);
    if (shorts) return result("video", shorts[1]);
    const channel = path.match(/^\/channel\/(UC[A-Za-z0-9_-]{22})/);
    if (channel) return result("channel", channel[1]);
    const handle = path.match(/^\/@([^/]+)/);
    if (handle?.[1]) return result("handle", `@${handle[1]}`);
    const custom = path.match(/^\/(?:user|c)\/([^/]+)/);
    if (custom?.[1]) return result("channel", custom[1]);
    const list = u.searchParams.get("list");
    if (list) return result("playlist", list);
  }
  return result("unknown", null);
}

/** Accept a bare video id or any watch / shorts / youtu.be URL. Non-URLs pass through. */
export function coerceVideoId(input: string): string {
  const raw = String(input ?? "").trim();
  if (!raw) return raw;
  if (/youtube\.com|youtu\.be|youtube-nocookie\.com/i.test(raw) || /^https?:\/\//i.test(raw)) {
    const resolved = resolveYouTubeUrl(raw.includes("://") ? raw : `https://${raw}`);
    if (resolved.kind === "video" && resolved.id) return resolved.id;
    throw new Error(`cannot parse video id from "${raw}"`);
  }
  return raw;
}

/** Channel id, @handle (including Unicode), /user, /c, or a channel URL. */
export function coerceChannelRef(input: string): string {
  let raw = String(input ?? "").trim();
  if (!raw) return raw;
  try { raw = decodeURIComponent(raw); } catch { /* keep */ }
  if (CHAN.test(raw)) return raw;
  if (raw.startsWith("@")) return raw;
  if (/youtube\.com|youtu\.be/i.test(raw) || /^https?:\/\//i.test(raw)) {
    const absolute = raw.includes("://") ? raw : `https://${raw}`;
    const resolved = resolveYouTubeUrl(absolute);
    if (resolved.kind === "channel" && resolved.id && CHAN.test(resolved.id)) return resolved.id;
    if (resolved.kind === "handle" && resolved.id) return resolved.id;
    if (resolved.kind === "channel" && resolved.id) return resolved.id;
    try {
      const u = new URL(absolute);
      const path = decodePath(u.pathname);
      const custom = path.match(/^\/(user|c)\/([^/]+)/);
      if (custom) return `${u.origin}/${custom[1]}/${custom[2]}`;
    } catch { /* fall through */ }
  }
  return raw;
}

/** Bare playlist id, VL-prefixed browse id, or any URL carrying `list=`. */
export function coercePlaylistId(input: string): string {
  const raw = String(input ?? "").trim();
  if (!raw) return raw;
  if (/youtube\.com|youtu\.be|youtube-nocookie\.com/i.test(raw) || /^https?:\/\//i.test(raw)) {
    const absolute = raw.includes("://") ? raw : `https://${raw}`;
    try {
      const list = new URL(absolute).searchParams.get("list");
      if (list) return list;
    } catch { /* fall through */ }
    const resolved = resolveYouTubeUrl(absolute);
    if (resolved.kind === "playlist" && resolved.id) return resolved.id;
    throw new Error(`cannot parse playlist id from "${raw}"`);
  }
  return raw.startsWith("VL") && raw.length > 2 ? raw.slice(2) : raw;
}
