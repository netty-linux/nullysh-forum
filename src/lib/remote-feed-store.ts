"use client";

import { create } from "zustand";

type RemoteFeedState = {
  hasMoreRemotePosts: boolean;
  loadingRemotePosts: boolean;
  remotePostsError: boolean;
  loadMoreRemotePosts: () => Promise<boolean>;
};

// Kept outside the persisted forum store: a request flag should never cause a
// full local cache serialization or survive a new session.
export const emptyRemoteFeed: RemoteFeedState = {
  hasMoreRemotePosts: false,
  loadingRemotePosts: false,
  remotePostsError: false,
  loadMoreRemotePosts: async () => false,
};

export const useRemoteFeed = create<RemoteFeedState>(() => emptyRemoteFeed);
