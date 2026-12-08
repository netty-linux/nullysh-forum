"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export const exploreLanguageLabels = { pt: "Português", en: "Inglês", es: "Espanhol" } as const;
export type ExploreLanguagePreference = keyof typeof exploreLanguageLabels;
export type DefaultFeed = "for-you" | "following";
export const notificationCategoryLabels = {
  comment: "Comentários e respostas", like: "Curtidas", repost: "Reposts", follow: "Novos seguidores",
} as const;
export type NotificationCategory = keyof typeof notificationCategoryLabels;

export type ForumSettings = {
  reducedMotion: boolean;
  autoplayGifs: boolean;
  exploreLanguages: readonly ExploreLanguagePreference[];
  defaultFeed: DefaultFeed;
  notifications: Record<NotificationCategory, boolean>;
  popups: boolean;
  quietHours: { enabled: boolean; start: string; end: string };
};

export const DEFAULT_FORUM_SETTINGS: ForumSettings = {
  reducedMotion: false,
  autoplayGifs: true,
  exploreLanguages: [],
  defaultFeed: "for-you",
  notifications: { comment: true, like: true, repost: true, follow: true },
  popups: true,
  quietHours: { enabled: false, start: "22:00", end: "08:00" },
};

type AccountSettings = Record<string, ForumSettings>;
const notificationKeys = Object.keys(notificationCategoryLabels) as NotificationCategory[];
const validAccount = (id: string) => /^[a-zA-Z0-9_:@.-]{1,128}$/.test(id);
const validClock = (value: unknown): value is string => typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const bool = (value: unknown, fallback: boolean) => typeof value === "boolean" ? value : fallback;
const record = (raw: unknown): Record<string, unknown> =>
  raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};

export function normalizeForumSettings(raw: unknown): ForumSettings {
  const value = record(raw);
  const prefs = record(value.notifications);
  const quiet = record(value.quietHours);
  const langs = Array.isArray(value.exploreLanguages) ? value.exploreLanguages : [];
  return {
    reducedMotion: bool(value.reducedMotion, false),
    autoplayGifs: bool(value.autoplayGifs, true),
    exploreLanguages: [...new Set(langs.filter((lang): lang is ExploreLanguagePreference =>
      typeof lang === "string" && Object.hasOwn(exploreLanguageLabels, lang)))],
    defaultFeed: value.defaultFeed === "following" ? "following" : "for-you",
    notifications: Object.fromEntries(notificationKeys.map((key) => [key, bool(prefs[key], true)])) as ForumSettings["notifications"],
    popups: bool(value.popups, true),
    quietHours: {
      enabled: bool(quiet.enabled, false),
      start: validClock(quiet.start) ? quiet.start : "22:00",
      end: validClock(quiet.end) ? quiet.end : "08:00",
    },
  };
}

export function forumSettingsFor(byAccount: AccountSettings, userId?: string | null) {
  return userId && Object.hasOwn(byAccount, userId) ? byAccount[userId] : DEFAULT_FORUM_SETTINGS;
}

export function visibleForumNotification(settings: ForumSettings, type: string) {
  return !Object.hasOwn(settings.notifications, type) || settings.notifications[type as NotificationCategory];
}

export function insideQuietHours(settings: ForumSettings, now = new Date()) {
  const { enabled, start, end } = settings.quietHours;
  if (!enabled || start === end) return false;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const parse = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  const from = parse(start);
  const to = parse(end);
  return from < to ? minutes >= from && minutes < to : minutes >= from || minutes < to;
}

export function showForumNotificationPopup(settings: ForumSettings, type: string, now = new Date()) {
  return settings.popups && visibleForumNotification(settings, type) && !insideQuietHours(settings, now);
}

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
        byAccount: Object.fromEntries(Object.entries(record(record(persisted).byAccount))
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
