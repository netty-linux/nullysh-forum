"use client";

import { feedTabsLayout, feedTabControl } from "@/lib/feed-tab-styles";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Compass, UsersThree } from "@phosphor-icons/react";
import { EmptyState } from "@/components/empty-state";
import { PostCard } from "@/components/post-card";
import { useAuth } from "@/hooks/use-auth";
import { getFeedPosition, useFeedPosition } from "@/hooks/use-feed-position";
import { useBlockStore } from "@/lib/block-store";
import { EMPTY_HIDDEN_POSTS, EMPTY_MUTED_TOPICS, EMPTY_REDUCED, useFeedPreferences } from "@/lib/feed-preferences";
import { buildFeedEntries, FEED_PAGE_SIZE, type FeedView } from "@/lib/feed-timeline";
import { useForumStore } from "@/lib/forum-store";
import { forumSettingsFor, useForumSettings } from "@/lib/forum-settings";
import { mutedAccountsFor, useMutedAccounts } from "@/lib/muted-accounts";
import { hiddenWordsFor, makeHiddenWordsMatcher, useHiddenWords } from "@/lib/hidden-words";
import { useRemoteFeed } from "@/lib/remote-feed-store";
import { useSocialStore } from "@/lib/social-store";

const control = "inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-elevated)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] disabled:cursor-wait disabled:opacity-50";
const currentView = new Map<string, { selected: FeedView; preference: FeedView }>();
const tabs = [
  { id: "for-you", label: "Para você" },
  { id: "following", label: "Seguindo" },
] as const;

function FeedUndo({ userId }: { userId: string }) {
  const latest = useFeedPreferences((state) => state.latest?.userId === userId ? state.latest : null);
  const dismiss = useFeedPreferences((state) => state.dismiss);
  const undo = useFeedPreferences((state) => state.undo);
  useEffect(() => {
    if (!latest) return;
    const timer = window.setTimeout(() => dismiss(latest), 6000);
    return () => window.clearTimeout(timer);
  }, [dismiss, latest]);
  if (!latest) return null;

  return (
    <div className="fixed inset-x-0 bottom-[calc(var(--space-8)+var(--space-6)+env(safe-area-inset-bottom))] z-50 mx-auto flex w-max max-w-[calc(100%_-_var(--space-5))] items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-elevated)] py-1 pl-4 pr-1 text-sm text-[var(--text-primary)] shadow-[var(--shadow-md)]">
      <span role="status" className="min-w-0 break-words">
        {latest.type === "hide" ? "Post ocultado das recomendações"
          : latest.type === "reduce" ? "Vamos recomendar menos posts parecidos"
          : `Tema ${latest.topic.label} silenciado no Para você`}
      </span>
      <button type="button" className={control} onClick={() => undo(latest)}>Desfazer</button>
    </div>
  );
}

function MutedTopics({ userId }: { userId: string }) {
  const topics = useFeedPreferences((state) => state.mutedTopics[userId] ?? EMPTY_MUTED_TOPICS);
  const unmute = useFeedPreferences((state) => state.unmuteTopic);
  if (!topics.length) return null;
  return (
    <details className="mb-3 text-sm text-[var(--text-secondary)]">
      <summary className="w-fit cursor-pointer rounded-sm py-2 hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
        Temas silenciados ({topics.length})
      </summary>
      <ul className="space-y-1 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2">
        {topics.map((topic) => (
          <li key={topic.key} className="flex items-center justify-between gap-2">
            <span className="min-w-0 break-words">{topic.label}</span>
            <button type="button" className={control} aria-label={`Voltar a ver ${topic.label}`} onClick={() => unmute(userId, topic.key)}>Voltar a ver</button>
          </li>
        ))}
      </ul>
    </details>
  );
}

export const FeedTimeline = memo(function FeedTimeline() {
  const { user } = useAuth();
  const defaultFeed = useForumSettings((state) => forumSettingsFor(state.byAccount, user?.id).defaultFeed);
  const searchParams = useSearchParams();
  const focusPostId = searchParams.get("post");
  const focusCommentId = searchParams.get("comment");
  return (
    <FeedViews
      key={(user?.id ?? "anonymous") + ":" + defaultFeed}
      defaultFeed={defaultFeed}
      userId={user?.id}
      interests={user?.interests}
      canReadVip={Boolean(user?.isVip)}
      focusPostId={focusPostId}
      focusCommentId={focusCommentId}
    />
  );
});

type FeedViewer = { userId?: string; interests?: readonly string[]; canReadVip: boolean };

function FeedViews({ userId, interests, canReadVip, focusPostId, focusCommentId, defaultFeed }: FeedViewer & {
  defaultFeed: FeedView;
  focusPostId: string | null;
  focusCommentId: string | null;
}) {
  const [view, setView] = useState<FeedView>(() => {
    const last = userId ? currentView.get(userId) : undefined;
    return last?.preference === defaultFeed ? last.selected : defaultFeed;
  });
  useEffect(() => {
    if (userId && currentView.get(userId)?.preference !== defaultFeed) currentView.delete(userId);
  }, [defaultFeed, userId]);
  function choose(next: FeedView) {
    if (next === view) return;
    if (userId) {
      currentView.delete(userId);
      currentView.set(userId, { selected: next, preference: defaultFeed });
      if (currentView.size > 12) {
        const oldest = currentView.keys().next().value;
        if (oldest !== undefined) currentView.delete(oldest);
      }
    }
    setView(next);
  }
  return (
    <section aria-label="Postagens do feed">
      <div className={feedTabsLayout} role="group" aria-label="Escolher feed">
        {tabs.map((tab) => (
          <button
            type="button"
            key={tab.id}
            className={`${feedTabControl} aria-pressed:border-transparent aria-pressed:bg-[var(--text-primary)] aria-pressed:text-[var(--surface)]`}
            onClick={() => choose(tab.id)}
            aria-pressed={view === tab.id}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {userId && view === "for-you" && <MutedTopics userId={userId} />}
      <FeedColumn
        key={view}
        view={view}
        userId={userId}
        interests={interests}
        canReadVip={canReadVip}
        focusPostId={focusPostId}
        focusCommentId={focusCommentId}
      />
      {userId && view === "for-you" && <FeedUndo userId={userId} />}
    </section>
  );
}

function FeedColumn({ view, userId, interests, canReadVip, focusPostId, focusCommentId }: FeedViewer & {
  view: FeedView;
  focusPostId: string | null;
  focusCommentId: string | null;
}) {
  const posts = useForumStore((s) => s.posts);
  const hiddenWords = useHiddenWords((s) => hiddenWordsFor(s.byAccount, userId));
  const [revealedPost, setRevealedPost] = useState<string | null>(null);
  const reposts = useForumStore((s) => s.reposts);
  const loadPostById = useForumStore((s) => s.loadPostById);
  const hasMoreRemote = useRemoteFeed((s) => s.hasMoreRemotePosts);
  const loadingRemote = useRemoteFeed((s) => s.loadingRemotePosts);
  const remoteError = useRemoteFeed((s) => s.remotePostsError);
  const loadMoreRemote = useRemoteFeed((s) => s.loadMoreRemotePosts);
  const follows = useSocialStore((s) => s.follows);
  const hiddenIds = useFeedPreferences((s) =>
    view === "for-you" && userId ? s.hidden[userId] ?? EMPTY_HIDDEN_POSTS : EMPTY_HIDDEN_POSTS,
  );
  const reduced = useFeedPreferences((s) =>
    view === "for-you" && userId ? s.reduced[userId] ?? EMPTY_REDUCED : EMPTY_REDUCED,
  );
  const mutedTopics = useFeedPreferences((s) =>
    view === "for-you" && userId ? s.mutedTopics[userId] ?? EMPTY_MUTED_TOPICS : EMPTY_MUTED_TOPICS,
  );
  const mutedAccounts = useMutedAccounts((s) => mutedAccountsFor(s.byAccount, userId));
  const blocks = useBlockStore((s) => s.blocks);
  const isEitherBlocked = useBlockStore((s) => s.isEitherBlocked);
  const scope = JSON.stringify([userId, view]);
  const [limit, setLimit] = useState(() => !focusPostId ? getFeedPosition(scope)?.limit ?? FEED_PAGE_SIZE : FEED_PAGE_SIZE);
  const list = useRef<HTMLDivElement>(null);
  const requesting = useRef(false);

  const followed = useMemo(() => {
    const ids = new Set<string>();
    for (const edge of follows) if (edge.followerId === userId) ids.add(edge.followingId);
    return ids;
  }, [follows, userId]);
  const hidden = useMemo(() => hiddenIds.length ? new Set(hiddenIds) : undefined, [hiddenIds]);
  const canSeeAuthor = useMemo(() => {
    // The block predicate reads its store; the snapshot invalidates the memo.
    void blocks;
    return (authorId: string) => !userId || userId === authorId || !isEitherBlocked(userId, authorId);
  }, [blocks, isEitherBlocked, userId]);
  // Muting changes discovery; the block predicate still decides whether a direct link opens.
  const canShowInTimeline = useMemo(() => {
    if (!mutedAccounts.length) return canSeeAuthor;
    const muted = new Set(mutedAccounts);
    return (authorId: string) => canSeeAuthor(authorId) && !muted.has(authorId);
  }, [mutedAccounts, canSeeAuthor]);
  const matchesHiddenWords = useMemo(() => makeHiddenWordsMatcher(hiddenWords), [hiddenWords]);
  const filteredPosts = useMemo(() => hiddenWords.length ? posts.filter((post) => !matchesHiddenWords(post)) : posts,
    [posts, hiddenWords, matchesHiddenWords]);
  const entries = useMemo(() =>
    buildFeedEntries(filteredPosts, reposts, canShowInTimeline, Date.now(), view === "following"
      ? { following: followed }
      : { hidden, recommendations: userId ? { userId, followed, interests, reduced, mutedTopics, canReadVip } : undefined }),
    [filteredPosts, reposts, canShowInTimeline, followed, hidden, view, userId, interests, reduced, mutedTopics, canReadVip],
  );

  const focusIndex = focusPostId
    ? entries.findIndex((entry) => entry.kind === "post" && entry.post.id === focusPostId)
    : -1;
  // A direct link can reveal a post on a different tab or one the user hid
  // from their recommendations. Still apply the author's block rule.
  const directPost = focusPostId && focusIndex < 0
    ? posts.find((post) => post.id === focusPostId && canSeeAuthor(post.authorId))
    : undefined;
  const focusHidden = Boolean(directPost && revealedPost !== directPost.id && matchesHiddenWords(directPost));
  const focusOutsideView = focusHidden ? undefined : directPost;
  const pinned = focusOutsideView
    ? { kind: "post" as const, post: focusOutsideView, key: `p-${focusOutsideView.id}` }
    : focusIndex >= FEED_PAGE_SIZE ? entries[focusIndex] : undefined;
  const visible = pinned
    ? [pinned, ...entries.slice(0, limit).filter((entry) => entry.key !== pinned.key).slice(0, limit - 1)]
    : entries.slice(0, limit);
  const hasFocus = focusIndex >= 0 || Boolean(directPost);
  const hasLocal = entries.length > limit - (focusOutsideView ? 1 : 0);
  const hasFollows = followed.size > 0;

  useFeedPosition(list, scope, limit, visible.length, !focusPostId, !loadingRemote);

  useEffect(() => {
    if (focusPostId && !hasFocus) void loadPostById(focusPostId);
  }, [focusPostId, hasFocus, loadPostById]);

  useEffect(() => {
    if (!focusPostId || !hasFocus) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(`post-${focusPostId}`);
      target?.scrollIntoView({ block: "center", behavior: "instant" });
      if (target && !focusHidden && revealedPost === focusPostId && !focusCommentId) {
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [focusPostId, focusCommentId, hasFocus, focusHidden, revealedPost]);

  async function loadNext() {
    if (loadingRemote || requesting.current) return;
    if (hasLocal) {
      setLimit((previous) => previous + FEED_PAGE_SIZE);
      return;
    }
    requesting.current = true;
    try {
      if (await loadMoreRemote()) setLimit((previous) => previous + FEED_PAGE_SIZE);
    } finally {
      requesting.current = false;
    }
  }

  const showMore = hasLocal || ((view === "for-you" || hasFollows) && hasMoreRemote);
  return (
    <>
      <div className="space-y-3" ref={list}>
        {focusHidden && focusPostId && (
          <article id={`post-${focusPostId}`} className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-3">
            <p className="text-sm text-[var(--text-secondary)]">Publicação oculta por uma palavra ou frase da sua lista.</p>
            <button type="button" className={`mt-2 ${control}`} onClick={() => setRevealedPost(focusPostId)}>Ver mesmo assim</button>
          </article>
        )}
        {visible.map((item) => {
          const isFocus = item.kind === "post" && item.post.id === focusPostId;
          return (
            <PostCard
              key={item.key}
              post={item.post}
              repostMeta={"repostMeta" in item ? item.repostMeta : undefined}
              highlight={isFocus}
              forceOpenComments={isFocus && Boolean(focusCommentId)}
              focusCommentId={isFocus ? focusCommentId : null}
              recommendation={!isFocus ? item.recommendation : undefined}
            />
          );
        })}
      </div>
      {remoteError && (
        <div className="my-3 flex flex-wrap items-center justify-center gap-2 text-sm text-[var(--text-secondary)]" role="status">
          Não foi possível atualizar o feed.
          <button type="button" className={control} onClick={() => void loadMoreRemote()} disabled={loadingRemote}>
            {loadingRemote ? "Carregando…" : "Tentar de novo"}
          </button>
        </div>
      )}
      {visible.length === 0 && !focusHidden && !loadingRemote && !remoteError && (
        <EmptyState
          icon={view === "following" ? <UsersThree size={24} /> : <Compass size={24} />}
          title={view === "following" ? (hasFollows ? "Ainda não há novidades" : "Siga quem você quer acompanhar") : "Nenhum post para mostrar"}
          description={view === "following"
            ? "Os posts dos perfis que você segue aparecem aqui, do mais novo ao mais antigo."
            : "Encontre pessoas e novas descobertas no Explorar."}
          action={<Link className={control} href="/app/populares">Explorar</Link>}
          className="my-3"
        />
      )}
      {(showMore || loadingRemote) && (
        <div className="flex justify-center pt-3">
          <button type="button" onClick={() => void loadNext()} className={control} disabled={loadingRemote}>
            {loadingRemote ? "Carregando…" : "Carregar mais posts"}
          </button>
        </div>
      )}
    </>
  );
}
