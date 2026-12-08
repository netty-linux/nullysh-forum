"use client";

import { EmptyState } from "@/components/empty-state";
import { PostCard } from "@/components/post-card";
import { Button } from "@/components/ui/button";
import { useBlockStore } from "@/lib/block-store";
import { useForumStore } from "@/lib/forum-store";
import type { Post, PostRepost } from "@/lib/types";
import { cn } from "@/lib/utils";
import { GridFour, Info, Repeat } from "@phosphor-icons/react";
import Link from "next/link";
import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

const TABS = [
  { id: "posts", label: "Publicações", Icon: GridFour },
  { id: "reposts", label: "Reposts", Icon: Repeat },
  { id: "about", label: "Sobre", Icon: Info },
] as const;
type Tab = typeof TABS[number]["id"];
type ProfileEntry = { post: Post; key: string; sortAt: string; repost?: PostRepost };
const PAGE_SIZE = 12;

export function isProfileRepost(post: Post) {
  return Boolean(post.quotedComment && !post.quotedComment.commentId);
}

export function ProfileActivity({ profileId, viewerId, about }: {
  profileId: string;
  viewerId?: string;
  about?: ReactNode;
}) {
  const instanceId = useId();
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const [tab, setTab] = useState<Tab>("posts");
  const [limits, setLimits] = useState({ posts: PAGE_SIZE, reposts: PAGE_SIZE });
  const posts = useForumStore((state) => state.posts);
  // Reposts only affect a profile section while that specific category is open.
  const reposts = useForumStore((state) => tab === "reposts" ? state.reposts : null);
  const blocks = useBlockStore((state) => state.blocks);
  const isOwn = viewerId === profileId;
  const tabs = about == null ? TABS.slice(0, 2) : TABS;

  const entries = useMemo<ProfileEntry[]>(() => {
    if (tab === "about") return [];
    const blockedIds = new Set<string>();
    if (viewerId) {
      for (const block of blocks) {
        if (block.blockerId === viewerId) blockedIds.add(block.blockedId);
        else if (block.blockedId === viewerId) blockedIds.add(block.blockerId);
      }
    }
    if (blockedIds.has(profileId)) return [];

    const result: ProfileEntry[] = [];
    if (tab === "posts") {
      const seen = new Set<string>();
      for (const post of posts) {
        if (post.authorId !== profileId || isProfileRepost(post) || seen.has(post.id)) continue;
        seen.add(post.id);
        result.push({ key: "p-" + post.id, post, sortAt: post.createdAt });
      }
    } else if (reposts) {
      const quoteIds = new Set<string>();
      for (const post of posts) {
        if (post.authorId !== profileId || !isProfileRepost(post) || quoteIds.has(post.id)) continue;
        quoteIds.add(post.id);
        result.push({ key: "p-" + post.id, post, sortAt: post.createdAt });
      }
      const own = reposts.filter((item) => item.userId === profileId).sort(
        (a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0) || a.id.localeCompare(b.id),
      );
      if (!own.length) return result;
      const postIds = new Set(own.map((item) => item.postId));
      const originals = new Map<string, Post>();
      for (const post of posts) if (postIds.has(post.id) && !originals.has(post.id)) originals.set(post.id, post);
      const seen = new Set<string>();
      for (const repost of own) {
        const post = originals.get(repost.postId);
        if (!post || blockedIds.has(post.authorId) || seen.has(post.id)) continue;
        seen.add(post.id);
        result.push({ key: "r-" + post.id, post, repost, sortAt: repost.createdAt });
      }
    }
    return result.sort((a, b) => (Date.parse(b.sortAt) || 0) - (Date.parse(a.sortAt) || 0) || a.key.localeCompare(b.key));
  }, [tab, viewerId, profileId, blocks, posts, reposts]);

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, current: number) {
    let next: number;
    switch (event.key) {
      case "ArrowLeft": next = (current + tabs.length - 1) % tabs.length; break;
      case "ArrowRight": next = (current + 1) % tabs.length; break;
      case "Home": next = 0; break;
      case "End": next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    const id = tabs[next].id;
    setTab(id);
    tabRefs.current[id]?.focus();
  }

  const limit = tab === "about" ? 0 : limits[tab];
  return (
    <section className="mt-5 min-w-0 space-y-3" aria-label="Atividade do perfil">
      <div role="tablist" aria-label="Categorias do perfil" className="organic-surface flex min-w-0 items-stretch p-1">
        {tabs.map(({ id, label, Icon }, index) => {
          const selected = tab === id;
          return (
            <button key={id} ref={(node) => { tabRefs.current[id] = node; }} role="tab" type="button"
              id={instanceId + "-tab-" + id} aria-selected={selected} aria-controls={instanceId + "-panel-" + id}
              tabIndex={selected ? 0 : -1} onClick={() => setTab(id)} onKeyDown={(event) => moveTab(event, index)}
              className={cn(
                "pressable flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 rounded-xl px-1 text-[13px] transition-colors sm:gap-2 sm:px-2",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]",
                selected
                  ? "bg-[var(--surface-elevated)] font-semibold text-[var(--text-primary)]"
                  : "font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]",
              )}>
              <Icon size={16} weight={selected ? "bold" : "regular"} className="shrink-0" aria-hidden />
              {label}
            </button>
          );
        })}
      </div>
      {tabs.map(({ id }) => (
        <div key={id} role="tabpanel" id={instanceId + "-panel-" + id}
          aria-labelledby={instanceId + "-tab-" + id} hidden={id !== tab} tabIndex={id === tab ? 0 : undefined}
          className="space-y-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]">
          {id === tab && (id === "about" ? about : entries.length ? (
            <>
              {entries.slice(0, limit).map((entry) => (
                <PostCard key={entry.key} post={entry.post} repostMeta={entry.repost} />
              ))}
              {entries.length > limit && (
                <div className="flex justify-center pt-2">
                  <Button type="button" variant="outline" onClick={() =>
                    setLimits((previous) => ({ ...previous, [id]: previous[id] + PAGE_SIZE }))
                  }>Carregar mais {id === "reposts" ? "reposts" : "publicações"}</Button>
                </div>
              )}
            </>
          ) : (
            <EmptyState className="organic-surface"
              icon={id === "reposts" ? <Repeat size={26} aria-hidden /> : <GridFour size={26} aria-hidden />}
              title={id === "reposts" ? "Nenhum repost ainda" : "Nenhuma publicação ainda"}
              description={id === "reposts" ? "As postagens compartilhadas por este perfil aparecem aqui." : undefined}
              action={isOwn ? (
                <Link href="/app" className="inline-flex min-h-11 items-center rounded-full bg-[var(--accent)] px-4 text-[13px] font-medium text-[var(--accent-fg)] hover:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]">
                  {id === "reposts" ? "Ver o feed" : "Publicar no feed"}
                </Link>
              ) : undefined}
            />
          ))}
        </div>
      ))}
    </section>
  );
}

