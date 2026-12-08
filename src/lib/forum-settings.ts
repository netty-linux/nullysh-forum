"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { forumSettingsFor, normalizeForumSettings, settingsRecord, validAccount, type AccountSettings, type ForumSettings } from "./forum-settings-model";
export * from "./forum-settings-model";

export const useForumSettings = create<{
  byAccount: AccountSettings;
  update: (userId: string, changes: (previous: ForumSettings) => Partial<ForumSettings>) => void;
}>()(
  persist(
    (set) => ({
      byAccount: {},
      update: (userId, changes) => {
        if (!validAccount(userId)) return;
        set((state) => {
          const existing = forumSettingsFor(state.byAccount, userId);
          const rest = Object.entries(state.byAccount).filter(([id]) => id !== userId).slice(-63);
          return { byAccount: {
            ...Object.fromEntries(rest),
            [userId]: normalizeForumSettings({ ...existing, ...changes(existing) }),
          } };
        });
      },
    }),
    {
      name: "nullysh-forum-settings",
      partialize: ({ byAccount }) => ({ byAccount }),
      merge: (persisted, current) => ({
        ...current,
        byAccount: Object.fromEntries(Object.entries(settingsRecord(settingsRecord(persisted).byAccount))
          .filter(([id]) => validAccount(id)).slice(-64)
          .map(([id, account]) => [id, normalizeForumSettings(account)])),
      }),
      storage: createJSONStorage(() => ({
        getItem: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
        setItem: (key, value) => { try { localStorage.setItem(key, value); } catch { /* In-memory fallback. */ } },
        removeItem: (key) => { try { localStorage.removeItem(key); } catch { /* In-memory fallback. */ } },
      })),
    },
  ),
);
