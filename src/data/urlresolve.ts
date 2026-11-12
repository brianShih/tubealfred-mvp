/** Resolve any YouTube URL into { kind, id } — pure, no network calls. */

export interface ResolvedUrl {
  kind: "video" | "channel" | "playlist" | "handle" | "unknown";
  id: string | null;
  raw: string;
}

const VID = /^[A-Za-z0-9_-]{11}$/;
const CHAN = /^UC[A-Za-z0-9_-]{22}$/;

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
  const path = u.pathname;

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
    const handle = path.match(/^\/@([A-Za-z0-9._-]{1,50})/);
    if (handle) return result("handle", `@${handle[1]}`);
    const list = u.searchParams.get("list");
    if (list) return result("playlist", list);
  }
  return result("unknown", null);
}
