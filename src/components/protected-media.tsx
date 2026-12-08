"use client";

import { cn } from "@/lib/utils";
import { Lock } from "@phosphor-icons/react";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";

type Props = {
  src: string;
  alt?: string;
  className?: string;
  protect?: boolean;
  locked?: boolean;
  children?: ReactNode;
};

// Reserve a stable frame before download. Older posts do not carry image dimensions,
// so fit the whole image into the same 16:9 frame the editor uses by default.
const frame =
  "relative aspect-video max-h-[min(480px,70svh)] w-full overflow-hidden bg-[var(--surface)]";
const pending = new Map<Element, () => void>();
let observer: IntersectionObserver | undefined;

function observeNearby(target: Element, reveal: () => void) {
  if (typeof IntersectionObserver === "undefined") {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) reveal();
    });
    return () => { cancelled = true; };
  }

  observer ??= new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const show = pending.get(entry.target);
      observer?.unobserve(entry.target);
      pending.delete(entry.target);
      show?.();
    }
  }, { rootMargin: "144px 0px" });

  pending.set(target, reveal);
  observer.observe(target);
  return () => {
    observer?.unobserve(target);
    pending.delete(target);
  };
}

function blockEvent(e: { preventDefault: () => void; stopPropagation: () => void }) {
  e.preventDefault();
  e.stopPropagation();
}

function blockSaveShortcut(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") blockEvent(e);
}

function ProtectedCanvas({
  src, alt, boxRef,
}: { src: string; alt: string; boxRef: RefObject<HTMLDivElement | null> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = failedSrc === src;

  useEffect(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box || !src) return;

    const img = new Image();
    img.decoding = "async";
    if (!src.startsWith("data:") && !src.startsWith("blob:")) img.crossOrigin = "anonymous";
    let active = true;
    let resize: ResizeObserver | undefined;
    let lastSize = "";
    canvas.style.visibility = "hidden";

    function paint() {
      if (!active || !img.naturalWidth || !canvas || !box) return;
      const scale = Math.min(1, box.clientWidth / img.naturalWidth, box.clientHeight / img.naturalHeight);
      if (scale <= 0) return;
      const width = Math.max(1, Math.round(img.naturalWidth * scale));
      const height = Math.max(1, Math.round(img.naturalHeight * scale));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const size = width + ":" + height + ":" + dpr;
      if (lastSize === size) return;
      lastSize = size;

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = width + "px";
      canvas.style.height = height + "px";
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.style.visibility = "visible";
    }

    img.onload = () => {
      if (!active) return;
      paint();
      setFailedSrc((previous) => previous === src ? null : previous);
      // Repaint the existing decoded image on resize; never start a second download.
      if (typeof ResizeObserver !== "undefined") {
        resize = new ResizeObserver(paint);
        resize.observe(box);
      }
    };
    img.onerror = () => { if (active) setFailedSrc(src); };
    img.src = src;
    return () => {
      active = false;
      img.onload = null;
      img.onerror = null;
      resize?.disconnect();
    };
  }, [src, boxRef]);

  return (
    <div
      className="absolute inset-0 flex items-center justify-center"
      role="img"
      aria-label={alt || "Mídia do post"}
      style={failed ? {
        backgroundImage: `url(${JSON.stringify(src)})`,
        backgroundSize: "contain",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      } : undefined}
    >
      <canvas ref={canvasRef} className="max-h-full max-w-full" aria-hidden />
    </div>
  );
}

/** UI download guard; authorization still belongs to the server. */
export function ProtectedMedia({ src, alt = "", className, protect = true, locked = false, children }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [nearby, setNearby] = useState(false);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || locked || nearby || !src) return;
    return observeNearby(box, () => setNearby(true));
  }, [locked, nearby, src]);

  if (locked) {
    // A locked attachment never emits the real URL in the DOM or requests it.
    return (
      <div data-media-frame className={cn(frame, "flex items-center justify-center", className)}
        onContextMenu={blockEvent} onDragStart={blockEvent}>
        <div className="flex flex-col items-center gap-2 p-8 text-neutral-500 dark:text-neutral-400">
          <Lock size={28} weight="bold" aria-hidden />
          <span className="text-[13px] font-medium">Mídia exclusiva VIP</span>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={boxRef}
      data-media-frame
      className={cn(frame, protect && "select-none", className)}
      onContextMenu={protect ? blockEvent : undefined}
      onDragStart={protect ? blockEvent : undefined}
      onCopy={protect ? blockEvent : undefined}
      onKeyDown={protect ? blockSaveShortcut : undefined}
      style={protect ? { WebkitTouchCallout: "none" } : undefined}
    >
      {nearby && src ? (
        protect ? (
          <ProtectedCanvas src={src} alt={alt} boxRef={boxRef} />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={alt} decoding="async" draggable={false}
            className="absolute inset-0 h-full w-full object-contain object-center" />
        )
      ) : null}
      {protect ? (
        <div
          className="absolute inset-0 z-[2] cursor-default"
          aria-hidden
          onMouseDown={(e) => { if (e.button === 1 || e.button === 2) blockEvent(e); }}
          onAuxClick={blockEvent}
        />
      ) : null}
      {children ? <div className="absolute bottom-2 right-2 z-[3]">{children}</div> : null}
    </div>
  );
}
