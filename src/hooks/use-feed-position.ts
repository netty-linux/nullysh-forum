"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";

type Snapshot = { anchor: string | null; top: number; y: number; limit: number };
const positions = new Map<string, Snapshot>();

const positionKey = (scope: string) => "nullysh:feed-position:v1:" + scope;

export function getFeedPosition(scope: string): Snapshot | undefined {
  const cached = positions.get(scope);
  if (cached) return cached;
  try {
    const raw = window.sessionStorage.getItem(positionKey(scope));
    if (!raw) return;
    const data = JSON.parse(raw) as Snapshot;
    if ((typeof data.anchor === "string" || data.anchor === null) &&
      Number.isFinite(data.top) && Number.isFinite(data.y) &&
      Number.isInteger(data.limit) && data.limit >= 20 && data.limit <= 2000) return data;
  } catch { /* Keep in-memory restoration when browser storage is restricted. */ }
}

function persistPosition(scope: string) {
  const snapshot = positions.get(scope);
  if (!snapshot) return;
  try { window.sessionStorage.setItem(positionKey(scope), JSON.stringify(snapshot)); }
  catch { /* A hard navigation can fall back to standard browser behavior. */ }
}

const COLUMN_TOP = 64;

function getAnchor(cards: HTMLCollection): Element | null {
  // Cards are a single, ordered column. Reading a handful of rectangles is
  // cheaper than walking all loaded pages every time the user scrolls.
  let low = 0, high = cards.length - 1, first = -1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    const card = cards.item(mid);
    if (!card) break;
    if (card.getBoundingClientRect().bottom > COLUMN_TOP) {
      first = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }
  const candidate = cards.item(first);
  return candidate && candidate.getBoundingClientRect().top < window.innerHeight
    ? candidate : null;
}

function keepPosition(scope: string, snapshot: Snapshot) {
  positions.delete(scope);
  positions.set(scope, snapshot);
  if (positions.size > 24) {
    const first = positions.keys().next().value;
    if (first !== undefined) positions.delete(first);
  }
}

export function useFeedPosition(
  list: RefObject<HTMLDivElement | null>,
  scope: string,
  limit: number,
  visibleCount: number,
  enabled: boolean,
  canFallBack: boolean,
) {
  const [saved] = useState(() => enabled ? getFeedPosition(scope) : undefined);
  const awaiting = useRef(Boolean(saved));

  useLayoutEffect(() => {
    if (!enabled) return;
    const container = list.current;
    if (!container) return;

    let pendingFrame = 0;
    let restoreFrame = 0;
    const snapshot = saved;
    const anchor = snapshot?.anchor ? document.getElementById(snapshot.anchor) : null;
    const hasAnchor = Boolean(anchor && container.contains(anchor));
    const shouldRestore = awaiting.current && snapshot && (hasAnchor || canFallBack);
    if (shouldRestore) {
      const restore = () => {
        if (hasAnchor && anchor?.isConnected) {
          const delta = anchor.getBoundingClientRect().top - snapshot.top;
          if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "instant" });
        } else {
          window.scrollTo({ top: snapshot.y, behavior: "instant" });
        }
      };
      restore();
      // Next and browser history also perform a scroll adjustment while
      // committing navigation. Correct against the real anchor on next frame.
      restoreFrame = requestAnimationFrame(() => {
        awaiting.current = false;
        restore();
      });
    }

    const capture = () => {
      if (awaiting.current || !container.isConnected || location.pathname !== "/app") return;
      const card = getAnchor(container.children);
      keepPosition(scope, {
        anchor: card?.id ?? null,
        top: card?.getBoundingClientRect().top ?? 0,
        y: window.scrollY,
        limit,
      });
    };
    const queueCapture = () => {
      if (pendingFrame) return;
      pendingFrame = requestAnimationFrame(() => {
        pendingFrame = 0;
        capture();
      });
    };
    const saveForReturn = () => {
      capture();
      persistPosition(scope);
    };
    const beforeNavigation = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("a[href]")) saveForReturn();
    };;
    window.addEventListener("scroll", queueCapture, { passive: true });
    window.addEventListener("pagehide", saveForReturn);
    document.addEventListener("click", beforeNavigation, true);
    return () => {
      saveForReturn();
      cancelAnimationFrame(pendingFrame);
      cancelAnimationFrame(restoreFrame);
      window.removeEventListener("scroll", queueCapture);
      window.removeEventListener("pagehide", saveForReturn);
      document.removeEventListener("click", beforeNavigation, true);
    };
  }, [list, scope, limit, visibleCount, enabled, canFallBack, saved]);
}
