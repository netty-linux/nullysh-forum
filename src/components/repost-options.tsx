"use client";

import { Quotes, Repeat } from "@phosphor-icons/react";
import { motion, useReducedMotion } from "motion/react";
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import styles from "./repost-options.module.css";

type Props = {
  reposted: boolean;
  count: number;
  disabled: boolean;
  canQuote: boolean;
  onRepost: () => void;
  onQuote: () => void;
  className?: string;
};

export function RepostOptions({ reposted, count, disabled, canQuote, onRepost, onQuote, className }: Props) {
  const id = useId();
  const reduce = useReducedMotion();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const focusLast = useRef(false);
  const [open, setOpen] = useState(false);
  const visible = open && canQuote && !disabled;
  const simpleLabel = reposted ? "Desfazer repost" : "Repostar";

  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus) trigger.current?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    if (!visible) return;
    const panel = menu.current;
    const button = trigger.current;
    if (!panel || !button) return;
    function arrange() {
      if (!panel || !button) return;
      const anchor = button.getBoundingClientRect();
      const gap = 8;
      const w = panel.offsetWidth;
      const h = panel.offsetHeight;
      panel.style.left = Math.max(gap, Math.min(anchor.left, window.innerWidth - w - gap)) + "px";
      panel.style.top = Math.max(gap, Math.min(anchor.top - h - gap < gap ? anchor.bottom + gap : anchor.top - h - gap, window.innerHeight - h - gap)) + "px";
      panel.style.visibility = "visible";
    }
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !panel.contains(event.target) && !button.contains(event.target)) setOpen(false);
    };
    let frame = 0;
    const onMove = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; arrange(); });
    };
    arrange();
    const items = panel.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
    (focusLast.current ? items[items.length - 1] : items[0])?.focus({ preventScroll: true });
    document.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("resize", onMove, { passive: true });
    window.addEventListener("scroll", onMove, { passive: true, capture: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [visible]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === "Tab") {
      close();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    if (!items.length) return;
    event.preventDefault();
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
      : event.key === "ArrowDown" ? (i + 1) % items.length : (i + items.length - 1) % items.length;
    items[next]?.focus({ preventScroll: true });
  }

  return (
    <>
      <motion.button type="button" ref={trigger} disabled={disabled} className={className}
        aria-label={canQuote && reposted ? "Opções de repost" : simpleLabel}
        aria-pressed={reposted} aria-haspopup={canQuote ? "menu" : undefined}
        aria-expanded={canQuote ? visible : undefined} aria-controls={visible ? id : undefined}
        transition={{ duration: 0.12, ease: "easeOut" }}
        whileTap={disabled || reduce ? undefined : { scale: 0.94 }}
        onClick={() => {
          if (!canQuote) { onRepost(); return; }
          focusLast.current = false;
          setOpen(!visible);
        }}
        onKeyDown={(event) => {
          if (!canQuote || visible || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
          event.preventDefault();
          focusLast.current = event.key === "ArrowUp";
          setOpen(true);
        }}>
        <Repeat size={18} weight={reposted ? "bold" : "regular"} aria-hidden />
        {count > 0 && <span className="tabular-nums">{count}</span>}
      </motion.button>
      {visible && createPortal(
        <div ref={menu} id={id} role="menu" aria-label="Ações de repost" className={styles.menu} onKeyDown={onKeyDown}>
          <button type="button" role="menuitem" tabIndex={-1}
            onClick={() => { close(); onRepost(); }}>
            <Repeat size={17} aria-hidden /> {simpleLabel}
          </button>
          <button type="button" role="menuitem" tabIndex={-1}
            onClick={() => { close(); onQuote(); }}>
            <Quotes size={17} aria-hidden /> Repostar com comentário
          </button>
        </div>,
        document.body,
      )}
    </>
  );
}
