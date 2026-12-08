export type CommentQuote = { postId: string; commentId?: string };

type QuotePost = { id: string; authorId: string; vipOnly: boolean; communityId?: string | null };
type QuoteComment = { id: string; postId: string; authorId: string };

const safeId = /^[a-zA-Z0-9_-]{1,128}$/;

export function normalizeCommentQuote(raw: unknown): CommentQuote | null {
  if (!raw || typeof raw !== "object") return null;
  const { postId, commentId } = raw as Partial<CommentQuote>;
  if (typeof postId !== "string" || !safeId.test(postId)) return null;
  if (commentId == null) return { postId };
  return typeof commentId === "string" && safeId.test(commentId) ? { postId, commentId } : null;
}

export function commentQuoteHref(quote: CommentQuote) {
  const query = new URLSearchParams({ post: quote.postId });
  if (quote.commentId) query.set("comment", quote.commentId);
  return "/app?" + query.toString();
}

export function isQuoteablePost(post: QuotePost | null | undefined) {
  return Boolean(post && !post.vipOnly && !post.communityId);
}

export function canShowCommentQuote(
  quote: CommentQuote,
  viewerId: string | null | undefined,
  post: QuotePost | null | undefined,
  comment: QuoteComment | null | undefined,
  isBlocked: (viewerId: string, authorId: string) => boolean,
) {
  if (!viewerId || !post || !isQuoteablePost(post) || post.id !== quote.postId || isBlocked(viewerId, post.authorId)) return false;
  return !quote.commentId || Boolean(comment && comment.postId === quote.postId && comment.id === quote.commentId &&
    !isBlocked(viewerId, comment.authorId));
}

export function quoteExcerpt(value: string, max = 200) {
  const characters = Array.from(value.replace(/\s+/g, " ").trim());
  return characters.length > max ? characters.slice(0, max).join("") + "…" : characters.join("");
}

export const COMPOSE_QUOTED_COMMENT_EVENT = "nullysh:compose-quoted-comment";
