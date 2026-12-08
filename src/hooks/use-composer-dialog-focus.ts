"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

const FOCUSABLE = "a[href], button, input, select, textarea, [tabindex], [contenteditable=true]";

function available(element: HTMLElement) {
  return element.isConnected && !element.matches(":disabled") &&
    !element.closest("[inert], [aria-hidden=true]") && element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility === "visible";
}

function tabbable(scope: HTMLElement) {
  return Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE))
    .filter((element) => element.tabIndex >= 0 && available(element));
}

type Options = {
  open: boolean;
  hasNestedDialog: boolean;
  containerRef: RefObject<HTMLDivElement | null>;
  initialFocusRef: RefObject<HTMLTextAreaElement | null>;
  ready: boolean;
  onEscape: () => void;
};

export function useComposerDialogFocus({ open, hasNestedDialog, containerRef, initialFocusRef, ready, onEscape }: Options) {
  const nestedFrom = useRef<HTMLElement | null>(null);
  const priorNested = useRef(false);
  const focusedInitialInput = useRef(false);
  const escape = useRef(onEscape);
  useLayoutEffect(() => { escape.current = onEscape; }, [onEscape]);

  useLayoutEffect(() => {
    if (!open) return;
    const root = containerRef.current;
    if (!root) return;
    const active = document.activeElement;
    const origin = active instanceof HTMLElement && !root.contains(active) ? active : null;
    const dockTrigger = document.querySelector<HTMLElement>('[aria-label="Nova postagem"]');
    focusedInitialInput.current = false;
    root.focus({ preventScroll: true });
    priorNested.current = false;
    nestedFrom.current = null;
    return () => {
      queueMicrotask(() => {
        // Don't steal focus if this dialog has already reopened.
        if (containerRef.current !== root && containerRef.current) return;
        if (document.activeElement instanceof HTMLElement &&
            document.activeElement !== document.body &&
            !root.contains(document.activeElement)) return;
        const target = origin && available(origin) && origin !== document.body ? origin : dockTrigger;
        if (target && available(target)) target.focus({ preventScroll: true });
      });
    };
  }, [open, containerRef, initialFocusRef]);

  useLayoutEffect(() => {
    if (!open) return;
    const root = containerRef.current;
    if (!root) return;
    const child = hasNestedDialog
      ? root.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]')
      : null;
    let retryFrame = 0;
    if (child && !child.contains(document.activeElement)) {
      const active = document.activeElement;
      nestedFrom.current = active instanceof HTMLElement && root.contains(active) ? active : null;
      (tabbable(child)[0] ?? root).focus({ preventScroll: true });
    } else if (!child) {
      const previous = priorNested.current ? nestedFrom.current : null;
      const initial = ready ? initialFocusRef.current : null;
      if (previous && available(previous)) previous.focus({ preventScroll: true });
      else if (initial && !focusedInitialInput.current) {
        const focusInitial = () => {
          if (!root.isConnected || !available(initial)) return;
          initial.focus({ preventScroll: true });
          focusedInitialInput.current = document.activeElement === initial;
        };
        focusInitial();
        if (!focusedInitialInput.current) retryFrame = requestAnimationFrame(focusInitial);
      }
    }
    priorNested.current = !!child;
    return () => cancelAnimationFrame(retryFrame);
  }, [open, hasNestedDialog, ready, containerRef, initialFocusRef]);

  useEffect(() => {
    if (!open) return;
    const root = containerRef.current;
    if (!root) return;
    const scope = () => root.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]') ?? root;
    const onFocus = (event: FocusEvent) => {
      const activeScope = scope();
      if (!(event.target instanceof Node) || activeScope.contains(event.target)) return;
      const target = tabbable(activeScope)[0];
      if (target) target.focus({ preventScroll: true });
      else if (activeScope === root) root.focus({ preventScroll: true });
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        escape.current();
        return;
      }
      if (event.key !== "Tab") return;
      const activeScope = scope();
      const items = tabbable(activeScope);
      const index = items.indexOf(document.activeElement as HTMLElement);
      if (items.length === 0 || index === -1 || (event.shiftKey ? index === 0 : index === items.length - 1)) {
        event.preventDefault();
        const next = event.shiftKey ? items.at(-1) : items[0];
        (next ?? root).focus({ preventScroll: true });
      }
    };
    document.addEventListener("focusin", onFocus);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, containerRef]);
}
