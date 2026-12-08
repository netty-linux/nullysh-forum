"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { FeedTopic, ReducedRecommendation } from "@/lib/feed-recommendation";

export const EMPTY_HIDDEN_POSTS: readonly string[] = [];
export const EMPTY_REDUCED: readonly ReducedRecommendation[] = [];
export const EMPTY_MUTED_TOPICS: readonly FeedTopic[] = [];

const MAX_REDUCTIONS = 256;
type PreferenceAction =
  | { type: "hide"; userId: string; postId: string }
  | { type: "reduce"; userId: string; postId: string }
  | { type: "mute"; userId: string; topic: FeedTopic };

type FeedPreferences = {
  hidden: Record<string, string[]>;
  reduced: Record<string, ReducedRecommendation[]>;
  mutedTopics: Record<string, FeedTopic[]>;
  latest: PreferenceAction | null;
  hidePost: (userId: string, postId: string) => void;
  showPost: (userId: string, postId: string) => void;
  reduceRecommendation: (userId: string, postId: string, actorId: string, topicKey?: string) => void;
  muteTopic: (userId: string, topicKey: string, topicLabel: string) => void;
  unmuteTopic: (userId: string, topicKey: string) => void;
  undo: (item: PreferenceAction) => void;
  dismiss: (item: PreferenceAction) => void;
};

export const useFeedPreferences = create<FeedPreferences>()(
  persist(
    (set) => ({
      hidden: {},
      reduced: {},
      mutedTopics: {},
      latest: null,
      hidePost: (userId, postId) => set((state) => {
        const ids = state.hidden[userId] ?? [];
        if (ids.includes(postId)) return state;
        return {
          hidden: { ...state.hidden, [userId]: [...ids, postId] },
          latest: { type: "hide", userId, postId },
        };
      }),
      showPost: (userId, postId) => set((state) => ({
        hidden: {
          ...state.hidden,
          [userId]: (state.hidden[userId] ?? []).filter((id) => id !== postId),
        },
        latest: state.latest?.type === "hide" && state.latest.userId === userId && state.latest.postId === postId
          ? null : state.latest,
      })),
      reduceRecommendation: (userId, postId, actorId, topicKey) => set((state) => {
        const previous = state.reduced[userId] ?? [];
        if (previous.some((item) => item.postId === postId)) return state;
        return {
          reduced: { ...state.reduced, [userId]: [...previous.slice(-(MAX_REDUCTIONS - 1)), { postId, actorId, topicKey }] },
          latest: { type: "reduce", userId, postId },
        };
      }),
      muteTopic: (userId, topicKey, topicLabel) => set((state) => {
        const previous = state.mutedTopics[userId] ?? [];
        if (!topicKey || previous.some(({ key }) => key === topicKey)) return state;
        const topic = { key: topicKey, label: topicLabel };
        return {
          mutedTopics: { ...state.mutedTopics, [userId]: [...previous, topic] },
          latest: { type: "mute", userId, topic },
        };
      }),
      unmuteTopic: (userId, topicKey) => set((state) => ({
        mutedTopics: {
          ...state.mutedTopics,
          [userId]: (state.mutedTopics[userId] ?? []).filter(({ key }) => key !== topicKey),
        },
        latest: state.latest?.type === "mute" && state.latest.userId === userId && state.latest.topic.key === topicKey
          ? null : state.latest,
      })),
      undo: (item) => set((state) => {
        if (state.latest !== item) return state;
        const userId = item.userId;
        if (item.type === "hide") return {
          hidden: { ...state.hidden, [userId]: (state.hidden[userId] ?? []).filter((id) => id !== item.postId) },
          latest: null,
        };
        if (item.type === "mute") return {
          mutedTopics: {
            ...state.mutedTopics,
            [userId]: (state.mutedTopics[userId] ?? []).filter(({ key }) => key !== item.topic.key),
          },
          latest: null,
        };
        return {
          reduced: { ...state.reduced, [userId]: (state.reduced[userId] ?? []).filter(({ postId }) => postId !== item.postId) },
          latest: null,
        };
      }),
      dismiss: (item) => set((state) => state.latest === item ? { latest: null } : state),
    }),
    {
      name: "nullysh-feed-preferences",
      partialize: (state) => ({ hidden: state.hidden, reduced: state.reduced, mutedTopics: state.mutedTopics }),
      storage: createJSONStorage(() => ({
        getItem: (key) => {
          try { return localStorage.getItem(key); } catch { return null; }
        },
        setItem: (key, value) => {
          try { localStorage.setItem(key, value); } catch { /* In-memory session fallback. */ }
        },
        removeItem: (key) => {
          try { localStorage.removeItem(key); } catch { /* In-memory session fallback. */ }
        },
      })),
    },
  ),
);
