import { innertube, nextPage } from "./yt.js";
import { deepFind, deepFindAll, lastContinuationToken, packToken, unpackToken } from "../util.js";
import { coerceVideoId } from "./urlresolve.js";

export interface CommentItem {
  id: string | null;
  author: string | null;
  text: string | null;
  published: string | null;
  likes: string | null;
}

function toComment(p: any): CommentItem {
  const toolbar = p?.toolbar ?? {};
  const likesRaw = toolbar.likeCountNotliked ?? toolbar.likeCountLiked ?? null;
  const likes = typeof likesRaw === "number" ? String(likesRaw) : (likesRaw as string | null);
  return {
    id: p?.properties?.commentId ?? null,
    author: p?.author?.displayName ?? null,
    text: p?.properties?.content?.content ?? null,
    published: p?.properties?.publishedTime ?? null,
    likes,
  };
}

/** Page-level comment continuation = continuationItemRenderer NOT owned by a reply thread. */
function commentsPageToken(page: unknown): string | null {
  const items = deepFindAll(page, "continuationItemRenderer");
  for (let i = items.length - 1; i >= 0; i--) {
    const s = JSON.stringify(items[i]);
    if (s.includes("comment-replies-item-")) continue;
    const token = deepFind(items[i], "token");
    if (typeof token === "string" && token.length > 20) return token;
  }
  return null;
}

function sortMenuToken(page: unknown, sort: "top" | "newest"): string | null {
  const menu = deepFind(page, "sortFilterSubMenuRenderer");
  const item = menu?.subMenuItems?.find((s: any) =>
    sort === "newest" ? /newest/i.test(String(s?.title ?? "")) : /^top$/i.test(String(s?.title ?? "")),
  );
  const token = item?.serviceEndpoint?.continuationCommand?.token;
  return typeof token === "string" ? token : null;
}

async function watchNext(videoId: string, gl: string): Promise<any> {
  return innertube("next", { videoId }, gl);
}

function sectionToken(page1: any, videoId: string): string {
  const section = deepFindAll(page1, "itemSectionRenderer").find(
    (s: any) => s?.sectionIdentifier === "comment-item-section",
  );
  const token = section ? deepFind(section, "continuationCommand")?.token : null;
  if (!token) throw new Error(`no comment section for ${videoId}`);
  return token as string;
}

function parseCommentPage(page2: unknown, max: number): { comments: CommentItem[]; nextToken: string | null } {
  const payloads = deepFindAll(page2, "commentEntityPayload");
  const comments: CommentItem[] = [];
  for (const p of payloads) {
    const c = toComment(p);
    if (c.text && c.id) comments.push(c);
    if (comments.length >= max) break;
  }
  return { comments, nextToken: packToken("next", commentsPageToken(page2)) };
}

export async function listComments(videoId: string, max = 20, gl = "US", sort?: string) {
  const id = coerceVideoId(videoId);
  const page1 = await watchNext(id, gl);
  let token: string;
  let sortApplied = "default";
  if (sort === "newest" || sort === "top") {
    const picked = sortMenuToken(page1, sort);
    if (!picked) throw new Error(`comment sort "${sort}" is not offered for ${id}`);
    token = picked;
    sortApplied = sort;
  } else if (sort && sort !== "default") {
    throw new Error(`unsupported comment sort "${sort}"`);
  } else {
    token = sectionToken(page1, id);
  }
  const page2 = await nextPage("next", token, gl);
  const { comments, nextToken } = parseCommentPage(page2, max);
  return { videoId: id, sort: sortApplied, count: comments.length, nextToken, comments };
}

export async function listCommentsPage(continuation: string, max = 20, gl = "US") {
  const { endpoint, token } = unpackToken(continuation, "next");
  if (!token) throw new Error("continuation_token is required");
  const page = await nextPage(endpoint, token, gl);
  const { comments, nextToken } = parseCommentPage(page, max);
  return { count: comments.length, nextToken, comments };
}

/** Reply IDs carry the parent as prefix: "<parentCommentId>.<replyId>". */
export async function listReplies(videoId: string, commentId: string, max = 20, gl = "US", sort?: string) {
  const id = coerceVideoId(videoId);
  const page1 = await watchNext(id, gl);
  const token = sectionToken(page1, id);
  const page2 = await nextPage("next", token, gl);
  const threads = deepFindAll(page2, "commentThreadRenderer");
  const thread = threads.find((t: any) => {
    const targetId = deepFind(t, "targetId");
    return typeof targetId === "string" && targetId === `comment-replies-item-${commentId}`;
  });
  const replyToken = thread ? deepFind(thread, "continuationCommand")?.token : null;
  if (!replyToken) {
    throw new Error(`no replies continuation found for comment ${commentId} on the first comment page`);
  }
  const page3 = await nextPage("next", replyToken as string, gl);
  const parsed = parseReplyPage(page3, commentId, max);
  const out: Record<string, unknown> = {
    videoId: id,
    commentId,
    count: parsed.replies.length,
    nextToken: parsed.nextToken,
    replies: parsed.replies,
  };
  if (sort === "newest" || sort === "top") {
    const menu = sortMenuToken(page3, sort) ?? sortMenuToken(page2, sort);
    if (!menu) {
      out.sort = "default";
      out.sortNote = "reply threads do not expose an independent sort token; returned YouTube's default reply order";
    }
  }
  return out;
}

export const parseReplyPage = (page: unknown, parentCommentId: string, max: number) => {
  const payloads = deepFindAll(page, "commentEntityPayload");
  const replies: CommentItem[] = [];
  for (const p of payloads) {
    const c = toComment(p);
    if (c.text && c.id && c.id.startsWith(`${parentCommentId}.`)) replies.push(c);
    if (replies.length >= max) break;
  }
  return { replies, nextToken: packToken("next", lastContinuationToken(page)) };
};

export async function listRepliesPage(continuation: string, commentId: string, max = 20, gl = "US") {
  const { endpoint, token } = unpackToken(continuation, "next");
  if (!token) throw new Error("continuation_token is required");
  const page = await nextPage(endpoint, token, gl);
  const { replies, nextToken } = parseReplyPage(page, commentId, max);
  return { commentId, count: replies.length, nextToken, replies };
}
