import type { Comment, Post, PostRepost } from "./types";

const DAY = 86_400_000;
export const DEFAULT_EXPLORE_TOPICS = ["ia", "design", "dev"] as const;

export function normalizeExploreTopic(value: unknown) {
  if (typeof value !== "string") return "";
  const tag = value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/^#/, "");
  return /^[\p{L}\p{N}_]{1,32}$/u.test(tag) ? tag : "";
}
export function exploreTopics(post: Pick<Post, "title" | "content">) {
  const text = ((post.title ?? "") + " " + post.content).replace(/https?:\/\/\S+/giu, " ");
  const tags = new Set<string>();
  for (const [, raw] of text.matchAll(/(?:^|[^\p{L}\p{N}_@#])#([\p{L}\p{M}\p{N}_]{1,48})(?![\p{L}\p{M}\p{N}_])/gu)) {
    const tag = normalizeExploreTopic(raw);
    if (tag) tags.add(tag);
    if (tags.size === 3) break;
  }
  return [...tags];
}
export function isPublicDiscoveryPost(post: Post) {
  return Boolean(post.authorId && !post.vipOnly && !post.communityId && !post.quotedComment);
}
export function indexExploreTopics(posts: readonly Post[]) {
  const byId = new Map<string, string[]>();
  const counts = new Map<string, number>();
  for (const post of posts) {
    if (!isPublicDiscoveryPost(post)) continue;
    const tags = exploreTopics(post);
    byId.set(post.id, tags);
    for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  const suggestions = [...new Set([...DEFAULT_EXPLORE_TOPICS, ...[...counts.keys()]
    .sort((a, b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b, "pt-BR"))])].slice(0, 7);
  return { byId, suggestions };
}

type RankInput = {
  publicCatalog: readonly Post[];
  candidates: readonly Post[];
  comments: readonly Comment[];
  reposts: readonly PostRepost[];
  ignoredActors: ReadonlySet<string>;
  now: number;
};

export function buildExploreShelves({ publicCatalog, candidates, comments, reposts, ignoredActors, now }: RankInput) {
  const pool = new Map<string, { post: Post; time: number }>();
  for (const post of candidates) {
    const time = Date.parse(post.createdAt);
    if (isPublicDiscoveryPost(post) && time <= now && now - time <= 14 * DAY) pool.set(post.id, { post, time });
  }
  const activity = new Map<string, Map<string, number>>();
  // One vote per account and publication, taking its strongest action.
  function signal(id: string, actor: string, points: number, time?: number) {
    const row = pool.get(id);
    if (!row || now - row.time > 7 * DAY || !actor || actor === row.post.authorId || ignoredActors.has(actor)) return;
    if (time !== undefined && (!Number.isFinite(time) || time < row.time || time > now || now - time > 3 * DAY)) return;
    let byActor = activity.get(id);
    if (!byActor) activity.set(id, byActor = new Map());
    byActor.set(actor, Math.max(byActor.get(actor) ?? 0, points));
  }
  // This MVP has no per-like timestamp. Use verified local actor IDs, only on recent posts.
  for (const { post } of pool.values()) {
    for (const actor of post.likedBy ?? []) signal(post.id, actor, 1);
  }
  for (const comment of comments) signal(comment.postId, comment.authorId, 3, Date.parse(comment.createdAt));
  for (const repost of reposts) signal(repost.postId, repost.userId, 4, Date.parse(repost.createdAt));
  const ranked = [...pool.values()].flatMap(({ post, time }) => {
    const votes = activity.get(post.id);
    if (!votes || votes.size < 2) return [];
    const points = [...votes.values()].reduce((sum, weight) => sum + weight, 0);
    return [{ post, time, rank: Math.log1p(points) * Math.exp(-(now - time) / (2.5 * DAY)) }];
  }).sort((a, b) => b.rank - a.rank || b.time - a.time || a.post.id.localeCompare(b.post.id));
  const featuredAuthors = new Set<string>();
  const trending = ranked.flatMap(({ post }) => {
    if (featuredAuthors.has(post.authorId)) return [];
    featuredAuthors.add(post.authorId);
    return [post];
  });

  const profileAge = new Map<string, { oldest: number; count: number }>();
  for (const post of publicCatalog) {
    if (!isPublicDiscoveryPost(post)) continue;
    const timestamp = Date.parse(post.createdAt);
    if (!Number.isFinite(timestamp) || timestamp > now) continue;
    const history = profileAge.get(post.authorId);
    profileAge.set(post.authorId, { oldest: Math.min(history?.oldest ?? timestamp, timestamp), count: (history?.count ?? 0) + 1 });
  }
  const talents: Post[] = [];
  const talentAuthors = new Set<string>();
  for (const { post } of [...pool.values()].sort((a, b) => b.time - a.time || a.post.id.localeCompare(b.post.id))) {
    const history = profileAge.get(post.authorId);
    if (!history || history.count > 3 || now - history.oldest > 14 * DAY ||
        featuredAuthors.has(post.authorId) || talentAuthors.has(post.authorId)) continue;
    const words = ((post.title ?? "") + " " + post.content).replace(/https?:\/\/\S+|[#@][\p{L}\p{N}_]+/gu, " ");
    if ((words.match(/[\p{L}\p{N}]+/gu)?.length ?? 0) < 4 && !post.imageUrl && !post.gifUrl) continue;
    talentAuthors.add(post.authorId);
    talents.push(post);
    if (talents.length === 4) break;
  }
  return { trending, talents };
}
