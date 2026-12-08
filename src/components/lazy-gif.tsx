"use client";

/**
 * GIF de feed ultra-leve:
 * - Só carrega quando ~200px perto do viewport
 * - Prefere MP4 (Giphy) → WebP leve → GIF
 * - Placeholder estático até entrar na tela
 * - decoding async + content-visibility
 */

import {
  gifMp4Url,
  gifTinyPreviewUrl,
  lightenGifUrl,
} from "@/lib/gif-optimize";
import { cn } from "@/lib/utils";
import { useForumTheme } from "@/components/theme-provider";
import { useEffect, useRef, useState } from "react";

type Props = {
  src: string;
  alt?: string;
  className?: string;
  /** max height utility já no className; este é o box wrapper */
  maxHeightClass?: string;
  compact?: boolean;
};

export function LazyGif({
  src,
  alt = "GIF",
  className,
  maxHeightClass = "max-h-52",
  compact = false,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [useVideo, setUseVideo] = useState(true);
  const [broken, setBroken] = useState(false);
  const { autoplayGifs } = useForumTheme();
  const [requested, setRequested] = useState<string | null>(null);
  const canPlay = autoplayGifs || requested === src;

  const light = lightenGifUrl(src);
  const mp4 = gifMp4Url(src);
  const tiny = gifTinyPreviewUrl(src);
  const mediaSize = compact ? "block h-auto w-auto max-w-full object-contain" : "h-full w-full object-cover";

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    // Sem suporte a IntersectionObserver — ativa sem esperar viewport
    if (typeof IntersectionObserver === "undefined") {
      queueMicrotask(() => setActive(true));
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting || e.intersectionRatio > 0) {
            setActive(true);
            io.disconnect();
            break;
          }
        }
      },
      { root: null, rootMargin: "240px 0px", threshold: 0.01 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={rootRef}
      className={cn(
        "relative overflow-hidden bg-neutral-100 dark:bg-zinc-900",
        "content-visibility-auto",
        compact && "w-fit max-w-[min(100%,14rem)]",
        !autoplayGifs && "min-h-12 min-w-[min(100%,9rem)]",
        maxHeightClass,
        className
      )}
      style={{ contentVisibility: "auto", containIntrinsicSize: compact ? "auto 72px" : "200px 200px" }}
    >
      {/* Placeholder estático barato (não anima) até o viewport */}
      {!autoplayGifs && (
        <button type="button"
          className={cn(
            "z-10 min-h-10 rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2",
            canPlay ? "absolute right-1.5 top-1.5 bg-black/75 text-white" : "relative m-1 text-[var(--text-primary)]",
          )}
          onClick={(event) => {
            event.stopPropagation();
            setRequested(canPlay ? null : src);
            if (!canPlay) setActive(true);
          }}>
          {canPlay ? "Pausar GIF" : "Reproduzir GIF"}
        </button>
      )}
      {canPlay && !active && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={tiny}
          alt=""
          aria-hidden
          className={cn(
            mediaSize, "opacity-80 blur-[1px]",
            maxHeightClass
          )}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
        />
      )}

      {canPlay && active && !broken && useVideo && mp4 ? (
        <video
          src={mp4}
          className={cn(mediaSize, maxHeightClass)}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          onError={() => setUseVideo(false)}
          aria-label={alt}
        />
      ) : null}

      {canPlay && active && !broken && (!useVideo || !mp4) ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={light}
          alt={alt}
          className={cn(mediaSize, maxHeightClass)}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          onError={() => {
            if (light !== src) {
              // último recurso: URL original
              setBroken(true);
            }
          }}
        />
      ) : null}

      {canPlay && active && broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          className={cn(mediaSize, maxHeightClass)}
          loading="lazy"
          decoding="async"
        />
      ) : null}

      {canPlay && <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
        GIF
      </span>}
    </div>
  );
}
