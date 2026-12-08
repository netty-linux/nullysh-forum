"use client";

// Realtime deletes are authoritative; capped reads are merged without pruning cached rows.
import { useAuthStore } from "@/lib/auth-store";
import { emptyRemoteFeed, useRemoteFeed } from "@/lib/remote-feed-store";
import { useForumStore } from "@/lib/forum-store";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  fetchRemotePostPage,
  type RemotePostCursor,
  fetchRemoteReposts,
  mapPostRow,
  rowToComment,
  type CommentRow,
} from "@/lib/supabase/posts-service";
import type { PostRow } from "@/lib/supabase/database.types";
import type { PostRepost } from "@/lib/types";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

function waitForForumPersist(): Promise<void> {
  const api = useForumStore.persist;
  if (api.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { window.clearTimeout(timeout); unsub(); resolve(); };
    const unsub = api.onFinishHydration(done);
    const timeout = window.setTimeout(done, 2500);
  });
}

export function PostsBridge({ children }: { children: React.ReactNode }) {
  return <>{isSupabaseConfigured() && <RemotePostsBridge />}{children}</>;
}

function RemotePostsBridge() {
  const pathname = usePathname();
  const onForum = pathname === "/app" || pathname?.startsWith("/app/");
  const account = useAuthStore((s) => s.hydrated ? s.currentUserId : null);
  const hydratePosts = useForumStore((s) => s.hydratePosts);
  const hydrateReposts = useForumStore((s) => s.hydrateReposts);
  const upsertPost = useForumStore((s) => s.upsertPost);
  const upsertComment = useForumStore((s) => s.upsertComment);

  useEffect(() => {
    if (!onForum || !account) return;
    const supabase = getSupabaseBrowser();
    if (!supabase) return;

    let cancelled = false;
    let tail: RemotePostCursor | null | undefined;
    let lastHeadAttempt = -Infinity;
    type Sync = {
      mode: "head" | "older";
      controller: AbortController;
      touchedPosts: Set<string>;
      unseenUpdates: Map<string, PostRow>;
      touchedReposts: Set<string>;
      promise: Promise<boolean>;
    };
    let currentSync: Sync | null = null;

    function read(mode: Sync["mode"]): Promise<boolean> {
      if (cancelled) return Promise.resolve(false);
      if (currentSync) {
        const active = currentSync;
        return mode === "older" && active.mode === "head" && tail !== undefined
          ? active.promise.then(() => read("older"))
          : active.promise;
      }
      if (mode === "older" && tail === null) return Promise.resolve(true);
      const initial = tail === undefined;
      const reportProgress = initial || mode === "older";
      if (mode === "head" || initial) lastHeadAttempt = Date.now();
      const controller = new AbortController();
      const sync: Sync = {
        mode,
        controller,
        touchedPosts: new Set(),
        unseenUpdates: new Map(),
        touchedReposts: new Set(),
        promise: Promise.resolve(false),
      };
      currentSync = sync;
      if (reportProgress) useRemoteFeed.setState({ loadingRemotePosts: true, remotePostsError: false });

      sync.promise = (async () => {
        try {
          await waitForForumPersist();
          if (cancelled) return false;
          const cachedBefore = new Map(useForumStore.getState().posts.map((post) => [post.id, post]));
          const { posts, nextCursor } = await fetchRemotePostPage(
            mode === "older" ? tail ?? undefined : undefined,
            controller.signal,
          );
          if (cancelled) return false;
          const cachedAfter = new Map(useForumStore.getState().posts.map((post) => [post.id, post]));
          hydratePosts(posts.flatMap((post) => {
            if (sync.touchedPosts.has(post.id)) {
              const fresh = sync.unseenUpdates.get(post.id);
              return fresh && !cachedAfter.has(post.id) ? [mapPostRow(fresh)] : [];
            }
            return cachedAfter.get(post.id) === cachedBefore.get(post.id) ? [post] : [];
          }));
          if (initial || mode === "older") {
            tail = nextCursor;
            useRemoteFeed.setState({ hasMoreRemotePosts: tail !== null, remotePostsError: false });
          }

          // Repost hydration only applies to the posts in this page, never a
          // large global snapshot. A separate failure must not undo the page.
          const live = new Set(useForumStore.getState().posts.map((post) => post.id));
          const livePostIds = posts.flatMap((post) => live.has(post.id) ? [post.id] : []);
          if (livePostIds.length) {
            try {
              const actorKey = (repost: PostRepost) => repost.postId + ":" + repost.userId;
              const beforeReposts = new Map(useForumStore.getState().reposts
                .map((repost) => [actorKey(repost), repost]));
              const reposts = await fetchRemoteReposts(livePostIds, controller.signal);
              if (cancelled) return false;
              const latestState = useForumStore.getState();
              const latest = new Set(latestState.posts.map((post) => post.id));
              const afterReposts = new Map(latestState.reposts.map((repost) => [actorKey(repost), repost]));
              hydrateReposts(reposts.filter((repost) => {
                const key = actorKey(repost);
                return !sync.touchedReposts.has(repost.id) && latest.has(repost.postId)
                  && beforeReposts.get(key) === afterReposts.get(key);
              }));
            } catch (error) {
              if (!cancelled) console.warn("[posts-bridge] repost refresh failed; cache retained", error);
            }
          }
          return true;
        } catch (error) {
          if (!cancelled) {
            if (reportProgress) useRemoteFeed.setState({ remotePostsError: true });
            console.warn("[posts-bridge] refresh failed; cached feed retained", error);
          }
          return false;
        } finally {
          currentSync = null;
          if (!cancelled && reportProgress) useRemoteFeed.setState({ loadingRemotePosts: false });
        }
      })();
      return sync.promise;
    }

    function refreshHead() {
      if (Date.now() - lastHeadAttempt >= 30_000) void read("head");
    }
    function loadMoreRemotePosts() {
      return read("older");
    }
    useRemoteFeed.setState({ ...emptyRemoteFeed, loadMoreRemotePosts });

    const onVisible = () => {
      if (document.visibilityState === "visible") refreshHead();
    };
    document.addEventListener("visibilitychange", onVisible);
    const syncTimer = window.setInterval(onVisible, 180_000);


    const channel = supabase
      .channel("nullysh-social")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "posts" },
        (payload) => {
          const row = payload.new as PostRow;
          if (row?.id) {
            currentSync?.touchedPosts.add(row.id);
            currentSync?.unseenUpdates.delete(row.id);
            upsertPost(mapPostRow(row));
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "posts" },
        (payload) => {
          const row = payload.new as PostRow;
          // Só atualiza se o post ainda estiver no feed local
          // (post apagado não “reaparece” nem some com drama)
          if (!row?.id) return;
          const stillThere = useForumStore
            .getState()
            .posts.some((p) => p.id === row.id);
          currentSync?.touchedPosts.add(row.id);
          if (stillThere) upsertPost(mapPostRow(row));
          else currentSync?.unseenUpdates.set(row.id, row);
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "posts" },
        (payload) => {
          const row = payload.old as { id?: string };
          if (!row.id) return;
          currentSync?.touchedPosts.add(row.id);
          currentSync?.unseenUpdates.delete(row.id);
          useForumStore.getState().removePostById(row.id);
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "comments" },
        (payload) => {
          const row = payload.new as CommentRow;
          if (row?.id) {
            upsertComment(rowToComment(row));
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "comments" },
        (payload) => {
          const row = payload.new as CommentRow;
          if (row?.id) {
            // update sem incrementar contador de novo
            const comment = rowToComment(row);
            useForumStore.setState((s) => {
              const exists = s.comments.some((c) => c.id === comment.id);
              if (!exists) {
                return {
                  comments: [...s.comments, comment],
                  posts: s.posts.map((p) =>
                    p.id === comment.postId
                      ? { ...p, comments: p.comments + 1 }
                      : p
                  ),
                };
              }
              return {
                comments: s.comments.map((c) =>
                  c.id === comment.id ? comment : c
                ),
              };
            });
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "comments" },
        (payload) => {
          const row = payload.old as { id?: string };
          if (row.id) useForumStore.getState().removeRemoteComment(row.id);
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "post_reposts" },
        (payload) => {
          const r = payload.new as Record<string, unknown>;
          if (!r?.id) return;
          currentSync?.touchedReposts.add(String(r.id));
          const repost: PostRepost = {
            id: String(r.id),
            postId: String(r.post_id),
            userId: String(r.user_id),
            userName: String(r.user_name || "Membro"),
            createdAt: String(r.created_at || new Date().toISOString()),
          };
          useForumStore.setState((s) => {
            if (s.reposts.some((x) => x.id === repost.id)) return s;
            // remove temp local
            const withoutDup = s.reposts.filter(
              (x) =>
                !(x.postId === repost.postId && x.userId === repost.userId)
            );
            return { reposts: [repost, ...withoutDup] };
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "post_reposts" },
        (payload) => {
          const r = payload.old as { id?: string };
          if (!r?.id) return;
          currentSync?.touchedReposts.add(r.id);
          useForumStore.setState((s) => ({
            reposts: s.reposts.filter((x) => x.id !== r.id),
          }));
        }
      );

    void waitForForumPersist().then(() => {
      if (cancelled) return;
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED") refreshHead();
      });
      refreshHead();
    });

    return () => {
      cancelled = true;
      currentSync?.controller.abort();
      if (useRemoteFeed.getState().loadMoreRemotePosts === loadMoreRemotePosts) {
        useRemoteFeed.setState(emptyRemoteFeed);
      }
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(syncTimer);
      void supabase.removeChannel(channel);
    };
  }, [
    account,
    onForum,
    hydratePosts,
    hydrateReposts,
    upsertPost,
    upsertComment,
  ]);

  return null;
}
