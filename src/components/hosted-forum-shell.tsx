"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "@phosphor-icons/react";
import { AppDock } from "@/components/app-dock";
import { COMPOSE_OPEN_EVENT } from "@/components/compose-fab";
import { Logo } from "@/components/logo";
import { NeonPreviewComposer } from "@/components/neon-preview-composer";
import { NeonPreviewNotifications } from "@/components/neon-preview-notifications";
import { PageTransition } from "@/components/page-transition";
import { ThemeProvider } from "@/components/theme-provider";
import { PostPublishIsland } from "@/components/ui/post-publish-island";
import type { ForumSettings } from "@/lib/forum-settings-model";
import type { UserPublic } from "@/lib/types";

export function HostedForumShell({ children, user, settings, postLimit }: {
  children: ReactNode; user: UserPublic; settings: ForumSettings; postLimit: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    function openComposer() {
      if (!dialog.current?.open) dialog.current?.showModal();
      composer.current?.focus();
    }
    window.addEventListener(COMPOSE_OPEN_EVENT, openComposer);
    return () => window.removeEventListener(COMPOSE_OPEN_EVENT, openComposer);
  }, []);
  return <ThemeProvider hostedSettings={settings}>
    <div className="organic-shell flex min-h-dvh min-w-0 flex-col" data-hosted-forum>
      <header className="organic-header sticky top-0 z-30 flex h-14 items-center border-b forum-hairline px-[var(--space-4)] lg:hidden">
        <Logo href="/app" size="sm" showWordmark={false} />
        <span className="ml-[var(--space-3)] font-display text-[var(--text-14)] font-semibold">Nullysh Forum</span>
      </header>
      <div className="fixed right-[var(--space-3)] top-[var(--space-3)] z-40 lg:right-[var(--space-5)] lg:top-[var(--space-4)]">
        <NeonPreviewNotifications polling notifications={[]} unreadCount={0} compact />
      </div>
      <div className="flex min-h-0 flex-1 flex-col pb-[calc(var(--space-8)+var(--space-5)+env(safe-area-inset-bottom))]">
        <PageTransition>{children}</PageTransition>
      </div>
      <PostPublishIsland hostedUser={user} />
      <AppDock hostedUser={user} />
      <dialog ref={dialog} aria-labelledby="hosted-compose-title" className="organic-surface m-auto w-[calc(100%_-_var(--space-5))] max-w-[var(--feed-max)] max-h-[calc(100dvh_-_var(--space-6))] overflow-auto border border-[var(--border)] p-0 text-[var(--text-primary)] shadow-[var(--shadow-lg)] backdrop:bg-black/50">
        <div className="flex items-center justify-between gap-[var(--space-3)] border-b forum-hairline p-[var(--space-4)]">
          <h2 id="hosted-compose-title" className="font-display text-[var(--text-20)] font-semibold">Nova postagem</h2>
          <button type="button" aria-label="Fechar nova postagem" className="post-action" onClick={() => dialog.current?.close()}><X size={20} aria-hidden /></button>
        </div>
        <NeonPreviewComposer firstName={user.name} postLimit={postLimit} user={user} textareaRef={composer} source="modal" onPublished={() => dialog.current?.close()} />
      </dialog>
    </div>
  </ThemeProvider>;
}
