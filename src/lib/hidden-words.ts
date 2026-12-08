"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export const MAX_HIDDEN_WORDS = 40;
export const MAX_HIDDEN_WORD_LENGTH = 60;
export const EMPTY_HIDDEN_WORDS: readonly string[] = [];

const MAX_ACCOUNTS = 64;
type AccountWords = Record<string, string[]>;
type AddResult = "added" | "invalid" | "duplicate" | "limit";

function validAccount(id: string) {
  return /^[a-zA-Z0-9_:@.-]{1,128}$/.test(id);
}

export function normalizeHiddenWordsText(value: string) {
  return value.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function parseTerm(raw: unknown) {
  if (typeof raw !== "string" || raw.length > MAX_HIDDEN_WORD_LENGTH) return null;
  const label = raw.trim().replace(/\s+/gu, " ");
  const normalized = normalizeHiddenWordsText(label);
  return normalized ? { label, normalized } : null;
}

export function makeHiddenWordsMatcher(terms: readonly string[]) {
  const needles = terms.slice(0, MAX_HIDDEN_WORDS).flatMap((term) => {
    const parsed = parseTerm(term);
    return parsed ? [" " + parsed.normalized + " "] : [];
  });
  return (value: { title?: string | null; content?: string | null }) => {
    if (!needles.length) return false;
    // Check fields separately; a phrase must not start in a title and end in the body.
    return [value.title, value.content].some((field) => {
      if (typeof field !== "string" || !field) return false;
      const normalized = " " + normalizeHiddenWordsText(field) + " ";
      return needles.some((needle) => normalized.includes(needle));
    });
  };
}

export function hiddenWordsFor(byAccount: AccountWords, userId?: string): readonly string[] {
  return userId && Object.prototype.hasOwnProperty.call(byAccount, userId)
    ? byAccount[userId] : EMPTY_HIDDEN_WORDS;
}

function recoverAccounts(raw: unknown): AccountWords {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const accounts = Object.entries(raw).filter(([id, words]) => validAccount(id) && Array.isArray(words)).slice(-MAX_ACCOUNTS);
  return Object.fromEntries(accounts.map(([id, words]) => {
    const seen = new Set<string>();
    const labels: string[] = [];
    for (const value of (words as unknown[]).slice(0, MAX_HIDDEN_WORDS)) {
      const term = parseTerm(value);
      if (!term || seen.has(term.normalized)) continue;
      seen.add(term.normalized);
      labels.push(term.label);
    }
    return [id, labels];
  }));
}

type HiddenWordsState = {
  byAccount: AccountWords;
  add: (userId: string, word: string) => AddResult;
  remove: (userId: string, word: string) => void;
};

export const useHiddenWords = create<HiddenWordsState>()(
  persist(
    (set, get) => ({
      byAccount: {},
      add: (userId, word) => {
        const term = parseTerm(word);
        if (!term || !validAccount(userId)) return "invalid";
        const { byAccount } = get();
        const previous = hiddenWordsFor(byAccount, userId);
        if (previous.some((item) => normalizeHiddenWordsText(item) === term.normalized)) return "duplicate";
        if (previous.length >= MAX_HIDDEN_WORDS) return "limit";
        const rest = Object.entries(byAccount).filter(([id]) => id !== userId).slice(-(MAX_ACCOUNTS - 1));
        set({ byAccount: { ...Object.fromEntries(rest), [userId]: [...previous, term.label] } });
        return "added";
      },
      remove: (userId, word) => set(({ byAccount }) => {
        const previous = hiddenWordsFor(byAccount, userId);
        if (!previous.includes(word)) return { byAccount };
        const next = { ...byAccount, [userId]: previous.filter((item) => item !== word) };
        if (!next[userId].length) delete next[userId];
        return { byAccount: next };
      }),
    }),
    {
      name: "nullysh-hidden-words",
      partialize: ({ byAccount }) => ({ byAccount }),
      merge: (persisted, current) => ({
        ...current,
        byAccount: recoverAccounts((persisted as { byAccount?: unknown } | undefined)?.byAccount),
      }),
      storage: createJSONStorage(() => ({
        getItem: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
        setItem: (key, value) => { try { localStorage.setItem(key, value); } catch { /* This session still works. */ } },
        removeItem: (key) => { try { localStorage.removeItem(key); } catch { /* This session still works. */ } },
      })),
    },
  ),
);
