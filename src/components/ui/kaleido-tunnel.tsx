"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { FRAGMENT, VERTEX } from "./kaleido-tunnel-shader";

const PORTAL_IMAGE = "/images/archive/nullysh-portal-lima.webp";

function setup(g: WebGL2RenderingContext, image: HTMLImageElement) {
  const program = g.createProgram();
  const buffer = g.createBuffer();
  const texture = g.createTexture();
  const shaders: WebGLShader[] = [];
  const dispose = () => {
    for (const shader of shaders) g.deleteShader(shader);
    g.deleteBuffer(buffer);
    g.deleteProgram(program);
    g.deleteTexture(texture);
  };
  if (!program || !buffer || !texture) { dispose(); return; }
  for (const [type, source] of [[g.VERTEX_SHADER, VERTEX], [g.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = g.createShader(type);
    if (!shader) { dispose(); return; }
    shaders.push(shader);
    g.shaderSource(shader, source);
    g.compileShader(shader);
    if (!g.getShaderParameter(shader, g.COMPILE_STATUS)) { dispose(); return; }
    g.attachShader(program, shader);
  }
  g.linkProgram(program);
  if (!g.getProgramParameter(program, g.LINK_STATUS)) { dispose(); return; }
  g.useProgram(program);
  g.bindBuffer(g.ARRAY_BUFFER, buffer);
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const position = g.getAttribLocation(program, "a_pos");
  g.enableVertexAttribArray(position);
  g.vertexAttribPointer(position, 2, g.FLOAT, false, 0, 0);
  g.activeTexture(g.TEXTURE0);
  g.bindTexture(g.TEXTURE_2D, texture);
  g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
  try {
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, image);
  } catch {
    dispose();
    return;
  }
  g.uniform1i(g.getUniformLocation(program, "u_art"), 0);
  const names = ["crop", "offset", "look", "time"] as const;
  const u = Object.fromEntries(names.map((name) => [name, g.getUniformLocation(program, "u_" + name)])) as Record<typeof names[number], WebGLUniformLocation | null>;
  return { dispose, u };
}

export function KaleidoTunnel({
  className,
  controlsClassName,
}: {
  className: string;
  controlsClassName: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const artwork = useRef<HTMLImageElement>(null);
  const pausedRef = useRef(false);
  const sync = useRef<() => void>(() => {});
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const cv = canvas.current;
    const host = cv?.parentElement?.parentElement;
    const picture = artwork.current;
    if (!cv || !host || !picture) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const g = cv.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!g) return;
    let pipeline: ReturnType<typeof setup>;
    let onScreen = false;
    let frame = 0;
    let last = 0;
    let time = 0;
    let cropX = 1;
    let cropY = 1;
    let alignX = 0.5;
    let quality = 0.66;
    let slow = 0;
    let count = 0;
    let aimX = 0;
    let aimY = 0;
    let lookX = 0;
    let lookY = 0;

    const canAnimate = () => Boolean(pipeline) && onScreen && !document.hidden && !motion.matches && !pausedRef.current;
    const draw = () => {
      if (!pipeline) return;
      const { u } = pipeline;
      g.uniform2f(u.crop, cropX, cropY);
      g.uniform2f(u.offset, (1 - cropX) * alignX, (1 - cropY) * 0.55);
      g.uniform2f(u.look, lookX, -lookY);
      g.uniform1f(u.time, time);
      g.drawArrays(g.TRIANGLES, 0, 3);
    };
    const resize = () => {
      if (!pipeline) return;
      const { width, height } = cv.getBoundingClientRect();
      const scale = Math.min(quality, 970 / Math.max(1, width), 480 / Math.max(1, height));
      const viewport = width / Math.max(1, height);
      const imageAspect = picture.naturalWidth / picture.naturalHeight;
      cropX = Math.min(1, viewport / imageAspect);
      cropY = Math.min(1, imageAspect / viewport);
      alignX = window.matchMedia("(max-width: 650px)").matches ? 0.70 : 0.5;
      cv.width = Math.max(1, Math.round(width * scale));
      cv.height = Math.max(1, Math.round(height * scale));
      g.viewport(0, 0, cv.width, cv.height);
      draw();
    };
    const tick = (now: number) => {
      frame = 0;
      if (!canAnimate()) return;
      const elapsed = last ? now - last : 16;
      const dt = Math.min(elapsed / 1000, 0.05);
      last = now;
      time += dt;
      const ease = 1 - Math.exp(-dt * 2.8);
      lookX += (aimX - lookX) * ease;
      lookY += (aimY - lookY) * ease;
      slow += elapsed;
      if (++count === 40) {
        if (slow / count > 29 && quality > 0.39) {
          quality = Math.max(0.39, quality * 0.85);
          resize();
        }
        count = 0;
        slow = 0;
      }
      draw();
      frame = requestAnimationFrame(tick);
    };
    const reconcile = () => {
      if (canAnimate() && !frame) {
        last = 0;
        frame = requestAnimationFrame(tick);
      } else if (!canAnimate() && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
        draw();
      }
    };
    const build = () => {
      if (pipeline || motion.matches || !picture.complete || picture.naturalWidth === 0 || g.isContextLost()) return;
      pipeline = setup(g, picture);
      setReady(Boolean(pipeline));
      resize();
      reconcile();
    };
    const lose = (event: Event) => {
      event.preventDefault();
      pipeline = undefined;
      setReady(false);
      reconcile();
    };
    const onMotion = () => {
      setReduced(motion.matches);
      if (!motion.matches) build();
      reconcile();
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType === "touch" || !canAnimate()) return;
      const rect = host.getBoundingClientRect();
      aimX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      aimY = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    };
    const leave = () => { aimX = 0; aimY = 0; };
    const intersection = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      reconcile();
    });
    const sizes = new ResizeObserver(resize);
    sizes.observe(cv);
    intersection.observe(host);
    picture.addEventListener("load", build);
    cv.addEventListener("webglcontextlost", lose);
    cv.addEventListener("webglcontextrestored", build);
    host.addEventListener("pointermove", move, { passive: true });
    host.addEventListener("pointerleave", leave);
    document.addEventListener("visibilitychange", reconcile);
    motion.addEventListener("change", onMotion);
    sync.current = reconcile;
    onMotion();
    return () => {
      cancelAnimationFrame(frame);
      sync.current = () => {};
      sizes.disconnect();
      intersection.disconnect();
      picture.removeEventListener("load", build);
      cv.removeEventListener("webglcontextlost", lose);
      cv.removeEventListener("webglcontextrestored", build);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", reconcile);
      motion.removeEventListener("change", onMotion);
      pipeline?.dispose();
    };
  }, []);

  return (
    <>
      <div className={className} aria-hidden="true">
        <Image ref={artwork} src={PORTAL_IMAGE} alt="" fill unoptimized preload />
        <canvas ref={canvas} data-tunnel-ready={ready && !reduced ? "true" : undefined} />
      </div>
      {ready && !reduced && (
        <button
          className={controlsClassName}
          type="button"
          onClick={() => {
            pausedRef.current = !paused;
            setPaused(!paused);
            sync.current();
          }}
        >
          {paused ? "Retomar animação" : "Pausar animação"}
        </button>
      )}
    </>
  );
}
