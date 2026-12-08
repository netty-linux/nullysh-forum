import { compareFeedRanks, postRankScore, repostRankScore } from "@/lib/feed-rank";
import { buildRecommendationSignals, type FeedRecommendation, type RecommendationInput } from "@/lib/feed-recommendation";
import type { Post, PostRepost } from "@/lib/types";

export const FEED_PAGE_SIZE = 20;
export type FeedView = "for-you" | "following";

export type FeedEntry = {
  post: Post;
  key: string;
  kind: "post" | "repost";
  repostMeta?: { id: string; userId: string; userName: string; createdAt: string };
  recommendation?: FeedRecommendation;
};

type Ranked = { key: string; item: FeedEntry; score: number; timestamp: number; familiar: boolean };

export function buildFeedEntries(
  posts: Post[],
  reposts: PostRepost[],
  canSeeAuthor: (id: string) => boolean,
  now = Date.now(),
  options?: {
    following?: ReadonlySet<string>;
    affinity?: ReadonlySet<string>;
    hidden?: ReadonlySet<string>;
    recommendations?: RecommendationInput;
  },
): FeedEntry[] {
  const following = options?.following;
  const hidden = options?.hidden;
  const signals = !following && options?.recommendations
    ? buildRecommendationSignals(posts, options.recommendations, canSeeAuthor) : undefined;
  const affinity = (id: string) => options?.affinity?.has(id) ? 0.4 : 0;
  const byId = new Map<string, Post>();
  const ranked: Ranked[] = [];
  function add(item: FeedEntry, actorId: string, createdAt: string, score: number) {
    const evidence = signals?.evidence(item.post, actorId, createdAt, now, item.kind === "repost");
    if (evidence && actorId !== options?.recommendations?.userId &&
      item.post.authorId !== options?.recommendations?.userId) item.recommendation = evidence.recommendation;
    ranked.push({
      key: item.key,
      item,
      score: following ? 0 : score + (evidence?.adjustment ?? affinity(actorId)),
      timestamp: Date.parse(createdAt) || 0,
      familiar: evidence?.familiar ?? false,
    });
  }
  for (const post of posts) {
    if (hidden?.has(post.id) || signals?.isMuted(post.id) || !canSeeAuthor(post.authorId) || byId.has(post.id)) continue;
    byId.set(post.id, post);
    if (following && !following.has(post.authorId)) continue;
    add({ kind: "post", post, key: "p-" + post.id }, post.authorId, post.createdAt,
      following ? 0 : postRankScore(post, now));
  }
  const seenReposts = new Set<string>();
  for (const repost of reposts) {
    const post = byId.get(repost.postId);
    if (!post || !canSeeAuthor(repost.userId) || seenReposts.has(repost.id)) continue;
    if (following && !following.has(repost.userId)) continue;
    seenReposts.add(repost.id);
    add({
      kind: "repost",
      key: "r-" + repost.id,
      post,
      repostMeta: { id: repost.id, userId: repost.userId, userName: repost.userName, createdAt: repost.createdAt },
    }, repost.userId, repost.createdAt,
      following ? 0 : repostRankScore(repost.createdAt, now));
  }

  ranked.sort(compareFeedRanks);
  if (!signals) return ranked.map(({ item }) => item);
  const familiar = ranked.filter((entry) => entry.familiar);
  const discovery = ranked.filter((entry) => !entry.familiar);
  if (!familiar.length || !discovery.length) return ranked.map(({ item }) => item);

  // Walk both ranked queues in linear time. Reserve an early discovery slot
  // without letting a burst of popular recommendations bury followed profiles.
  const mixed: FeedEntry[] = [];
  let a = 0, b = 0;
  while (a < familiar.length || b < discovery.length) {
    const wantsDiscovery = mixed.length % 3 === 2;
    if (a >= familiar.length || (wantsDiscovery && b < discovery.length)) {
      mixed.push(discovery[b++].item);
    } else {
      mixed.push(familiar[a++].item);
    }
  }
  return mixed;
}
