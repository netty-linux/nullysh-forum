"use client";

import { EyeSlash, Info, MinusCircle, SpeakerSlash, X } from "@phosphor-icons/react";
import { useEffect, useId, useRef } from "react";
import type { FeedRecommendation } from "@/lib/feed-recommendation";
import { useFeedPreferences } from "@/lib/feed-preferences";
import styles from "./feed-recommendation-menu.module.css";

type ActionsProps = {
  recommendation: FeedRecommendation;
  closeMenu: () => void;
  onExplain: () => void;
  itemClassName?: string;
};

export function FeedRecommendationActions({ recommendation, closeMenu, onExplain, itemClassName }: ActionsProps) {
  const { userId, postId, actorId, topic } = recommendation;
  return (
    <>
      <button type="button" role="menuitem" tabIndex={-1} aria-haspopup="dialog"
        className={itemClassName} onClick={onExplain}>
        <Info size={16} aria-hidden /> Por que apareceu?
      </button>
      <button type="button" role="menuitem" tabIndex={-1} className={itemClassName}
        onClick={() => {
          closeMenu();
          useFeedPreferences.getState().reduceRecommendation(userId, postId, actorId, topic?.key);
        }}>
        <MinusCircle size={16} aria-hidden /> Menos disso
      </button>
      {topic && (
        <button type="button" role="menuitem" tabIndex={-1} className={itemClassName}
          title={`Silenciar tema: ${topic.label}`}
          onClick={() => {
            closeMenu();
            useFeedPreferences.getState().muteTopic(userId, topic.key, topic.label);
          }}>
          <SpeakerSlash size={16} aria-hidden /> Silenciar tema
        </button>
      )}
      <button type="button" role="menuitem" tabIndex={-1} className={itemClassName}
        onClick={() => {
          closeMenu();
          useFeedPreferences.getState().hidePost(userId, postId);
        }}>
        <EyeSlash size={16} aria-hidden /> Não me interessa
      </button>
    </>
  );
}

export function FeedRecommendationExplanation({ recommendation, onClose }: {
  recommendation: FeedRecommendation;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const titleId = useId();
  const textId = useId();

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const origin = document.activeElement;
    if (!el.open) el.showModal();
    heading.current?.focus({ preventScroll: true });
    return () => {
      if (el.open) el.close();
      if (origin instanceof HTMLElement && origin.isConnected) origin.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId} aria-describedby={textId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className={styles.section}>
        <header className={styles.header}>
          <h2 id={titleId} ref={heading} tabIndex={-1}>Por que apareceu?</h2>
          <button type="button" aria-label="Fechar explicação" className={styles.close} onClick={onClose}>
            <X size={19} aria-hidden />
          </button>
        </header>
        <p id={textId}>{recommendation.reason}</p>
        {recommendation.topic && <p className={styles.topic}>Tema: {recommendation.topic.label}</p>}
        <p className={styles.hint}>Essas preferências só mudam o Para você. A aba Seguindo continua em ordem cronológica.</p>
      </div>
    </dialog>
  );
}
