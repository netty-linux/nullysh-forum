import type { PersistStorage, StorageValue } from "zustand/middleware";
import { isDataUrl, mediaGet, mediaSet } from "./media-storage";
import type { Post } from "./types";

type PostImage = Pick<Post, "id" | "imageUrl">;
const PREFIX = "idb:forum-post:v1:";
const indexedImages = new Map<string, { ref: string; value: string | null }>();

function isLocalImage(post: PostImage): boolean {
  return post.id.startsWith("post_") && isDataUrl(post.imageUrl);
}

function isPostImageRef(value: string | null | undefined): value is string {
  return typeof value === "string" && value.startsWith(PREFIX);
}

/** Persist bytes first. Existing card callers still receive the usable data URL. */
export async function indexLocalPostImage(post: PostImage): Promise<string | null> {
  const value = post.imageUrl;
  if (!value || !isLocalImage(post)) return null;
  const ref = PREFIX + encodeURIComponent(post.id);
  await mediaSet(ref, value);
  indexedImages.set(post.id, { ref, value });
  return ref;
}

export function forgetIndexedPostImage(postId: string): string | null {
  const match = indexedImages.get(postId);
  indexedImages.delete(postId);
  return match?.ref ?? null;
}

type PostState = { posts?: Post[] };

function encode<S extends PostState>(item: StorageValue<S>): string {
  const posts = item.state.posts;
  if (!posts) return JSON.stringify(item);
  return JSON.stringify({ ...item, state: { ...item.state, posts: posts.map((post) => {
    const indexed = indexedImages.get(post.id);
    // Preserve the reference even when the blob cannot be read this session.
    return indexed && indexed.value === post.imageUrl ? { ...post, imageUrl: indexed.ref } : post;
  }) } });
}

async function restorePostMedia(post: Post): Promise<Post> {
  if (isPostImageRef(post.imageUrl)) {
    const ref = post.imageUrl;
    const value = await mediaGet(ref);
    indexedImages.set(post.id, { ref, value });
    return { ...post, imageUrl: value };
  }
  if (isLocalImage(post)) {
    try { await indexLocalPostImage(post); } catch { /* The legacy payload remains in synchronous storage. */ }
  }
  return post;
}

async function restorePosts(posts: Post[]): Promise<Post[]> {
  const result = posts.slice();
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(8, posts.length) }, async () => {
    while (next < posts.length) {
      const i = next++;
      result[i] = await restorePostMedia(posts[i]);
    }
  }));
  return result;
}

export function createForumPostStorage<S extends PostState>(): PersistStorage<S> | undefined {
  let browser: Storage;
  try { browser = window.localStorage; } catch { return undefined; }
  return {
    getItem(name) {
      const raw = browser.getItem(name);
      if (!raw) return null;
      const item = JSON.parse(raw) as StorageValue<S>;
      const posts = item.state?.posts;
      if (!Array.isArray(posts) || !posts.some((post) => isPostImageRef(post.imageUrl) || isLocalImage(post))) return item;
      return restorePosts(posts).then((restored) => {
        const state = { ...item.state, posts: restored };
        // Do not overwrite a snapshot written by another tab during migration.
        try {
          const slim = encode({ ...item, state });
          if (slim !== raw && browser.getItem(name) === raw) browser.setItem(name, slim);
        } catch { /* Leave the old snapshot valid. */ }
        return { ...item, state };
      });
    },
    setItem(name, item) { browser.setItem(name, encode(item)); },
    removeItem(name) { browser.removeItem(name); },
  };
}
