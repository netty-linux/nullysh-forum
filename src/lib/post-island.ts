"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { mediaDelete, mediaGet, mediaSet } from "@/lib/media-storage";
import { normalizeCommentQuote, type CommentQuote } from "@/lib/comment-quote";
import type { Post } from "@/lib/types";

export type DraftSource = "feed" | "modal" | "quote";
export type PostDraft = {
  content: string;
  imageUrl: string | null;
  gifUrl: string | null;
  gifPreview: string | null;
  quotedComment?: CommentQuote | null;
};

type DraftEntry = { source: DraftSource; value: PostDraft; saved: boolean; stamp: number };
type Publication =
  | { phase: "uploading"; userId: string; source: DraftSource; draft: PostDraft }
  | { phase: "done" | "preview"; userId: string; post: Post }
  | { phase: "error"; userId: string; source: DraftSource };

export const usePostIsland = create<{
  drafts: Record<string, DraftEntry | undefined>;
  publication: Publication | null;
}>(() => ({ drafts: {}, publication: null }));

function keyFor(userId: string, source: DraftSource) {
  return `idb:post-draft:v1:${encodeURIComponent(userId)}:${source}`;
}

export function hasDraft(draft: PostDraft) {
  return Boolean(draft.content.trim() || draft.imageUrl || draft.gifUrl || normalizeCommentQuote(draft.quotedComment));
}

const pending = new Map<string, Promise<void>>();

export function useComposerDraft(
  userId: string | undefined,
  source: DraftSource,
  draft: PostDraft,
  restore: (value: PostDraft) => void,
) {
  const key = userId ? keyFor(userId, source) : null;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!key) return;
    let active = true;
    async function hydrate(storageKey: string) {
      await pending.get(storageKey);
      const cached = usePostIsland.getState().drafts[storageKey]?.value;
      const raw = cached ? null : await mediaGet(storageKey);
      if (!active) return;
      if (cached) restore(cached);
      else if (raw) {
        try {
          const value = JSON.parse(raw) as PostDraft;
          if (typeof value.content === "string") restore(value);
        } catch { /* An unreadable entry should not block writing a new draft. */ }
      } else {
        restore({ content: "", imageUrl: null, gifUrl: null, gifPreview: null });
      }
      setLoadedKey(storageKey);
    }
    void hydrate(key);
    return () => { active = false; };
  }, [key, restore]);

  useEffect(() => {
    if (!key || key !== loadedKey) return;
    const value = draft;
    const previous = usePostIsland.getState().drafts[key];
    if (!hasDraft(value) && !previous) return;
    const entry = hasDraft(value) ? { source, value, saved: false, stamp: Date.now() } : undefined;
    usePostIsland.setState(({ drafts }) => ({ drafts: { ...drafts, [key]: entry } }));
    const job = (pending.get(key) ?? Promise.resolve()).then(async () => {
      if (entry) {
        try {
          await mediaSet(key, JSON.stringify({ ...value, savedAt: entry.stamp }));
          usePostIsland.setState(({ drafts }) => drafts[key] === entry
            ? { drafts: { ...drafts, [key]: { ...entry, saved: true } } }
            : {});
        } catch { /* The island only reports a durable save when IndexedDB confirms it. */ }
      } else await mediaDelete(key);
    });
    pending.set(key, job);
    void job.finally(() => { if (pending.get(key) === job) pending.delete(key); });
  }, [key, loadedKey, source, draft]);

  return Boolean(key && key === loadedKey);
}

export async function hydratePostDrafts(userId: string) {
  await Promise.all((["feed", "modal", "quote"] as const).map(async (source) => {
    const key = keyFor(userId, source);
    if (usePostIsland.getState().drafts[key] || pending.has(key)) return;
    try {
      const raw = await mediaGet(key);
      if (!raw) return;
      const value = JSON.parse(raw) as PostDraft & { savedAt?: number };
      if (typeof value.content !== "string" || !hasDraft(value)) return;
      usePostIsland.setState(({ drafts }) => drafts[key] || pending.has(key) ? {} : {
        drafts: { ...drafts, [key]: { source, value, saved: true, stamp: value.savedAt ?? 0 } },
      });
    } catch { /* Browser storage can be unavailable. */ }
  }));
}

export function latestDraft(drafts: Record<string, DraftEntry | undefined>, userId: string) {
  return (["feed", "modal", "quote"] as const)
    .map((source) => drafts[keyFor(userId, source)])
    .filter((entry): entry is DraftEntry => Boolean(entry))
    .reduce<DraftEntry | undefined>((latest, entry) => !latest || entry.stamp >= latest.stamp ? entry : latest, undefined);
}

export const FOCUS_FEED_DRAFT = "nullysh:focus-feed-draft";

type PostInput = Pick<Post, "authorId">;
const activeUploads = new Set<string>();
export async function publishWithIsland<T extends PostInput>(
  createPost: (input: T) => Promise<Post>,
  input: T,
  source: DraftSource,
  draft: PostDraft,
) {
  const userId = input.authorId;
  if (activeUploads.has(userId)) throw new Error("Uma postagem já está sendo publicada.");
  const started = performance.now();
  const upload: Publication = { phase: "uploading", userId, source, draft };
  activeUploads.add(userId);
  usePostIsland.setState({ publication: upload });
  try {
    const post = await createPost(input);
    const showDone = () => {
      if (usePostIsland.getState().publication === upload) {
        usePostIsland.setState({ publication: { phase: "done", userId, post } });
      }
    };
    // The visual transition stays readable, without holding the editor open after success.
    const remaining = 950 - (performance.now() - started);
    if (remaining > 0) window.setTimeout(showDone, remaining);
    else showDone();
    return post;
  } catch (error) {
    if (usePostIsland.getState().publication === upload) {
      usePostIsland.setState({ publication: { phase: "error", userId, source } });
    }
    throw error;
  } finally {
    activeUploads.delete(userId);
  }
}
