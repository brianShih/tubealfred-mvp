import { innertube } from "./yt.js";
import { deepFind, deepFindAll } from "../util.js";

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
  const likes =
    typeof likesRaw === "number" ? String(likesRaw) : (likesRaw as string | null);
  return {
    id: p?.properties?.commentId ?? p?.properties?.commentViewModelKey ?? null,
    author: p?.author?.displayName ?? null,
    text: p?.properties?.content?.content ?? null,
    published: p?.properties?.publishedTime ?? null,
    likes,
  };
}

export async function listComments(videoId: string, max = 20, gl = "US") {
  const page1 = await innertube("next", { videoId }, gl);
  const sections = deepFindAll(page1, "itemSectionRenderer");
  const commentSection = sections.find(
    (s: any) => s?.sectionIdentifier === "comment-item-section"
  );
  if (!commentSection) {
    return { videoId, count: 0, comments: [] as CommentItem[] };
  }
  const token = deepFind(commentSection, "continuationCommand")?.token;
  if (!token) {
    return { videoId, count: 0, comments: [] as CommentItem[] };
  }
  const page2 = await innertube("next", { continuation: token }, gl);
  const payloads = deepFindAll(page2, "commentEntityPayload");
  const comments: CommentItem[] = [];
  for (const p of payloads) {
    const c = toComment(p);
    if (c.text) comments.push(c);
    if (comments.length >= max) break;
  }
  const hasMore = !!deepFind(page2, "continuationItemRenderer");
  return { videoId, count: comments.length, hasMore, comments };
}
