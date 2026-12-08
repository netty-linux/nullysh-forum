import { postFreshnessScore, postLaunchBoost, postVolumeScore } from "@/lib/feed-rank";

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
    const createdAt = repost ? post.entryCreatedAt : post.createdAt;
    const volume = repost ? 1 : postVolumeScore(Math.max(0, post.likeCount), Math.max(0, post.commentCount));
    return {
      post,
      key: repost ? "r-" + post.entryId.slice("repost:".length) : "p-" + post.id,
      timestamp: Date.parse(post.entryCreatedAt) || 0,
      score: 0.5 * volume * postFreshnessScore(createdAt, now) + postLaunchBoost(createdAt, now),
    };
  }).sort((a, b) => b.score - a.score || b.timestamp - a.timestamp || a.key.localeCompare(b.key)).map(({ post }) => post);
}
