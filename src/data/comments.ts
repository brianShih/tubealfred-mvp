import { innertube, nextPage } from "./yt.js";
import { deepFind, deepFindAll, lastContinuationToken } from "../util.js";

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

async function commentSectionToken(videoId: string, gl: string): Promise<string> {
  const page1 = await innertube("next", { videoId }, gl);
  const section = deepFindAll(page1, "itemSectionRenderer").find(
    (s: any) => s?.sectionIdentifier === "comment-item-section"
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
  return { comments, nextToken: commentsPageToken(page2) };
}

export async function listComments(videoId: string, max = 20, gl = "US") {
  const token = await commentSectionToken(videoId, gl);
  const page2 = await nextPage("next", token, gl);
  const { comments, nextToken } = parseCommentPage(page2, max);
  return { videoId, count: comments.length, nextToken, comments };
}

export async function listCommentsPage(continuation: string, max = 20, gl = "US") {
  const page = await nextPage("next", continuation, gl);
  const { comments, nextToken } = parseCommentPage(page, max);
  return { count: comments.length, nextToken, comments };
}

/** Reply IDs carry the parent as prefix: "<parentCommentId>.<replyId>". */
export async function listReplies(videoId: string, commentId: string, max = 20, gl = "US") {
  const token = await commentSectionToken(videoId, gl);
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
  const payloads = deepFindAll(page3, "commentEntityPayload");
  const comments: CommentItem[] = [];
  for (const p of payloads) {
    const c = toComment(p);
    if (c.text && c.id && c.id.startsWith(`${commentId}.`)) comments.push(c);
    if (comments.length >= max) break;
  }
  return { videoId, commentId, count: comments.length, nextToken: lastContinuationToken(page3), replies: comments };
}

export const parseReplyPage = (page: unknown, parentCommentId: string, max: number) => {
  const payloads = deepFindAll(page, "commentEntityPayload");
  const replies: CommentItem[] = [];
  for (const p of payloads) {
    const c = toComment(p);
    if (c.text && c.id && c.id.startsWith(`${parentCommentId}.`)) replies.push(c);
    if (replies.length >= max) break;
  }
  return { replies, nextToken: lastContinuationToken(page) };
};

export async function listRepliesPage(continuation: string, commentId: string, max = 20, gl = "US") {
  const page = await nextPage("next", continuation, gl);
  const { replies, nextToken } = parseReplyPage(page, commentId, max);
  return { commentId, count: replies.length, nextToken, replies };
}
