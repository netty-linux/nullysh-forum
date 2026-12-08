"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { normalizeCommentQuote, type CommentQuote } from "@/lib/comment-quote";
import { useForumStore } from "@/lib/forum-store";
import { fetchTrendingGifs, pickGifPostUrl, searchGifs, type GifItem } from "@/lib/giphy";
import { fileToObjectUrl, getImageFileFromClipboard, revokeObjectUrl } from "@/lib/image";
import { publishWithIsland, useComposerDraft, type DraftSource, type PostDraft } from "@/lib/post-island";
import { maxPostChars } from "@/lib/post-limits";
import { consumeRateLimit } from "@/lib/rate-limit";
import type { UserPublic } from "@/lib/types";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

type Options = {
  source: DraftSource;
  presentation?: DraftSource;
  requestedQuote?: CommentQuote | null;
  user: UserPublic | null;
  open?: boolean;
  onPublished?: () => void;
};

export function usePostComposer({ source, presentation = source, requestedQuote, user, open = true, onPublished }: Options) {
  const createPost = useForumStore((s) => s.createPost);
  const vipPlan = Boolean(user?.isVip || user?.role === "admin" || user?.role === "vip");
  const maxChars = maxPostChars(vipPlan);
  const [content, setContent] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [gifUrl, setGifUrl] = useState<string | null>(null);
  const [gifPreview, setGifPreview] = useState<string | null>(null);
  const [quotedComment, setQuotedComment] = useState<CommentQuote | null>(null);
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showGif, setShowGif] = useState(false);
  const [gifQ, setGifQ] = useState("");
  const [gifs, setGifs] = useState<GifItem[]>([]);
  const [gifLoading, setGifLoading] = useState(false);
  const [error, setError] = useState("");
  const [publishing, setPublishing] = useState(false);
  const publishingRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const emojiPanelRef = useRef<HTMLDivElement>(null);
  const emojiBtnRef = useRef<HTMLButtonElement>(null);
  const gifPanelRef = useRef<HTMLDivElement>(null);
  const gifBtnRef = useRef<HTMLButtonElement>(null);
  // Committed and candidate sources are kept separate: canceling a replacement preserves the old preview.
  const appliedSource = useRef<string | null>(null);
  const candidateSource = useRef<string | null>(null);

  const draft = useMemo(() => ({ content, imageUrl, gifUrl, gifPreview, quotedComment }), [content, imageUrl, gifUrl, gifPreview, quotedComment]);
  const restoreDraft = useCallback((value: PostDraft) => {
    revokeObjectUrl(appliedSource.current);
    revokeObjectUrl(candidateSource.current);
    appliedSource.current = null;
    candidateSource.current = null;
    setCropOpen(false);
    setCropSource(null);
    setContent(value.content);
    setImageUrl(value.imageUrl);
    setGifUrl(value.gifUrl);
    setGifPreview(value.gifPreview);
    setQuotedComment(source === "quote" ? normalizeCommentQuote(requestedQuote ?? value.quotedComment) : null);
  }, [requestedQuote, source]);
  const draftReady = useComposerDraft(user?.id, source, draft, restoreDraft);

  useEffect(() => () => {
    revokeObjectUrl(appliedSource.current);
    revokeObjectUrl(candidateSource.current);
  }, []);

  useEffect(() => {
    if (!open) return;
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, presentation === "modal" ? 88 : 52), 220)}px`;
  }, [content, open, presentation]);

  useEffect(() => {
    if (!open || (!showEmoji && !showGif)) return;
    function onDoc(event: MouseEvent) {
      const target = event.target as Node;
      if (showEmoji && emojiPanelRef.current && !emojiPanelRef.current.contains(target) && !emojiBtnRef.current?.contains(target)) setShowEmoji(false);
      if (showGif && gifPanelRef.current && !gifPanelRef.current.contains(target) && !gifBtnRef.current?.contains(target)) setShowGif(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open, showEmoji, showGif]);

  useEffect(() => {
    if (!open || !showGif) return;
    let cancelled = false;
    const query = gifQ.trim();
    const timer = window.setTimeout(async () => {
      setGifLoading(true);
      try {
        const options = query ? await searchGifs(query, 24) : await fetchTrendingGifs(24);
        if (!cancelled) setGifs(options);
      } catch {
        if (!cancelled) setGifs([]);
      } finally {
        if (!cancelled) setGifLoading(false);
      }
    }, query ? 350 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, showGif, gifQ]);

  const insertAtCursor = useCallback((chunk: string) => {
    const el = textareaRef.current;
    if (!el) {
      setContent((value) => (value + chunk).slice(0, maxChars));
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = (content.slice(0, start) + chunk + content.slice(end)).slice(0, maxChars);
    setContent(next);
    requestAnimationFrame(() => {
      if (!el.isConnected) return;
      el.focus({ preventScroll: true });
      const pos = Math.min(start + chunk.length, next.length);
      el.setSelectionRange(pos, pos);
    });
  }, [content, maxChars]);

  // Do not silently truncate a restored VIP draft after a downgrade; let the author shorten it.
  function clearGif() {
    setGifUrl(null);
    setGifPreview(null);
  }

  function clearImage() {
    revokeObjectUrl(appliedSource.current);
    revokeObjectUrl(candidateSource.current);
    appliedSource.current = null;
    candidateSource.current = null;
    setCropSource(null);
    setCropOpen(false);
    setImageUrl(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  function onPickImage(file: File | null) {
    if (!file) return;
    setError("");
    if (!file.type.startsWith("image/")) {
      setError("Envie uma imagem (JPG, PNG ou WebP).");
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("A imagem deve ter no máximo 4 MB.");
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    revokeObjectUrl(candidateSource.current);
    const url = fileToObjectUrl(file);
    candidateSource.current = url;
    setCropSource(url);
    setCropOpen(true);
    setShowEmoji(false);
    setShowGif(false);
  }

  function onComposerPaste(event: ClipboardEvent) {
    const file = getImageFileFromClipboard(event.clipboardData);
    if (!file) return;
    event.preventDefault();
    onPickImage(file);
  }

  function handleCropConfirm(dataUrl: string) {
    const nextSource = candidateSource.current;
    if (nextSource) {
      revokeObjectUrl(appliedSource.current);
      appliedSource.current = nextSource;
      candidateSource.current = null;
    }
    setImageUrl(dataUrl);
    clearGif();
    setCropSource(null);
    setCropOpen(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  function handleCropCancel() {
    revokeObjectUrl(candidateSource.current);
    candidateSource.current = null;
    setCropSource(null);
    setCropOpen(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  function reopenCrop() {
    const url = appliedSource.current ?? imageUrl;
    if (!url) return;
    setCropSource(url);
    setCropOpen(true);
  }

  function pickGif(item: GifItem) {
    const url = pickGifPostUrl(item);
    clearImage();
    setGifUrl(url);
    setGifPreview(item.previewUrl || url);
    setShowGif(false);
    setShowEmoji(false);
    setError("");
  }

  const hasContent = Boolean(content.trim() || imageUrl || gifUrl || quotedComment?.commentId);
  const canPost = Boolean(user && draftReady && !publishing && hasContent && content.length <= maxChars);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!user || !draftReady || publishingRef.current || !hasContent) return;
    if (content.length > maxChars) {
      setError(`Máximo de ${maxChars.toLocaleString("pt-BR")} caracteres para o seu perfil.`);
      return;
    }
    const limit = consumeRateLimit(user.id, "post", { isVip: Boolean(user.isVip || user.role === "vip"), isAdmin: user.role === "admin" });
    if (!limit.ok) {
      setError(limit.error);
      return;
    }

    publishingRef.current = true;
    setPublishing(true);
    setError("");
    try {
      await publishWithIsland(createPost, {
        authorId: user.id,
        authorName: user.name,
        authorAvatar: user.avatar,
        authorAvatarUrl: user.avatarUrl,
        content: content.trim() || " ",
        imageUrl: gifUrl ? null : imageUrl,
        gifUrl,
        quotedComment,
        type: "discussion",
      }, source, draft);
      setContent("");
      setQuotedComment(null);
      clearImage();
      clearGif();
      setShowEmoji(false);
      setShowGif(false);
      setGifQ("");
      setGifs([]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível publicar. Tente de novo.");
      return;
    } finally {
      publishingRef.current = false;
      setPublishing(false);
    }
    onPublished?.();
  }

  return {
    vipPlan, maxChars, draftReady, content, setContent, imageUrl, gifUrl, gifPreview, cropSource, cropOpen,
    showEmoji, setShowEmoji, showGif, setShowGif,
    gifQ, setGifQ, gifs, gifLoading,
    quotedComment, setQuotedComment,
    error, publishing, textareaRef, fileRef, emojiPanelRef, emojiBtnRef, gifPanelRef, gifBtnRef,
    insertAtCursor, clearImage, clearGif, onPickImage, onComposerPaste,
    handleCropConfirm, handleCropCancel, reopenCrop, pickGif, canPost, onSubmit,
  };
}
