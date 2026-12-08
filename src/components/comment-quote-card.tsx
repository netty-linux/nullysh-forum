"use client";

import { LazyGif } from "@/components/lazy-gif";
import { ProtectedMedia } from "@/components/protected-media";
import { Avatar } from "@/components/ui/avatar";
import { useAuth } from "@/hooks/use-auth";
import { useBlockStore } from "@/lib/block-store";
import { canShowCommentQuote, commentQuoteHref, isQuoteablePost, quoteExcerpt, type CommentQuote } from "@/lib/comment-quote";
import { useForumStore } from "@/lib/forum-store";
import { formatRelative } from "@/lib/utils";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { ArrowUpRight, Quotes, X } from "@phosphor-icons/react";
import Link from "next/link";
import { memo, useEffect, useRef, useState } from "react";

export const CommentQuoteCard = memo(function CommentQuoteCard({ quote, onRemove }: {
  quote: CommentQuote;
  onRemove?: () => void;
}) {
  const { user } = useAuth();
  const origin = useForumStore((s) => s.posts.find((post) => post.id === quote.postId));
  const comment = useForumStore((s) => quote.commentId ? s.comments.find((item) => item.id === quote.commentId && item.postId === quote.postId) : undefined);
  const blockResults = useBlockStore((s) => Boolean(user && (
    (origin && s.isEitherBlocked(user.id, origin.authorId)) ||
    (comment && s.isEitherBlocked(user.id, comment.authorId))
  )));
  const surface = useRef<HTMLElement>(null);
  const remote = isSupabaseConfigured() && !quote.postId.startsWith("post_");
  const [resolution, setResolution] = useState<"pending" | "found" | "missing">(remote ? "pending" : "found");
  const checked = resolution !== "pending";
  const restricted = Boolean(origin && !isQuoteablePost(origin));
  const eager = Boolean(onRemove);
  const canRead = canShowCommentQuote(quote, user?.id, origin, comment, () => blockResults);

  useEffect(() => {
    const element = surface.current;
    if (!remote || checked || !user?.id || !element || restricted || blockResults) return;
    let valid = true;
    let observer: IntersectionObserver | undefined;
    function load() {
      observer?.disconnect();
      const forum = useForumStore.getState();
      void forum.loadPostById(quote.postId, true).then(async (postAvailable) => {
        const found = postAvailable && (!quote.commentId || (valid && await useForumStore.getState().loadQuoteComment(quote)));
        if (valid) setResolution(found ? "found" : "missing");
      }).catch(() => { if (valid) setResolution("missing"); });
    }
    if (eager || typeof IntersectionObserver === "undefined") load();
    else {
      observer = new IntersectionObserver(([entry]) => { if (entry?.isIntersecting) load(); }, { rootMargin: "180px" });
      observer.observe(element);
    }
    return () => { valid = false; observer?.disconnect(); };
  }, [remote, checked, user?.id, quote, restricted, blockResults, eager]);

  const visible = canRead && resolution === "found";
  const text = visible && origin ? quoteExcerpt(comment ? comment.content : origin.content) : "";
  if (visible && origin && !quote.commentId) {
    const title = quoteExcerpt(origin.title || "");
    return (
      <aside ref={surface} data-comment-quote
        className="relative mt-3 overflow-hidden rounded-2xl border border-[var(--border)] bg-transparent">
        <Link href={commentQuoteHref(quote)} prefetch={false} aria-label="Ver publicação original"
          data-quoted-post-preview
          className="block min-w-0 px-3 py-3 text-[var(--text-primary)] transition-colors hover:bg-[color-mix(in_srgb,var(--text-primary)_4%,transparent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          <div className={`flex min-w-0 items-center gap-2 ${onRemove ? "pe-11" : ""}`}>
            <Avatar size="sm" name={origin.authorName} src={origin.authorAvatarUrl} />
            <div className="min-w-0">
              <p className="truncate text-[var(--text-14)] font-semibold">{origin.authorName}</p>
              <time dateTime={origin.createdAt} className="block text-[var(--text-13)] text-[var(--text-secondary)]">
                {formatRelative(origin.createdAt)}
              </time>
            </div>
            {!onRemove && <ArrowUpRight size={15} className="ms-auto shrink-0 text-[var(--text-secondary)]" aria-hidden />}
          </div>
          {title && title !== text && (
            <p className="mt-2 line-clamp-2 text-[var(--text-14)] font-semibold break-words">{title}</p>
          )}
          {text && (
            <p className="mt-1 line-clamp-3 break-words text-[var(--text-14)] leading-relaxed">{text}</p>
          )}
          {origin.gifUrl ? (
            <LazyGif src={origin.gifUrl} alt="GIF da publicação original" compact
              className="mt-2 max-w-full overflow-hidden rounded-xl" maxHeightClass="max-h-48" />
          ) : origin.imageUrl ? (
            <ProtectedMedia src={origin.imageUrl} alt="Imagem da publicação original"
              className="mt-2 max-h-48 overflow-hidden rounded-xl" />
          ) : null}
        </Link>
        {onRemove && (
          <button type="button" onClick={onRemove} aria-label="Remover referência"
            className="absolute end-1 top-1 inline-flex size-11 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]">
            <X size={16} aria-hidden />
          </button>
        )}
      </aside>
    );
  }

  const mediaLabel = visible && !text && origin
    ? (comment?.gifUrl ? "Resposta com GIF" : !comment && origin.gifUrl ? "Publicação com GIF" : !comment && origin.imageUrl ? "Publicação com imagem" : null) : null;
  return (
    <aside ref={surface} data-comment-quote className="mt-3 flex items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[var(--text-secondary)]">
      <Quotes size={17} className="mt-0.5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        {visible && origin ? (
          <>
            <p className="text-[var(--text-13)] leading-relaxed">
              {comment ? <>Resposta de <strong className="font-semibold text-[var(--text-primary)]">{comment.authorName}</strong>{" na discussão iniciada por "}</> : "Publicação original de "}
              <strong className="font-semibold text-[var(--text-primary)]">{origin.authorName}</strong>
            </p>
            {(text || mediaLabel) && (
              <p className="mt-1 break-words text-[var(--text-13)] leading-relaxed">{text || mediaLabel}</p>
            )}
            <Link href={commentQuoteHref(quote)} prefetch={false}
              className="inline-flex min-h-8 items-center gap-1 rounded-md text-[var(--text-13)] font-medium text-[var(--text-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
              {quote.commentId ? "Ver resposta original" : "Ver publicação original"} <ArrowUpRight size={13} aria-hidden />
            </Link>
          </>
        ) : (
          <p className="text-[var(--text-13)]" role="status">
            {remote && !checked && !blockResults && (!origin || isQuoteablePost(origin))
              ? "Carregando origem."
              : quote.commentId ? "Resposta original indisponível." : "Publicação original indisponível."}
          </p>
        )}
      </div>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label="Remover referência"
          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full hover:bg-[var(--surface-elevated)] active:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
          <X size={16} aria-hidden />
        </button>
      )}
    </aside>
  );
});
