"use client";

import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { WarningCircle } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { ComposerTool } from "@/components/ui/composer-tool";
import { EmojiPicker } from "@/components/emoji-picker";
import { NeonPostAttachments, type NeonAttachment } from "@/components/neon-post-attachments";
import { publishWithIsland } from "@/lib/post-island";
import type { UserPublic, Post } from "@/lib/types";

export function NeonPreviewComposer({ firstName, postLimit, user, textareaRef, source = "feed", onPublished }: {
  firstName: string; postLimit: number; user?: UserPublic;
  textareaRef?: RefObject<HTMLTextAreaElement | null>; source?: "feed" | "modal"; onPublished?: () => void;
}) {
  const router = useRouter();
  const countId = useId();
  const ownTextarea = useRef<HTMLTextAreaElement>(null);
  const field = textareaRef ?? ownTextarea;
  const [showEmoji, setShowEmoji] = useState(false);
  const [attachment, setAttachment] = useState<NeonAttachment | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [text, setText] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");
  const [published, setPublished] = useState(false);
  const pending = useRef(false);
  const key = useRef<string | null>(null);
  const length = Array.from(text.trim()).length;
  const canPublish = postLimit > 0 && (length > 0 || !!attachment?.id) && length <= postLimit && !mediaBusy && (!attachment || !!attachment.id);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !canPublish) return;

    pending.current = true;
    setPublishing(true);
    setError("");
    setPublished(false);
    key.current ??= crypto.randomUUID();

    try {
      const publish = async (): Promise<Post> => {
      const response = await fetch("/api/neon-preview/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, key: key.current, attachmentId: attachment?.id ?? null }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(typeof result.error === "string" ? result.error : "Não foi possível publicar.");
      }
      return { id: result.id, authorId: user?.id ?? "", authorName: user?.name ?? firstName, authorAvatar: user?.avatar ?? "", authorAvatarUrl: user?.avatarUrl,
        content: text.trim(), imageUrl: attachment?.imageUrl ?? null, gifUrl: attachment?.gifUrl ?? null, type: "discussion", likes: 0, dislikes: 0, comments: 0, likedBy: [], dislikedBy: [], savedBy: [], createdAt: new Date().toISOString(), vipOnly: false };
      };
      if (user) await publishWithIsland(publish, { authorId: user.id }, source, { content: text, imageUrl: attachment?.imageUrl ?? null, gifUrl: attachment?.gifUrl ?? null, gifPreview: null });
      else await publish();
      key.current = null;
      setText("");
      setAttachment(null);
      setPublished(true);
      router.refresh();
      onPublished?.();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível confirmar a publicação. Tente novamente.");
    } finally {
      setPublishing(false);
      pending.current = false;
    }
  }

  return (
    <form className={source === "modal" ? "p-[var(--space-4)]" : "organic-surface mb-[var(--space-4)] p-[var(--space-4)]"} onSubmit={submit} aria-busy={publishing}>
      <div className="flex items-start gap-[var(--space-3)]">
        <Avatar name={user?.name ?? firstName} src={user?.avatarUrl} size="md" />
        <div className="grid min-w-0 flex-1 gap-[var(--space-2)]">
          <div className="composer-field">
            <textarea
              ref={field}
              aria-label="Escreva sua postagem"
              aria-describedby={countId}
              aria-invalid={Boolean(error) || length > postLimit || undefined}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setError("");
                setPublished(false);
                key.current = null;
              }}
              disabled={publishing || !postLimit}
              rows={2}
              placeholder="O que rolou na sua rotina hoje?"
              className="w-full resize-none composer-input border-0 bg-transparent py-[var(--space-2)] text-[var(--text-15)] leading-normal text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>
          {error && (
            <p role="alert" className="flex items-center gap-[var(--space-1)] text-[var(--text-13)] text-[var(--danger)]">
              <WarningCircle size={16} aria-hidden /> {error}
            </p>
          )}
          <span className="sr-only" role="status">{published ? "Publicação enviada." : ""}</span>
          {user ? (
            <NeonPostAttachments disabled={publishing || !postLimit} attachment={attachment} onBusyChange={setMediaBusy}
              onChange={(value) => { setAttachment(value); key.current = null; setPublished(false); }}
              emoji={<ComposerTool glyph="emoji" selected={showEmoji} disabled={publishing} aria-label="Adicionar emoji" aria-expanded={showEmoji} onClick={() => setShowEmoji(!showEmoji)} />}
              publish={<div className="ml-auto flex items-center gap-[var(--space-3)]">
                <p id={countId} className="text-[var(--text-13)] tabular-nums text-[var(--text-secondary)]">{postLimit ? `${length}/${postLimit}` : "Sua conta não pode publicar."}</p>
                <Button type="submit" size="sm" disabled={!canPublish} loading={publishing}>Publicar</Button>
              </div>} />
          ) : (
            <div className="flex items-center justify-end gap-[var(--space-3)] border-t forum-hairline pt-[var(--space-3)]">
              <p id={countId} className="text-[var(--text-13)] tabular-nums text-[var(--text-secondary)]">{postLimit ? `${length}/${postLimit}` : "Sua conta não pode publicar."}</p>
              <Button type="submit" size="sm" disabled={!canPublish} loading={publishing}>Publicar</Button>
            </div>
          )}
          {user && <EmojiPicker open={showEmoji} onClose={() => setShowEmoji(false)} isVip={false} unicodeOnly variant="inline"
            onPickCustom={() => {}} onPickUnicode={(emoji) => {
              const input = field.current;
              const start = input?.selectionStart ?? text.length;
              const end = input?.selectionEnd ?? start;
              setText(text.slice(0, start) + emoji + text.slice(end));
              key.current = null; setShowEmoji(false);
              requestAnimationFrame(() => { input?.focus(); input?.setSelectionRange(start + emoji.length, start + emoji.length); });
            }} />}
        </div>
      </div>
    </form>
  );
}
