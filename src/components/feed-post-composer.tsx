"use client";

import { ComposerTool } from "@/components/ui/composer-tool";
import { EmojiPicker } from "@/components/emoji-picker";
import { ImageCropEditor } from "@/components/image-crop-editor";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { usePostComposer } from "@/hooks/use-post-composer";
import { cn } from "@/lib/utils";
import { Crop as CropIcon, MagnifyingGlass, SpinnerGap, X } from "@phosphor-icons/react";
import { FOCUS_FEED_DRAFT } from "@/lib/post-island";
import type { UserPublic } from "@/lib/types";
import { useSearchParams } from "next/navigation";
import { memo, useEffect } from "react";

const PLACEHOLDERS = [
  "No que você está pensando?",
  "Como está o seu dia?",
  "O que rolou na sua rotina hoje?",
  "Compartilha um momento do dia a dia…",
  "Qual foi a melhor parte do seu dia?",
  "Conta o que você está construindo agora…",
];

export const FeedPostComposer = memo(function FeedPostComposer({ user }: { user: UserPublic | null }) {
  const {
    vipPlan, maxChars, draftReady, content, setContent, imageUrl, gifUrl, gifPreview, cropSource, cropOpen,
    showEmoji, setShowEmoji, showGif, setShowGif,
    gifQ, setGifQ, gifs, gifLoading,
    error, publishing, textareaRef, fileRef, emojiPanelRef, emojiBtnRef, gifPanelRef, gifBtnRef,
    insertAtCursor, clearImage, clearGif, onPickImage, onComposerPaste,
    handleCropConfirm, handleCropCancel, reopenCrop, pickGif, canPost, onSubmit,
  } = usePostComposer({ source: "feed", user });
  const shouldFocusDraft = useSearchParams().get("draft") === "1";
  const isVip = Boolean(user?.isVip);
  const placeholder = PLACEHOLDERS[(user?.id.charCodeAt(0) || 0) % PLACEHOLDERS.length];

  useEffect(() => {
    function focusDraft() {
      textareaRef.current?.scrollIntoView({ block: "center" });
      textareaRef.current?.focus({ preventScroll: true });
    }
    window.addEventListener(FOCUS_FEED_DRAFT, focusDraft);
    if (draftReady && shouldFocusDraft) focusDraft();
    return () => window.removeEventListener(FOCUS_FEED_DRAFT, focusDraft);
  }, [draftReady, shouldFocusDraft, textareaRef]);

  return (
    <>
      <form
        id="feed-composer"
        inert={!draftReady || publishing}
        aria-busy={publishing}
        onSubmit={onSubmit}
        onPaste={onComposerPaste}
        className="organic-surface relative z-10 mb-4"
      >
        <div className="flex gap-3 p-4 sm:p-5">
          <div className="shrink-0 pt-0.5">
            <Avatar
              name={user?.name || "U"}
              src={user?.avatarUrl}
              size="md"
              frame={user?.isVip ? user.avatarFrame : null}
            />
          </div>

          <div className="relative min-w-0 flex-1">
            <div className="composer-field">
              <textarea
                ref={textareaRef}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                aria-label="Escreva sua postagem"
                placeholder={placeholder}
                rows={2}
                className={cn(
                  "composer-input w-full resize-none border-0 bg-transparent text-[17px] leading-relaxed",
                  "text-[#0f1419] placeholder:text-neutral-400",
                  "dark:text-zinc-100 dark:placeholder:text-zinc-500",
                  "min-h-[52px]"
                )}
              />
            </div>

            {/* Preview — proporção definida no editor de crop */}
            {imageUrl && (
              <div className="relative mt-2 overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-100 dark:border-zinc-700 dark:bg-zinc-900">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl}
                  alt="Prévia do post"
                  className="max-h-[min(420px,55vh)] w-full object-contain object-center"
                />
                <div className="absolute right-2 top-2 z-10 flex gap-1.5">
                  <button
                    type="button"
                    onClick={reopenCrop}
                    className="inline-flex h-8 items-center gap-1 rounded-full bg-black/70 px-2.5 text-[11px] font-semibold text-white backdrop-blur-sm transition hover:bg-black"
                    aria-label="Ajustar proporção"
                    title="Ajustar proporção"
                  >
                    <CropIcon size={14} weight="bold" />
                    Ajustar
                  </button>
                  <button
                    type="button"
                    onClick={clearImage}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-sm transition hover:bg-black"
                    aria-label="Remover imagem"
                  >
                    <X size={16} weight="bold" />
                  </button>
                </div>
              </div>
            )}

            {/* Preview GIF — compacto + animado */}
            {gifUrl && (
              <div className="relative mt-2 inline-flex max-w-[min(100%,280px)]">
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



            {error && (
              <p role="alert" className="mt-2 text-xs font-medium text-red-600">{error}</p>
            )}

            {/* Toolbar */}
            <div className="relative mt-3 flex items-center justify-between gap-2 border-t forum-hairline pt-3 max-[420px]:flex-wrap">
              <div className="flex items-center gap-0.5">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => onPickImage(e.target.files?.[0] ?? null)}
                />

                <ComposerTool
                  glyph="photo"
                  selected={!!imageUrl}
                  onClick={() => {
                    setShowEmoji(false);
                    setShowGif(false);
                    fileRef.current?.click();
                  }}
                  title="Adicionar imagem (ou Ctrl+V)"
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
                  aria-label="Adicionar emoji"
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

              <div className="ml-auto flex items-center gap-3">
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
                        : "Limite free: 200 caracteres · VIP: 1.000"
                    }
                  >
                    {content.length}/{maxChars}
                  </span>
                )}
                <Button
                  type="submit"
                  size="sm"
                  disabled={!canPost}
                  className="rounded-full px-5"
                >
                  Publicar
                </Button>
              </div>

              <EmojiPicker
                open={showEmoji}
                onClose={() => setShowEmoji(false)}
                panelRef={emojiPanelRef}
                isVip={isVip}
                userId={user?.id}
                userName={user?.name}
                isAdmin={user?.role === "admin"}
                onPickUnicode={(em) => insertAtCursor(em)}
                onPickCustom={(code) => {
                  if (!isVip) return;
                  insertAtCursor(code);
                }}
              />

              {showGif && (
                <div
                  ref={gifPanelRef}
                  className="absolute left-0 top-full z-40 mt-2 w-[min(100%,22rem)] overflow-hidden rounded-2xl border border-neutral-200 bg-white p-3 shadow-[0_12px_40px_-12px_rgb(0_0_0/0.28)] dark:border-zinc-700 dark:bg-[#141414]"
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
                          className="h-9 w-full rounded-lg border border-neutral-200 bg-neutral-50 py-2 pl-8 pr-3 text-[13px] dark:border-zinc-700 dark:bg-zinc-900"
                          autoFocus
                        />
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowGif(false)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-100 dark:hover:bg-zinc-800"
                      aria-label="Fechar"
                    >
                      <X size={16} weight="bold" />
                    </button>
                  </div>
                  {gifLoading ? (
                    <p className="flex items-center justify-center gap-2 py-8 text-[12px] text-neutral-400">
                      <SpinnerGap size={16} className="animate-spin" />
                      Buscando GIFs…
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
            </div>
          </div>
        </div>
      </form>

      {cropSource && (
        <ImageCropEditor
          open={cropOpen}
          imageSrc={cropSource}
          kind="post"
          initialPostAspect="16:9"
          onCancel={handleCropCancel}
          onConfirm={handleCropConfirm}
        />
      )}
    </>
  );
});
