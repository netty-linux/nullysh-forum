"use client";

import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { WarningCircle } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

export function NeonPreviewComposer({ firstName, postLimit }: { firstName: string; postLimit: number }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");
  const [published, setPublished] = useState(false);
  const pending = useRef(false);
  const key = useRef<string | null>(null);
  const length = Array.from(text.trim()).length;
  const canPublish = postLimit > 0 && length > 0 && length <= postLimit;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !canPublish) return;

    pending.current = true;
    setPublishing(true);
    setError("");
    setPublished(false);
    key.current ??= crypto.randomUUID();

    try {
      const response = await fetch("/api/neon-preview/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, key: key.current }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(typeof result.error === "string" ? result.error : "Não foi possível publicar.");
        return;
      }
      key.current = null;
      setText("");
      setPublished(true);
      router.refresh();
    } catch {
      setError("Não foi possível confirmar a publicação. Tente novamente.");
    } finally {
      setPublishing(false);
      pending.current = false;
    }
  }

  return (
    <form className="organic-surface mb-[var(--space-4)] p-[var(--space-4)]" onSubmit={submit} aria-busy={publishing}>
      <div className="flex items-start gap-[var(--space-3)]">
        <Avatar name={firstName} />
        <div className="grid min-w-0 flex-1 gap-[var(--space-2)]">
          <div className="composer-field bg-[var(--surface)] [--composer-field-border:var(--border)]">
            <textarea
              aria-label="Escreva sua postagem"
              aria-describedby="neon-post-count"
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
              className="w-full resize-y composer-input border-0 bg-transparent px-[var(--space-3)] py-[var(--space-2)] text-[var(--text-15)] leading-normal text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>
          {error && (
            <p role="alert" className="flex items-center gap-[var(--space-1)] text-[var(--text-13)] text-[var(--danger)]">
              <WarningCircle size={16} aria-hidden /> {error}
            </p>
          )}
          <span className="sr-only" role="status">{published ? "Publicação enviada." : ""}</span>
          <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)] border-t forum-hairline pt-[var(--space-2)]">
            <p id="neon-post-count" className="text-[var(--text-13)] text-[var(--text-secondary)]">
              {postLimit ? `${length}/${postLimit}` : "Sua conta não pode publicar."}
            </p>
            <Button type="submit" disabled={!canPublish} loading={publishing}>Publicar</Button>
          </div>
        </div>
      </div>
    </form>
  );
}
