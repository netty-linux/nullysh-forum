"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { NeonPreviewPostActions, type PreviewPostInteractions } from "@/components/neon-preview-post-actions";
import { Avatar } from "@/components/ui/avatar";
import { pollNeonSnapshot } from "@/lib/neon-staging-poll";
import { rankNeonPreviewFeed } from "@/lib/neon-preview-rank";

export type PreviewFeedPost = PreviewPostInteractions & { entryId: string; createdAt: string; entryCreatedAt: string; title: string; authorName: string; repostedBy: string | null };

export function NeonPreviewFeedList({
  polling, posts, savedOnly, followingOnly, notificationId, postId, profileName,
}: {
  polling: boolean;
  posts: PreviewFeedPost[];
  savedOnly: boolean;
  followingOnly: boolean;
  notificationId?: string;
  postId?: string;
  profileName?: string;
}) {
  const [livePosts, setLivePosts] = useState<PreviewFeedPost[] | null>(null);
  const [connectionError, setConnectionError] = useState("");
  useEffect(() => {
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
  }, [polling, savedOnly, followingOnly, notificationId, postId]);

  const showingPost = (notificationId !== undefined || postId !== undefined) && profileName === undefined;
  const currentPosts = livePosts ?? posts;
  const orderedPosts = savedOnly || followingOnly || notificationId !== undefined || postId !== undefined ? currentPosts : rankNeonPreviewFeed(currentPosts);

  if (connectionError) return <p role="status" className="text-[var(--text-14)] text-[var(--text-secondary)]">{connectionError}</p>;
  return (
    <>
      {orderedPosts.length ? (
        <div className="grid gap-[var(--space-3)]">
          {orderedPosts.map((post) => (
            <article key={post.entryId} data-feed-entry={post.entryId} className="organic-surface p-[var(--space-4)]">
              {post.repostedBy && (
                <p className="mb-[var(--space-3)] text-[var(--text-13)] text-[var(--text-secondary)]">
                  {post.repostedBy} repostou
                </p>
              )}
              <div className="flex items-start gap-[var(--space-3)]">
                <Avatar name={post.authorName} size="sm" />
                <div className="grid min-w-0 gap-[var(--space-2)]">
                  <p className="text-[var(--text-15)] font-semibold text-[var(--text-primary)]">{post.authorName}</p>
                  <p className="whitespace-pre-wrap break-words text-[var(--text-15)] leading-normal text-[var(--text-primary)]">{post.title}</p>
                </div>
              </div>
              <NeonPreviewPostActions post={post} />
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Avatar name="Nullysh Sandbox" size="sm" />}
          title={showingPost ? "Publicação indisponível" : profileName ? "Nenhuma publicação disponível neste perfil" : savedOnly ? "Nenhuma publicação salva disponível" : followingOnly ? "Nenhuma publicação das contas que você segue" : "Nenhuma publicação disponível"}
          action={savedOnly || followingOnly ? <Link href="/app" className="underline">Explorar o feed</Link> : undefined}
        />
      )}
    </>
  );
}
