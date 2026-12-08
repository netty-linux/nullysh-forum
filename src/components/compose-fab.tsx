"use client";

import dynamic from "next/dynamic";
import { COMPOSE_QUOTED_COMMENT_EVENT, normalizeCommentQuote, type CommentQuote } from "@/lib/comment-quote";
import { useAuth } from "@/hooks/use-auth";
import { type DraftSource, hydratePostDrafts, latestDraft, usePostIsland } from "@/lib/post-island";
import { FabShell } from "@/components/fab-shell";
import { cn } from "@/lib/utils";
import { Plus } from "@phosphor-icons/react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

const ComposePostModal = dynamic(() => import("@/components/compose-post-modal").then((m) => m.ComposePostModal), { ssr: false });

/** Evento legado — abre o modal de postagem */
export const COMPOSE_FOCUS_EVENT = "nullysh:compose-focus";
export const COMPOSE_OPEN_EVENT = "nullysh:compose-open";

/** Re-export para quem importava de compose-fab */
export { FAB_SIZE_CLASS } from "@/components/fab-shell";

/**
 * FAB “nova postagem” — bolha premium alinhada à coluna lateral.
 */
export function ComposeFab({ className, hideTrigger = false }: { className?: string; hideTrigger?: boolean }) {
  const { user } = useAuth();
  const [activeSource, setActiveSource] = useState<DraftSource | null>(null);
  const [open, setOpen] = useState(false);
  const [quoteRequest, setQuoteRequest] = useState<{ quote: CommentQuote; nonce: number } | null>(null);
  const nextQuoteRequest = useRef(0);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => { if (user?.id) void hydratePostDrafts(user.id); }, [user?.id]);

  const openModal = useCallback(async (requested?: DraftSource, quote?: CommentQuote) => {
    const mobile = window.matchMedia("(max-width: 767.98px)").matches;
    if (mobile && !requested && user?.id) await hydratePostDrafts(user.id);
    const draft = user?.id ? latestDraft(usePostIsland.getState().drafts, user.id) : null;
    const source = requested === "quote" ? "quote" : requested === "modal" || !mobile ? "modal" : (requested ?? draft?.source ?? "modal");
    setQuoteRequest(quote ? { quote, nonce: ++nextQuoteRequest.current } : null);
    setActiveSource(source);
    setOpen(true);
  }, [user?.id]);
  const closeModal = useCallback(() => setOpen(false), []);

  useEffect(() => {
    function onOpen(event: Event) {
      const source = event instanceof CustomEvent ? event.detail : undefined;
      openModal(source === "feed" || source === "modal" || source === "quote" ? source : undefined);
    }
    function onQuote(event: Event) {
      const quote = normalizeCommentQuote(event instanceof CustomEvent ? event.detail : null);
      if (quote) void openModal("quote", quote);
    }
    window.addEventListener(COMPOSE_QUOTED_COMMENT_EVENT, onQuote);
    window.addEventListener(COMPOSE_OPEN_EVENT, onOpen);
    window.addEventListener(COMPOSE_FOCUS_EVENT, onOpen);
    return () => {
      window.removeEventListener(COMPOSE_QUOTED_COMMENT_EVENT, onQuote);
      window.removeEventListener(COMPOSE_OPEN_EVENT, onOpen);
      window.removeEventListener(COMPOSE_FOCUS_EVENT, onOpen);
    };
  }, [openModal]);

  // Abre via ?compose=1 na URL — só na primeira montagem (deep link).
  const checkedComposeParam = useRef(false);
  useEffect(() => {
    if (checkedComposeParam.current) return;
    checkedComposeParam.current = true;
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("compose") !== "1") return;
    const onFeed = pathname === "/app" || pathname === "/app/";
    if (onFeed) {
      router.replace("/app", { scroll: false });
    }
    // Fora do corpo síncrono do efeito: dispara no próximo microtask,
    // já que abrir o modal aqui é resposta a um deep link (URL), não
    // sincronização derivada de props/state do próprio componente.
    queueMicrotask(() => void openModal());
  }, [pathname, router, openModal]);

  function onPublished() {
    const onFeed = pathname === "/app" || pathname === "/app/";
    if (!onFeed) {
      router.push("/app");
    }
  }

  return (
    <>
      {!hideTrigger && <FabShell
        label="Nova postagem"
        title="Nova postagem"
        active={open}
        className={className}
        onClick={() => openModal()}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Plus
          size={26}
          weight="bold"
          className={cn(
            "drop-shadow-[0_1px_2px_rgb(0_0_0/0.4)]",
            "transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]",
            open ? "rotate-45" : "group-hover/fab:rotate-90"
          )}
        />
      </FabShell>}

      {activeSource && <ComposePostModal
        key={user?.id + ":" + activeSource + ":" + (quoteRequest?.nonce ?? "")}
        source={activeSource}
        requestedQuote={quoteRequest?.quote}
        open={open}
        onClose={closeModal}
        onPublished={onPublished}
      />}
    </>
  );
}
