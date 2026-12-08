"use client";

import { CommentQuoteCard } from "@/components/comment-quote-card";
import type { CommentQuote } from "@/lib/comment-quote";
import { ComposerTool } from "@/components/ui/composer-tool";
import { EmojiPicker } from "@/components/emoji-picker";
import { ImageCropEditor } from "@/components/image-crop-editor";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import type { DraftSource } from "@/lib/post-island";
import { usePostComposer } from "@/hooks/use-post-composer";
import { cn } from "@/lib/utils";
import { Crop as CropIcon, MagnifyingGlass, SpinnerGap, X } from "@phosphor-icons/react";
import { useAuth } from "@/hooks/use-auth";
import { useComposerDialogFocus } from "@/hooks/use-composer-dialog-focus";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

const PLACEHOLDERS = [
  "No que você está pensando?",
  "Como está o seu dia?",
  "O que rolou na sua rotina hoje?",
  "Compartilha um momento…",
  "Qual foi a melhor parte do seu dia?",
];

type Props = {
  open: boolean;
  source?: DraftSource;
  requestedQuote?: CommentQuote | null;
  onClose: () => void;
  /** Chamado após publicar com sucesso */
  onPublished?: () => void;
};

/**
 * Modal profissional de nova postagem (aberto pelo FAB +).
 * Não depende da página do feed — funciona em qualquer rota /app.
 */
export function ComposePostModal({ open, source = "modal", requestedQuote, onClose, onPublished }: Props) {
  const { user } = useAuth();
  const reduce = useReducedMotion();
  const dialogRef = useRef<HTMLDivElement>(null);
  const {
    vipPlan, maxChars, draftReady, content, setContent, imageUrl, gifUrl, gifPreview, cropSource, cropOpen,
    showEmoji, setShowEmoji, showGif, setShowGif,
    gifQ, setGifQ, gifs, gifLoading,
    quotedComment, setQuotedComment,
    error, publishing, textareaRef, fileRef, emojiPanelRef, emojiBtnRef, gifPanelRef, gifBtnRef,
    insertAtCursor, clearImage, clearGif, onPickImage, onComposerPaste,
    handleCropConfirm, handleCropCancel, reopenCrop, pickGif, canPost, onSubmit,
  } = usePostComposer({
    source, requestedQuote, user, open,
    presentation: "modal",
    onPublished: () => {
      onPublished?.();
      onClose();
    },
  });
  const isVip = Boolean(user?.isVip);
  const placeholder = PLACEHOLDERS[(user?.id.charCodeAt(0) || 0) % PLACEHOLDERS.length];

  function handleClose() {
    if (publishing) return;
    if (cropOpen) handleCropCancel();
    else onClose();
  }

  useComposerDialogFocus({
    open, hasNestedDialog: cropOpen, containerRef: dialogRef,
    initialFocusRef: textareaRef, ready: draftReady, onEscape: handleClose,
  });

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [open]);

  return (
    <>
      <AnimatePresence>
        {open && (
          <div
            className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4"
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="compose-modal-title"
          >
            {/* Backdrop com profundidade */}
            <motion.button
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 bg-black/50 backdrop-blur-[3px]"
              onClick={handleClose}
            />

            <motion.div
              initial={
                reduce
                  ? { opacity: 0 }
                  : { opacity: 0, y: 28, scale: 0.97 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={
                reduce
                  ? { opacity: 0 }
                  : { opacity: 0, y: 16, scale: 0.98, transition: { duration: 0.15, ease: "easeIn" } }
              }
              transition={{ duration: 0.22, ease: "easeOut" }}
              className={cn(
                "pointer-events-auto relative z-10 flex w-full max-w-lg flex-col",
                "max-h-[min(92dvh,720px)] overflow-hidden",
                "rounded-t-3xl border-2 border-[#1f1f1f] bg-white sm:rounded-3xl",
                "shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_24px_64px_-12px_rgb(0_0_0/0.45),0_8px_24px_-8px_rgb(0_0_0/0.2)]",
                "dark:border-zinc-100 dark:bg-[#141414]"
              )}
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b forum-hairline px-5 py-4">
              <div>
                <h2 id="compose-modal-title" className="font-display text-lg font-semibold text-[#1f1f1f] dark:text-zinc-50">
                  {source === "quote" ? (quotedComment && !quotedComment.commentId ? "Repostar com comentário" : "Nova discussão") : "Postando sobre.."}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className={cn(
                  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                  "border-2 border-[#1f1f1f] bg-white text-[#1f1f1f]",
                  "shadow-[0_2px_8px_-2px_rgb(0_0_0/0.2)]",
                  "transition hover:bg-neutral-50 active:scale-95",
                  "dark:border-zinc-100 dark:bg-zinc-900 dark:text-zinc-100"
                )}
                aria-label="Fechar"
              >
                <X size={16} weight="bold" />
              </button>
            </div>

            {/* Body */}
            <form
              onSubmit={onSubmit}
              inert={!draftReady || publishing}
              aria-busy={publishing}
              onPaste={onComposerPaste}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                <div className="flex gap-3">
                  <Avatar
                    name={user?.name || "U"}
                    src={user?.avatarUrl}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#1f1f1f] dark:text-zinc-100">
                      {user?.name || "Você"}
                    </p>
                    <div className="composer-field relative mt-1">
                      <textarea
                        aria-label="Escreva sua postagem"
                        ref={textareaRef}
                        value={content}
                        onChange={(e) => setContent(e.target.value)}
                        placeholder={placeholder}
                        rows={3}
                        className={cn(
                          "composer-input w-full resize-none border-0 bg-transparent",
                          "text-[16px] leading-relaxed text-[#0f1419]",
                          "placeholder:text-neutral-400",
                          "dark:text-zinc-100 dark:placeholder:text-zinc-500",
                          "min-h-[88px]"
                        )}
                      />
                    </div>
                  </div>
                </div>

                  {quotedComment && (
                    <CommentQuoteCard key={quotedComment.postId + ":" + quotedComment.commentId} quote={quotedComment} onRemove={() => setQuotedComment(null)} />
                  )}
                  {imageUrl && !gifUrl && (
                    <div
                      className={cn(
                        "relative mt-3 overflow-hidden rounded-2xl",
                        "border-2 border-[#1f1f1f]/15 bg-neutral-100",
                        "shadow-[inset_0_1px_0_rgb(255_255_255/0.6),0_4px_16px_-6px_rgb(0_0_0/0.15)]",
                        "dark:border-zinc-600 dark:bg-zinc-900"
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imageUrl}
                        alt="Prévia"
                        className="max-h-[min(280px,40vh)] w-full object-contain"
                      />
                      <div className="absolute right-2 top-2 z-10 flex gap-1.5">
                        <button
                          type="button"
                          onClick={reopenCrop}
                          className="inline-flex h-8 items-center gap-1 rounded-full border border-white/20 bg-black/75 px-2.5 text-[11px] font-semibold text-white shadow-md backdrop-blur-sm"
                        >
                          <CropIcon size={14} weight="bold" />
                          Ajustar
                        </button>
                        <button
                          type="button"
                          onClick={clearImage}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/75 text-white shadow-md backdrop-blur-sm"
                          aria-label="Remover imagem"
                        >
                          <X size={16} weight="bold" />
                        </button>
                      </div>
                    </div>
                  )}

                  {gifUrl && (
                    <div className="relative mt-3 inline-flex max-w-[min(100%,280px)]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={gifPreview || gifUrl}
                        alt="GIF selecionado"
                        className="max-h-52 max-w-full rounded-2xl object-cover ring-1 ring-black/5 dark:ring-white/10"
                      />
                      <button
                        type="button"
                        onClick={clearGif}
                        className="absolute right-2 top-2 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-sm transition hover:bg-black"
                        aria-label="Remover GIF"
                      >
                        <X size={16} weight="bold" />
                      </button>
                    </div>
                  )}


                  {/* Painéis no fluxo do body (para baixo) — evita recorte do overflow do modal */}
                  {showEmoji && (
                    <div className="mt-3">
                      <EmojiPicker
                        open={showEmoji}
                        onClose={() => setShowEmoji(false)}
                        onPickUnicode={(emoji) => {
                          insertAtCursor(emoji);
                        }}
                        onPickCustom={(shortcode) => {
                          insertAtCursor(shortcode);
                        }}
                        isVip={!!isVip}
                        userId={user?.id}
                        userName={user?.name}
                        isAdmin={user?.role === "admin"}
                        panelRef={emojiPanelRef}
                        variant="inline"
                      />
                    </div>
                  )}

                  {showGif && (
                    <div
                      ref={gifPanelRef}
                      className="mt-3 overflow-hidden rounded-2xl border border-neutral-200 bg-white p-3 shadow-[0_8px_24px_-12px_rgb(0_0_0/0.2)] dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <div className="mb-2 flex items-center gap-2">
                        <div className="relative min-w-0 flex-1">
                          <MagnifyingGlass
                            size={14}
                            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400"
                          />
                          <span className="field-control rounded-[var(--radius-lg)]">
                            <input
                              value={gifQ}
                              onChange={(e) => setGifQ(e.target.value)}
                              placeholder="Buscar GIF…"
                              className="h-9 w-full rounded-lg border border-neutral-200 bg-neutral-50 py-2 pl-8 pr-3 text-[13px] dark:border-zinc-700 dark:bg-zinc-800"
                              autoFocus
                            />
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowGif(false)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-100 dark:hover:bg-zinc-800"
                          aria-label="Fechar GIFs"
                        >
                          <X size={16} weight="bold" />
                        </button>
                      </div>
                      {gifLoading ? (
                        <p className="flex items-center justify-center gap-2 py-8 text-[12px] text-neutral-400">
                          <SpinnerGap size={16} className="animate-spin" />
                          Buscando GIFs…
                        </p>
                      ) : gifs.length === 0 ? (
                        <p className="py-6 text-center text-[12px] text-neutral-400">
                          Nenhum GIF encontrado. Tente outro termo.
                        </p>
                      ) : (
                        <div className="grid max-h-52 grid-cols-3 gap-1.5 overflow-y-auto thin-scroll sm:grid-cols-4">
                          {gifs.map((g) => (
                            <button
                              key={g.id}
                              type="button"
                              title={g.title}
                              onClick={() => pickGif(g)}
                              className="relative aspect-square overflow-hidden rounded-lg bg-neutral-100 ring-1 ring-black/5 transition hover:ring-2 hover:ring-sky-400/50 dark:bg-zinc-800"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={g.previewUrl}
                                alt=""
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}


                  {error && (
                    <p role="alert" className="mt-2 text-xs font-medium text-red-600">
                      {error}
                    </p>
                  )}
                </div>

                {/* Toolbar + publish — sticky footer com profundidade */}
                <div
                  className={cn(
                    "relative border-t forum-hairline bg-white px-4 py-3",
                    "shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.12)]",
                    "dark:border-zinc-700 dark:bg-[#141414]"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="relative flex items-center gap-0.5">
                      <input
                        ref={fileRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          onPickImage(e.target.files?.[0] ?? null)
                        }
                      />
                      <ComposerTool
                        glyph="photo"
                        selected={!!imageUrl}
                        onClick={() => {
                          setShowEmoji(false);
                          setShowGif(false);
                          fileRef.current?.click();
                        }}
                        title="Imagem (ou Ctrl+V)"
                        aria-label="Adicionar imagem. No desktop, cole com Ctrl+V."
                      />
                      <ComposerTool
                        glyph="emoji"
                        selected={showEmoji}
                        ref={emojiBtnRef}
                        onClick={() => {
                          setShowGif(false);
                          setShowEmoji((v) => !v);
                        }}
                        title="Emoji"
                        aria-label="Emoji"
                        aria-expanded={showEmoji}
                      />
                      <ComposerTool
                        glyph="gif"
                        selected={showGif || !!gifUrl}
                        ref={gifBtnRef}
                        onClick={() => {
                          setShowEmoji(false);
                          setShowGif((v) => !v);
                        }}
                        title="GIF"
                        aria-label="Adicionar GIF"
                        aria-expanded={showGif}
                      />

                    </div>

                    <div className="flex items-center gap-3">
                      {content.length > 0 && (
                        <span
                          className={cn(
                            "text-xs tabular-nums",
                            content.length > maxChars * 0.9
                              ? "font-semibold text-amber-600"
                              : "text-neutral-400"
                          )}
                          title={
                            vipPlan
                              ? "Limite VIP: 1.000 caracteres"
                              : "Limite free: 200 · VIP: 1.000"
                          }
                        >
                          {content.length}/{maxChars}
                        </span>
                      )}
                      <Button
                        type="submit"
                        disabled={!canPost}
                        className={cn(
                          "min-w-[7.5rem] shadow-[0_4px_14px_-4px_rgb(0_0_0/0.45)]",
                          "border-2 border-[#1f1f1f]"
                        )}
                      >
                        {publishing ? "Publicando…" : "Publicar"}
                      </Button>
                    </div>
                  </div>
                </div>
              </form>
            </motion.div>
              {cropSource && (
                <ImageCropEditor
                  open={cropOpen}
                  imageSrc={cropSource}
                  kind="post"
                  onCancel={handleCropCancel}
                  onConfirm={handleCropConfirm}
                />
              )}
          </div>
        )}
      </AnimatePresence>

    </>
  );
}
