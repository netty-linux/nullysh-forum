import type { Post } from "@/lib/types";

export type FeedTopic = { key: string; label: string };
export type FeedRecommendation = {
  userId: string;
  postId: string;
  actorId: string;
  reason: string;
  topic?: FeedTopic;
};

export type ReducedRecommendation = { postId: string; actorId: string; topicKey?: string };

export type RecommendationInput = {
  userId: string;
  followed: ReadonlySet<string>;
  interests?: readonly string[];
  reduced?: readonly ReducedRecommendation[];
  mutedTopics?: readonly FeedTopic[];
  canReadVip?: boolean;
};

const TOPIC_SAMPLE_LIMIT = 6;
const RECENT_HOURS = 36;

function normalize(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").trim()
    .replace(/^#/, "").replace(/[\s_-]+/g, "");
}

/** Topics must exist explicitly on the author's post, never inferred from private behavior or AI. */
export function getFeedTopics(post: Post): FeedTopic[] {
  const found = new Map<string, FeedTopic>();
  if (post.communityId && post.communityName?.trim()) {
    const key = "community:" + post.communityId;
    found.set(key, { key, label: post.communityName.trim().slice(0, 48) });
  }

  // A tag must be standalone, not a URL fragment. Bound parsing for legacy long posts.
  const text = ((post.title ?? "") + " " + (post.content ?? "")).slice(0, 1600);
  const hashtags = /(?:^|[\s(])#([\p{L}\p{N}][\p{L}\p{N}_-]{0,31})(?![\p{L}\p{N}_-])/gu;
  for (const match of text.matchAll(hashtags)) {
    const label = "#" + match[1];
    const key = "tag:" + normalize(match[1]);
    if (!found.has(key)) found.set(key, { key, label });
    if (found.size >= TOPIC_SAMPLE_LIMIT) break;
  }
  return [...found.values()];
}

export function buildRecommendationSignals(
  posts: readonly Post[],
  input: RecommendationInput,
  canSeeAuthor: (id: string) => boolean,
) {
  const topicsByPost = new Map<string, FeedTopic[]>();
  const likesByTopic = new Map<string, number>();
  const muted = new Set(input.mutedTopics?.map(({ key }) => key));
  const explicitInterests = new Set(input.interests?.map(normalize).filter(Boolean));
  const reducedPosts = new Set(input.reduced?.map((action) => action.postId));
  const reducedActors = new Set(input.reduced?.map((action) => action.actorId));
  const reducedTopics = new Set(input.reduced?.flatMap((action) => action.topicKey ? [action.topicKey] : []));
  for (const post of posts) {
    if (topicsByPost.has(post.id) || !canSeeAuthor(post.authorId) || (post.vipOnly && !input.canReadVip)) continue;
    const topics = getFeedTopics(post);
    topicsByPost.set(post.id, topics);
    if (!post.likedBy?.includes(input.userId)) continue;
    for (const { key } of topics) likesByTopic.set(key, (likesByTopic.get(key) ?? 0) + 1);
  }

  return {
    isMuted: (postId: string) => topicsByPost.get(postId)?.some(({ key }) => muted.has(key)) ?? false,
    evidence(post: Post, actorId: string, date: string, now: number, repost: boolean) {
      const topics = topicsByPost.get(post.id) ?? [];
      const explicit = topics.find(({ label }) => explicitInterests.has(normalize(label)));
      const previous = topics.find(({ key }) => (
        (likesByTopic.get(key) ?? 0) > (post.likedBy?.includes(input.userId) ? 1 : 0)
      ));
      const topic = explicit ?? previous ?? topics[0];
      const knownActor = input.followed.has(actorId);
      const age = now - Date.parse(date);
      let reason: string;
      if (knownActor) reason = repost ? "Você segue o perfil que repostou." : "Você segue o perfil que publicou.";
      else if (explicit) reason = "O tema " + explicit.label + " corresponde a um interesse do seu perfil.";
      else if (previous) reason = "Você já curtiu outro post com o tema " + previous.label + ".";
      else if (age >= 0 && age <= RECENT_HOURS * 3600000) reason = "É um post recente de um perfil que você ainda não segue.";
      else if (!repost && ((post.likes ?? 0) > 0 || (post.comments ?? 0) > 0)) reason = "Este post recebeu interações da comunidade.";
      else reason = "O Para você reserva espaço para perfis que você ainda não segue.";

      const recommendation: FeedRecommendation = { userId: input.userId, postId: post.id, actorId, reason };
      if (topic) recommendation.topic = topic;
      const adjustment = (knownActor ? 0.4 : 0) + (explicit ? 1.4 : previous ? 0.65 : 0)
        - (reducedPosts.has(post.id) ? 24 : 0) - (reducedActors.has(actorId) ? 3 : 0)
        - (topics.some(({ key }) => reducedTopics.has(key)) ? 3 : 0);
      return { recommendation, adjustment, familiar: knownActor || actorId === input.userId };
    },
  };
}
