"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

type PerAccount = Record<string, string[]>;
type MuteResult = "muted" | "already" | "limit" | "invalid";
const EMPTY: readonly string[] = [];
const ACCOUNT_LIMIT = 64;
export const MAX_MUTED_ACCOUNTS = 200;
const safeId = (value: unknown): value is string => typeof value === "string" &&
  /^[a-zA-Z0-9_:@.-]{1,128}$/.test(value);

export function mutedAccountsFor(byAccount: PerAccount, userId?: string): readonly string[] {
  return userId && Object.hasOwn(byAccount, userId) ? byAccount[userId] : EMPTY;
}

function restore(raw: unknown): PerAccount {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const entries = Object.entries(raw).filter(([id, targets]) => safeId(id) && Array.isArray(targets)).slice(-ACCOUNT_LIMIT);
  return Object.fromEntries(entries.map(([id, targets]) => [id,
    [...new Set((targets as unknown[]).slice(0, MAX_MUTED_ACCOUNTS).filter(
      (item): item is string => safeId(item) && id !== item,
    ))],
  ]));
}

type MutedAccountsState = {
  byAccount: PerAccount;
  mute: (userId: string, accountId: string) => MuteResult;
  unmute: (userId: string, accountId: string) => void;
};

export const useMutedAccounts = create<MutedAccountsState>()(
  persist((set, get) => ({
    byAccount: {},
    mute: (userId, accountId) => {
      if (!safeId(userId) || !safeId(accountId) || accountId === userId) return "invalid";
      const { byAccount } = get();
      const current = mutedAccountsFor(byAccount, userId);
      if (current.includes(accountId)) return "already";
      if (current.length >= MAX_MUTED_ACCOUNTS) return "limit";
      const rest = Object.entries(byAccount).filter(([id]) => id !== userId).slice(-(ACCOUNT_LIMIT - 1));
      set({ byAccount: { ...Object.fromEntries(rest), [userId]: [...current, accountId] } });
      return "muted";
    },
    unmute: (userId, accountId) => set(({ byAccount }) => {
      const current = mutedAccountsFor(byAccount, userId);
      if (!current.includes(accountId)) return { byAccount };
      const next = { ...byAccount, [userId]: current.filter((id) => id !== accountId) };
      if (!next[userId].length) delete next[userId];
      return { byAccount: next };
    }),
  }), {
    name: "nullysh-muted-accounts",
    partialize: ({ byAccount }) => ({ byAccount }),
    merge: (persisted, current) => ({
      ...current,
      byAccount: restore((persisted as { byAccount?: unknown } | undefined)?.byAccount),
    }),
    storage: createJSONStorage(() => ({
      getItem: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
      setItem: (key, value) => { try { localStorage.setItem(key, value); } catch { /* Session fallback. */ } },
      removeItem: (key) => { try { localStorage.removeItem(key); } catch { /* Session fallback. */ } },
    })),
  }),
);

