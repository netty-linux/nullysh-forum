"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { motion, AnimatePresence, MotionConfig, useReducedMotion } from "motion/react";
import { ArrowUpRight, Check, NotePencil, WarningCircle, X } from "@phosphor-icons/react";
import { useAuth } from "@/hooks/use-auth";
import { FOCUS_FEED_DRAFT, type DraftSource, latestDraft, usePostIsland } from "@/lib/post-island";

import styles from "./post-publish-island.module.css";
import type { UserPublic } from "@/lib/types";

const MotionLink = motion.create(Link);

const SIZES = {
  idle: { width: 188, height: 40, borderRadius: 20 },
  uploading: { width: 380, height: 68, borderRadius: 22 },
  done: { width: 300, height: 48, borderRadius: 24 },
  preview: { width: 324, height: 64, borderRadius: 22 },
  error: { width: 300, height: 48, borderRadius: 24 },
} as const;

function Thumbnail({ src }: { src?: string | null }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className="size-11 shrink-0 rounded-[12px] object-cover" />
  ) : (
    <span className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-[#ffffff1a]">
      <NotePencil size={22} aria-hidden />
    </span>
  );
}

export function PostPublishIsland({ hostedUser }: { hostedUser?: UserPublic } = {}) {
  const { user: localUser } = useAuth();
  const user = hostedUser ?? localUser;
  const router = useRouter();
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const drafts = usePostIsland((s) => s.drafts);
  const active = usePostIsland((s) => s.publication);
  const publication = active?.userId === user?.id ? active : null;
  const draft = user ? latestDraft(drafts, user.id) : undefined;
  const state = publication?.phase ?? (draft ? "idle" : null);
  const post = publication && "post" in publication ? publication.post : null;

  useEffect(() => {
    if (publication?.phase === "preview") {
      const timer = window.setTimeout(() => {
        if (usePostIsland.getState().publication === publication) {
          usePostIsland.setState({ publication: null });
        }
      }, 1800);
      return () => window.clearTimeout(timer);
    }
    if (publication?.phase !== "done") return;
    const timer = window.setTimeout(() => {
      if (usePostIsland.getState().publication === publication) {
        usePostIsland.setState({ publication: { ...publication, phase: "preview" } });
      }
    }, 1550);
    return () => window.clearTimeout(timer);
  }, [publication]);

  function close() {
    usePostIsland.setState({ publication: null });
  }

  function resume(source: DraftSource) {
    close();
    if (source !== "feed" || window.matchMedia("(max-width: 767.98px)").matches) {
      window.dispatchEvent(new CustomEvent("nullysh:compose-open", { detail: source }));
    } else if (pathname === "/app") {
      window.dispatchEvent(new Event(FOCUS_FEED_DRAFT));
    } else {
      router.push("/app?draft=1");
    }
  }

  const entrance = reduce ? { opacity: 0 } : { opacity: 0, filter: "blur(6px)", scale: 0.96 };
  const visible = reduce
    ? { opacity: 1, transition: { duration: 0.12 } }
    : { opacity: 1, filter: "blur(0px)", scale: 1, transition: { duration: 0.35, delay: 0.12 } };
  const content = { initial: entrance, animate: visible, exit: { ...entrance, transition: { duration: 0.15 } } };
  const previewMedia = post?.gifUrl ?? post?.imageUrl;
  const draftMedia = draft?.value.gifPreview ?? draft?.value.gifUrl ?? draft?.value.imageUrl;
  const uploading = publication?.phase === "uploading" ? publication.draft : null;
  const press = reduce ? {} : {
    whileHover: { scale: 1.04 },
    whileTap: { scale: 0.94 },
    transition: { duration: 0.12, ease: "easeOut" as const },
  };
  const actionStyle = "pointer-events-auto rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+3.75rem)] z-[110] flex justify-center lg:top-4">
      <span role="status" aria-live="polite" className="sr-only">
        {state === "uploading" ? "Publicando postagem" : state === "done" ? "Post publicado" :
          state === "error" ? "Publicação não concluída. Seu rascunho foi mantido." :
          state === "idle" && draft?.saved ? "Rascunho salvo neste navegador" : ""}
      </span>
      <MotionConfig reducedMotion="user" transition={reduce ? { duration: 0.12 } : { duration: 0.25, ease: "easeOut" }}>
        <AnimatePresence>
          {state && (
            <motion.div
              key="island"
              style={{ backgroundColor: "#080808", color: "#ffffff" }}
              data-post-island={state}
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: -8 }}
              animate={{ ...SIZES[state], opacity: 1, scale: 1, y: 0 }}
              exit={reduce ? { opacity: 0, transition: { duration: 0.1 } } : { opacity: 0, scale: 0.96, y: -6, transition: { duration: 0.15, ease: "easeOut" } }}
              className="relative max-w-[calc(100vw-32px)] overflow-hidden shadow-[0_10px_30px_-12px_rgba(0,0,0,.55)] ring-1 ring-white/15"
            >
              <AnimatePresence initial={false}>
                {state === "idle" && draft && (
                  <motion.div key="idle" {...content} className="absolute inset-0 flex items-center px-1.5">
                    <motion.button {...press} type="button" onClick={() => resume(draft.source)} className={`${actionStyle} flex h-full w-full items-center gap-2 px-1.5 text-left text-[13px] hover:bg-[#ffffff12]`}>
                      {draftMedia ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={draftMedia} alt="" className="size-7 shrink-0 rounded-full object-cover" />
                      ) : (
                        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#ffffff1f]"><NotePencil size={15} aria-hidden /></span>
                      )}
                      <span className="whitespace-nowrap">{draft.saved ? "Rascunho salvo" : "Rascunho local"}</span>
                      <ArrowUpRight size={14} className="ml-auto mr-1 shrink-0 text-[#bdbdbd]" aria-hidden />
                    </motion.button>
                  </motion.div>
                )}
                {state === "uploading" && uploading && (
                  <motion.div key="up" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.16 } }} exit={{ opacity: 0, transition: { duration: 0.12 } }} className="absolute inset-0 flex items-center gap-3 px-3">
                    <Thumbnail src={uploading.gifPreview ?? uploading.gifUrl ?? uploading.imageUrl} />
                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-sm">Publicando postagem…</span>
                      <div role="progressbar" aria-label="Enviando postagem" className="mt-2 h-[4px] w-full overflow-hidden rounded-full bg-[#ffffff33]">
                        <motion.div
                          className="h-full w-[38%] rounded-full bg-[#ffffff]"
                          animate={{ x: reduce ? "82%" : ["-100%", "265%"] }}
                          transition={reduce ? { duration: 0 } : { repeat: Infinity, duration: 0.78, ease: "linear" }}
                        />
                      </div>
                    </div>
                    <span className={styles.spinner} aria-hidden data-upload-spinner />
                  </motion.div>
                )}
                {state === "done" && publication?.phase === "done" && (
                  <motion.div key="done" {...content} className="absolute inset-0 flex items-center gap-3 pl-2 pr-3">
                    <motion.span
                      className="grid size-8 shrink-0 place-items-center rounded-full bg-[#3ecf6e] text-[#101010]"
                      initial={reduce ? false : { scale: 0 }}
                      animate={{ scale: 1, transition: { duration: reduce ? 0 : 0.22, ease: "easeOut" } }}
                    >
                      <Check size={16} weight="bold" aria-hidden />
                    </motion.span>
                    <span className="text-sm">Post publicado</span>
                    <motion.button {...press} type="button" className={`${actionStyle} ml-auto px-2.5 py-1.5 text-xs text-[#d1d1d1] hover:bg-[#ffffff1a] hover:text-[#ffffff]`} onClick={() => usePostIsland.setState({ publication: { ...publication, phase: "preview" } })}>Prévia</motion.button>
                  </motion.div>
                )}
                {state === "preview" && post && (
                  <motion.div key="prev" {...content} className="absolute inset-0 flex items-center gap-2.5 px-2.5">
                    {previewMedia ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={previewMedia} alt="Mídia da postagem publicada" className="size-10 shrink-0 rounded-[10px] object-cover" />
                    ) : (
                      <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-[#ffffff18] text-[#e2e2e2]">
                        <NotePencil size={18} aria-hidden />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium">Post publicado</p>
                      <p className="truncate text-[12px] text-[#bdbdbd]">
                        {post.content.trim() || post.music?.title || post.location || post.authorName}
                      </p>
                    </div>
                    <MotionLink {...press}
                      href={`/app?post=${encodeURIComponent(post.id)}`}
                      onClick={close}
                      aria-label="Abrir post"
                      title="Abrir post"
                      className={`${actionStyle} grid size-9 shrink-0 place-items-center bg-[#ffffff] text-[#111111]`}
                    >
                      <ArrowUpRight size={16} aria-hidden />
                    </MotionLink>
                    <motion.button {...press} aria-label="Fechar prévia" type="button" onClick={close}
                      className={`${actionStyle} -ml-1 grid size-8 shrink-0 place-items-center text-[#bdbdbd] hover:bg-[#ffffff1a] hover:text-[#ffffff]`}
                    >
                      <X size={15} aria-hidden />
                    </motion.button>
                  </motion.div>
                )}
                {state === "error" && publication?.phase === "error" && (
                  <motion.div key="error" {...content} className="absolute inset-0 flex items-center gap-2 px-3">
                    <WarningCircle size={22} className="shrink-0 text-amber-300" aria-hidden />
                    <span className="text-sm">Não foi publicado</span>
                    <motion.button {...press} type="button" onClick={() => resume(publication.source)} className={`${actionStyle} ml-auto px-2 py-1 text-xs text-[#d1d1d1] hover:text-[#ffffff]`}>Tentar de novo</motion.button>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </MotionConfig>
    </div>
  );
}
