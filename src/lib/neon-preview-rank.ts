import { compareFeedRanks, postRankScore, repostRankScore } from "@/lib/feed-rank";

type PreviewRankInput = {
  id: string;
  entryId: string;
  createdAt: string;
  entryCreatedAt: string;
  likeCount: number;
  commentCount: number;
};

/** Receives only the rows visible to the authenticated account in Neon. */
export function rankNeonPreviewFeed<T extends PreviewRankInput>(posts: T[], now = Date.now()): T[] {
  return posts.map((post) => {
    const repost = post.entryId !== post.id;
    return {
      post,
      key: repost ? "r-" + post.entryId.slice("repost:".length) : "p-" + post.id,
      timestamp: Date.parse(post.entryCreatedAt) || 0,
      score: repost
        ? repostRankScore(post.entryCreatedAt, now)
        : postRankScore({ createdAt: post.createdAt, likes: post.likeCount, comments: post.commentCount }, now),
    };
  }).sort(compareFeedRanks).map(({ post }) => post);
}
