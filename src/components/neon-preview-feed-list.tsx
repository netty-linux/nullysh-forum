"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { NeonPreviewPostActions, type PreviewPostInteractions } from "@/components/neon-preview-post-actions";
import { Avatar } from "@/components/ui/avatar";
import { LazyGif } from "@/components/lazy-gif";
import { pollNeonSnapshot } from "@/lib/neon-staging-poll";
import { rankNeonPreviewFeed } from "@/lib/neon-preview-rank";
import { formatRelative } from "@/lib/utils";
import { motion, useReducedMotion } from "motion/react";
import { useForumTheme } from "@/components/theme-provider";
import { Compass, UsersThree, BookmarkSimple } from "@phosphor-icons/react";

export type PreviewFeedPost = PreviewPostInteractions & { entryId: string; createdAt: string; entryCreatedAt: string; title: string; authorName: string; authorId?: string; authorAvatarUrl?: string | null; repostedBy: string | null; imageUrl?: string | null; gifUrl?: string | null };

export function NeonPreviewFeedList({
  polling, posts, savedOnly, followingOnly, notificationId, postId, profileName, profileTimeline = false,
}: {
  polling: boolean;
  posts: PreviewFeedPost[];
  savedOnly: boolean;
  followingOnly: boolean;
  notificationId?: string;
  postId?: string;
  profileName?: string;
  profileTimeline?: boolean;
}) {
  const [livePosts, setLivePosts] = useState<PreviewFeedPost[] | null>(null);
  const [connectionError, setConnectionError] = useState("");
  const reduced = useReducedMotion();
  const { reduceMotion } = useForumTheme();
  useEffect(() => {
    if (profileTimeline) return;
    const params = new URLSearchParams();
    if (savedOnly) params.set("view", "saved");
    if (followingOnly) params.set("view", "following");
    if (notificationId !== undefined) params.set("notification", notificationId);

    if (postId !== undefined) params.set("post", postId);

    if (polling) return pollNeonSnapshot<{ posts: PreviewFeedPost[] }>("/api/neon-preview/feed?" + params, (snapshot) => {
      setLivePosts(snapshot.posts);
      setConnectionError("");
    }, (expired) => setConnectionError(expired
      ? "Sua sessão terminou. Entre novamente para ver o feed."
      : "Conexão com o feed interrompida. Tentando reconectar."));

    const stream = new EventSource("/api/neon-preview/feed/live?" + params);
    stream.onmessage = (event) => {
      const snapshot: { posts: PreviewFeedPost[] } = JSON.parse(event.data);
      setLivePosts(snapshot.posts);
      setConnectionError("");
    };
    stream.addEventListener("post-access-changed", (event) => {
      const postId: string | null = JSON.parse(event.data);
      setLivePosts((current) => postId === null ? [] : current?.filter((post) => post.id !== postId) ?? null);
    });
    stream.onerror = () => setConnectionError("Conexão com o feed interrompida. Tentando reconectar.");
    stream.addEventListener("session-ended", () => {
      stream.close();
      setConnectionError("Sua sessão terminou. Entre novamente para ver o feed.");
    });
    return () => stream.close();
  }, [polling, savedOnly, followingOnly, notificationId, postId, profileTimeline]);

  const showingPost = (notificationId !== undefined || postId !== undefined) && profileName === undefined;
  const currentPosts = livePosts ?? posts;
  const orderedPosts = profileTimeline || savedOnly || followingOnly || notificationId !== undefined || postId !== undefined ? currentPosts : rankNeonPreviewFeed(currentPosts);

  if (connectionError) return <p role="status" className="text-[var(--text-14)] text-[var(--text-secondary)]">{connectionError}</p>;
  return (
    <>
      {orderedPosts.length ? (
        <div className="grid gap-[var(--space-3)]">
          {orderedPosts.map((post) => (
            <motion.article initial={reduced || reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} key={post.entryId} data-feed-entry={post.entryId} className="organic-surface p-[var(--space-4)]">
              {post.repostedBy && (
                <p className="mb-[var(--space-3)] text-[var(--text-13)] text-[var(--text-secondary)]">
                  {post.repostedBy} repostou
                </p>
              )}
              <div className="flex items-start gap-[var(--space-3)]">
                <Link href={post.authorId ? "/app/u/" + post.authorId : "/app"} aria-label={"Ver perfil de " + post.authorName} className="shrink-0 rounded-full"><Avatar name={post.authorName} src={post.authorAvatarUrl} size="md" /></Link>
                <div className="grid min-w-0 gap-[var(--space-2)]">
                  <div className="flex flex-wrap items-baseline gap-[var(--space-2)]"><Link href={post.authorId ? "/app/u/" + post.authorId : "/app"} className="text-[var(--text-15)] font-semibold text-[var(--text-primary)] hover:underline">{post.authorName}</Link><time dateTime={post.createdAt} className="text-[var(--text-13)] text-[var(--text-tertiary)]">· {formatRelative(post.createdAt)}</time></div>
                  <p className="whitespace-pre-wrap break-words text-[var(--text-15)] leading-normal text-[var(--text-primary)]">{post.title}</p>
                </div>
              </div>
              {post.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={post.imageUrl} alt="Imagem da publicação" loading="lazy" className="mt-[var(--space-3)] max-h-96 w-full rounded-[var(--radius-lg)] object-contain" />
              )}
              {post.gifUrl && <LazyGif src={post.gifUrl} alt="GIF da publicação" compact className="mt-[var(--space-3)] rounded-[var(--radius-lg)]" />}
              <NeonPreviewPostActions post={post} />
            </motion.article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={savedOnly ? <BookmarkSimple size={24} /> : followingOnly ? <UsersThree size={24} /> : <Compass size={24} />}
          title={showingPost ? "Publicação indisponível" : profileName ? "Nenhuma publicação disponível neste perfil" : savedOnly ? "Nenhuma publicação salva disponível" : followingOnly ? "Nenhuma publicação das contas que você segue" : "Nenhuma publicação disponível"}
          description={!showingPost && !profileName ? savedOnly ? "Salve uma publicação para encontrá-la aqui." : followingOnly ? "Encontre pessoas em Explorar para acompanhar suas publicações." : "Compartilhe o que está rolando e comece uma conversa." : undefined}
          action={savedOnly || followingOnly ? <Link href="/app" className="underline">Explorar o feed</Link> : undefined}
        />
      )}
    </>
  );
}
