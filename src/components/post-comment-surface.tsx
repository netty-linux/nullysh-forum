"use client";

import { X } from "@phosphor-icons/react";
import { useEffect, useId, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import styles from "./post-comment-surface.module.css";

const query = "(max-width: 639px)";
function subscribe(listener: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}
const getMobile = () => window.matchMedia(query).matches;
const getServerMobile = () => false;

export function PostCommentSurface({
  id, feedTrigger, onClose, children, composer,
}: {
  id: string;
  feedTrigger: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  children: ReactNode;
  composer: ReactNode;
}) {
  // Only subscribe while a thread is open, not once for every card in the feed.
  const mobile = useSyncExternalStore(subscribe, getMobile, getServerMobile);
  if (!mobile) {
    return <section id={id} aria-label="Comentários" className={styles.inline}>
      {children}
      {composer}
    </section>;
  }
  return <CommentDialog id={id} feedTrigger={feedTrigger} onClose={onClose} composer={composer}>
    {children}
  </CommentDialog>;
}

function CommentDialog({
  id, feedTrigger, onClose, children, composer,
}: {
  id: string;
  feedTrigger: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  children: ReactNode;
  composer: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const lastViewportHeight = useRef(0);

  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!panel?.isConnected) return;
    const button = feedTrigger.current;
    if (!panel.open) panel.showModal();
    title.current?.focus({ preventScroll: true });
    return () => {
      if (panel.open) panel.close();
      if (button?.isConnected) button.focus({ preventScroll: true });
    };
  }, [feedTrigger]);

  // iOS/Android browser chrome and virtual keyboards can shrink only the visual viewport.
  useEffect(() => {
    const panel = dialog.current;
    const viewport = window.visualViewport;
    if (!panel || !viewport) return;
    function syncViewport() {
      if (!panel || !viewport) return;
      const height = Math.round(viewport.height);
      if (height !== lastViewportHeight.current) {
        panel.style.setProperty("--thread-viewport", height + "px");
        lastViewportHeight.current = height;
      }
      panel.style.setProperty("--thread-bottom", Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + "px");
    }
    syncViewport();
    viewport.addEventListener("resize", syncViewport);
    viewport.addEventListener("scroll", syncViewport);
    return () => {
      viewport.removeEventListener("resize", syncViewport);
      viewport.removeEventListener("scroll", syncViewport);
    };
  }, []);

  return (
    <dialog
      id={id}
      ref={dialog}
      aria-labelledby={titleId}
      data-post-comment-sheet
      className={styles.sheet}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => {
        if (event.currentTarget === event.target) {
          const bounds = event.currentTarget.getBoundingClientRect();
          if (event.clientY < bounds.top || event.clientY > bounds.bottom ||
            event.clientX < bounds.left || event.clientX > bounds.right) onClose();
        }
      }}
    >
      <div className={styles.shell}>
        <header className={styles.header}>
          <h2 id={titleId} ref={title} tabIndex={-1}>Comentários</h2>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Fechar comentários">
            <X size={19} weight="bold" aria-hidden />
          </button>
        </header>
        <div className={styles.thread}>{children}</div>
        {composer && <div className={styles.composer}>{composer}</div>}
      </div>
    </dialog>
  );
}
