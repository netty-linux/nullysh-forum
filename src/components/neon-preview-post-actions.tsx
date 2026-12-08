"use client";

import { BookmarkSimple, ChatCircle, Heart, Repeat } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";

export type PreviewPostInteractions = {
  id: string;
  liked: boolean;
  likeCount: number;
  commentCount: number;
  repostCount: number;
  reposted: boolean;
  saved: boolean;
  authorFollowed: boolean;
  canFollowAuthor: boolean;
  comments: { id: string; authorName: string; body: string }[];
};

type Action = "like" | "comment" | "repost" | "save" | "follow";

const commentLimit = 400;

export function NeonPreviewPostActions({ post }: { post: PreviewPostInteractions }) {
  const router = useRouter();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState<Action | null>(null);
  const [refreshing, refresh] = useTransition();
  const commentKey = useRef<string | null>(null);
  const locked = useRef(false);
  const busy = sending !== null || refreshing;
  const length = Array.from(text.trim()).length;

  async function interact(action: Action, body: object) {
    if (locked.current || busy) return;
    locked.current = true;
    setSending(action);
    setError("");
    try {
      const response = await fetch(`/api/neon-preview/posts/${encodeURIComponent(post.id)}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const result = await response.json();
        setError(typeof result.error === "string" ? result.error : "Não foi possível enviar sua interação.");
        return;
      }
      if (action === "comment") {
        commentKey.current = null;
        setText("");
      }
      refresh(() => router.refresh());
    } catch {
      setError("Não foi possível confirmar sua interação. Tente novamente.");
    } finally {
      locked.current = false;
      setSending(null);
    }
  }

  function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!length || length > commentLimit || busy) return;
    commentKey.current ??= crypto.randomUUID();
    void interact("comment", { text, key: commentKey.current });
  }

  return (
    <div className="mt-[var(--space-3)] border-t forum-hairline pt-[var(--space-2)]">
      <div className="flex flex-wrap items-center gap-[var(--space-2)]">
        <button
          type="button"
          className="post-action px-[var(--space-3)] text-[var(--text-13)] aria-pressed:text-[var(--danger)] disabled:cursor-not-allowed disabled:opacity-50"
          aria-label={post.liked ? "Remover curtida" : "Curtir"}
          aria-pressed={post.liked}
          disabled={busy}
          onClick={() => void interact("like", { liked: !post.liked })}
        >
          <Heart size={18} weight={post.liked ? "fill" : "regular"} aria-hidden />
          <span>{post.likeCount}</span>
        </button>
        <button
          type="button"
          className="post-action px-[var(--space-3)] text-[var(--text-13)]"
          aria-label={open ? "Ocultar comentários" : "Mostrar comentários"}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
        >
          <ChatCircle size={18} aria-hidden />
          <span>{post.commentCount}</span>
        </button>
        <button
          type="button"
          className="post-action px-[var(--space-3)] text-[var(--text-13)] aria-pressed:text-[var(--access-forest)] dark:aria-pressed:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
          aria-label={post.reposted ? "Desfazer repost" : "Repostar"}
          aria-pressed={post.reposted}
          disabled={busy}
          onClick={() => void interact("repost", { reposted: !post.reposted })}
        >
          <Repeat size={18} weight={post.reposted ? "bold" : "regular"} aria-hidden />
          <span>{post.repostCount}</span>
        </button>
        <button
          type="button"
          className="post-action px-[var(--space-3)] text-[var(--text-13)] disabled:cursor-not-allowed disabled:opacity-50"
          aria-label={post.saved ? "Remover dos salvos" : "Salvar publicação"}
          aria-pressed={post.saved}
          disabled={busy}
          onClick={() => void interact("save", { saved: !post.saved })}
        >
          <BookmarkSimple size={18} weight={post.saved ? "fill" : "regular"} aria-hidden />
        </button>
        {(post.canFollowAuthor || post.authorFollowed) && (
          <Button
            variant="outline"
            size="sm"
            className="ml-auto"
            aria-pressed={post.authorFollowed}
            disabled={busy}
            loading={sending === "follow"}
            onClick={() => void interact("follow", { followed: !post.authorFollowed })}
          >
            {post.authorFollowed ? "Deixar de seguir" : "Seguir"}
          </Button>
        )}
      </div>
      {error && <p role="alert" className="field-error">{error}</p>}
      <div id={panelId} hidden={!open}>
        {post.comments.length > 0 && (
          <ul className="mt-[var(--space-2)] grid gap-[var(--space-2)]">
            {post.comments.map((comment) => (
              <li key={comment.id} className="rounded-[var(--radius-md)] bg-[var(--surface)] p-[var(--space-3)] text-[var(--text-14)]">
                <p className="font-semibold">{comment.authorName}</p>
                <p className="whitespace-pre-wrap break-words">{comment.body}</p>
              </li>
            ))}
          </ul>
        )}
        <form className="mt-[var(--space-3)] grid gap-[var(--space-2)]" onSubmit={submitComment} aria-busy={sending === "comment"}>
          <span className="field-control">
            <textarea
              aria-label="Escreva seu comentário"
              aria-invalid={length > commentLimit || undefined}
              className="w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-[var(--space-2)] text-[var(--text-15)] aria-invalid:border-[var(--danger)] disabled:cursor-not-allowed disabled:opacity-50"
              placeholder="Escreva seu comentário"
              rows={2}
              value={text}
              disabled={sending === "comment"}
              onChange={(event) => {
                setText(event.target.value);
                setError("");
                commentKey.current = null;
              }}
            />
          </span>
          <div className="flex items-center justify-between gap-[var(--space-2)]">
            <span className="text-[var(--text-13)] text-[var(--text-secondary)]">{length}/{commentLimit}</span>
            <Button type="submit" disabled={busy || !length || length > commentLimit} loading={sending === "comment"}>
              Comentar
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
