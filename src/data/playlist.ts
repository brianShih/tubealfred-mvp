import { innertube } from "./yt.js";
import { deepFind, deepFindAll, textOf } from "../util.js";
import { parseListedPage, toVideoListItem, type VideoListItem } from "./channel.js";
import { coercePlaylistId } from "./urlresolve.js";
import { unpackToken } from "../util.js";

function vlBrowseId(playlistId: string): string {
  return playlistId.startsWith("VL") ? playlistId : `VL${playlistId}`;
}

function headerTexts(header: any): string[] {
  const rows = header?.metadata?.contentMetadataViewModel?.metadataRows ?? [];
  const texts: string[] = [];
  for (const row of rows) {
    for (const part of row?.metadataParts ?? []) {
      if (typeof part?.text?.content === "string") texts.push(part.text.content);
      const stack = part?.avatarStack?.avatarStackViewModel?.text?.content;
      if (typeof stack === "string") texts.push(stack);
    }
  }
  return texts;
}

function ownerFromHeader(header: any): { owner: string | null; ownerChannelId: string | null } {
  const texts = headerTexts(header);
  const by = texts.find((t) => /^by\s+\S/i.test(t));
  let ownerChannelId: string | null = null;
  const seen = new Set<unknown>();
  const walk = (node: any): void => {
    if (!node || typeof node !== "object" || seen.has(node) || ownerChannelId) return;
    seen.add(node);
    if (typeof node.browseId === "string" && node.browseId.startsWith("UC")) {
      ownerChannelId = node.browseId;
      return;
    }
    for (const v of Object.values(node)) walk(v);
  };
  walk(header?.metadata);
  return {
    owner: by ? by.replace(/^by\s+/i, "").trim() : null,
    ownerChannelId,
  };
}

function descriptionOf(page: any, header: any): string | null {
  const candidates: unknown[] = [
    deepFind(page, "microformatDataRenderer")?.description,
    textOf(deepFind(page, "playlistSidebarPrimaryInfoRenderer")?.description),
    header?.description?.descriptionPreviewViewModel?.description?.content,
    textOf(header?.description?.descriptionPreviewViewModel?.description),
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim() && !/^\.{0,3}more$/i.test(c.trim())) return c.trim();
  }
  return null;
}

function parseMeta(page: any, playlistId: string, browseId: string) {
  const header = deepFind(page, "pageHeaderViewModel") ?? {};
  const texts = headerTexts(header);
  const { owner, ownerChannelId } = ownerFromHeader(header);
  const title =
    header?.title?.dynamicTextViewModel?.text?.content ??
    (typeof header?.pageTitle === "string" ? header.pageTitle : null) ??
    textOf(deepFind(page, "title")) ??
    null;
  const itemCountText = texts.find((t) => /\d/.test(t) && /\bvideos?\b/i.test(t)) ?? null;
  return {
    playlistId,
    browseId,
    title,
    owner,
    ownerChannelId,
    itemCountText,
    description: descriptionOf(page, header),
  };
}

async function load(playlistId: string) {
  const id = coercePlaylistId(playlistId);
  const browseId = vlBrowseId(id);
  const page = await innertube("browse", { browseId });
  return { id, browseId, page };
}

export async function getPlaylistMetadata(playlistId: string) {
  const { id, browseId, page } = await load(playlistId);
  return parseMeta(page, id, browseId);
}

export async function getPlaylistVideos(playlistId: string, max = 100) {
  const { id, browseId, page } = await load(playlistId);
  const meta = parseMeta(page, id, browseId);
  const parsed = parseListedPage(page, max, ["lockupViewModel", "playlistVideoRenderer"]);
  return {
    playlistId: meta.playlistId,
    title: meta.title,
    itemCountText: meta.itemCountText,
    owner: meta.owner,
    count: parsed.items.length,
    nextToken: parsed.nextToken,
    videos: parsed.items,
  };
}

export async function getPlaylistVideosPage(continuation: string, max = 100): Promise<{
  count: number;
  nextToken: string | null;
  videos: VideoListItem[];
}> {
  const { endpoint, token } = unpackToken(continuation, "browse");
  if (!token) throw new Error("continuation_token is required");
  const page = await innertube(endpoint, { continuation: token });
  const parsed = parseListedPage(page, max, ["lockupViewModel", "playlistVideoRenderer"]);
  return { count: parsed.items.length, nextToken: parsed.nextToken, videos: parsed.items };
}

export function playlistCardsFrom(page: any, max: number) {
  const cards: Array<{ playlistId: string; title: string | null; videoCount: string | null }> = [];
  const seen = new Set<string>();
  for (const key of ["lockupViewModel", "gridPlaylistRenderer", "playlistRenderer"]) {
    for (const node of deepFindAll(page, key)) {
      if (key === "lockupViewModel") {
        const item = toVideoListItem(node);
        if (!item || item.type !== "playlist" || seen.has(item.id)) continue;
        seen.add(item.id);
        cards.push({ playlistId: item.id, title: item.title, videoCount: item.itemCount ?? null });
      } else {
        const id = node?.playlistId;
        if (typeof id !== "string" || seen.has(id)) continue;
        seen.add(id);
        cards.push({
          playlistId: id,
          title: textOf(node.title),
          videoCount: textOf(node.videoCountText) ?? textOf(node.videoCountShortText),
        });
      }
      if (cards.length >= max) return cards;
    }
  }
  return cards;
}
