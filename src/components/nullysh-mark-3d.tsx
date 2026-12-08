"use client";

import { useEffect, useRef } from "react";

// Contour traced from the supplied mark. The rings share it, so the side wall
// follows the actual cutout rather than a stack of offset copies.
const OUTLINE = "M 704 346 C 774 346 831 402 831 474 C 831 543 782 584 716 600 C 650 616 613 646 600 699 C 583 758 622 810 679 818 C 733 827 771 806 810 763 C 843 725 877 704 918 704 C 991 704 1051 763 1051 837 C 1051 910 994 969 921 969 C 875 969 844 948 815 917 C 784 883 754 855 711 855 C 660 855 629 880 598 916 C 568 951 539 970 493 971 C 419 972 360 913 360 838 C 360 768 414 715 481 705 C 538 695 575 674 592 627 C 610 579 592 548 580 511 C 556 436 619 346 704 346 Z";
const MID_X = 705.5;
const MID_Y = 658.5;
const SIZE = 760;
type Point = { x: number; y: number; z: number };
const SECTIONS = [[8, -39], [0, -31], [0, 31], [8, 39]];

function shade(v: number) {
  const n = Math.max(8, Math.min(90, Math.round(v)));
  return "rgb(" + n + " " + n + " " + (n + 2) + ")";
}

export default function NullyshMark3D({ className }: { className?: string }) {
  const root = useRef<HTMLSpanElement>(null);
  const contour = useRef<SVGPathElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const stage = root.current;
    const element = canvas.current;
    const svg = contour.current;
    if (!stage || !element || !svg) return;
    const ctx = element.getContext("2d");
    if (!ctx) return;
    const count = 132;
    const length = svg.getTotalLength();
    if (!length) return;
    const outline = Array.from({ length: count }, (_, i) => svg.getPointAtLength((i / count) * length));
    const rings = SECTIONS.map(([inset, z]) =>
      outline.map((p, i): Point => {
        const a = outline[(i - 1 + count) % count];
        const b = outline[(i + 1) % count];
        const mag = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        return { x: p.x - MID_X - inset * (b.y - a.y) / mag, y: p.y - MID_Y + inset * (b.x - a.x) / mag, z };
      }),
    );

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let started = 0;
    let visible = true;
    const duration = 4600;
    function draw(elapsed: number) {
      if (!ctx || !element) return;
      const t = Math.min(1, elapsed / duration);
      const envelope = Math.sin(Math.PI * t);
      const ax = 0.15 + Math.sin(t * Math.PI * 2) * 0.15 * envelope;
      const ay = -0.21 + Math.sin(t * Math.PI * 2 - 0.5) * 0.59 * envelope;
      const az = -0.04 + Math.sin(t * Math.PI * 2) * 0.08 * envelope;
      const [cx, sx, cy, sy, cz, sz] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay), Math.cos(az), Math.sin(az)];
      function rotate(p: Point): Point {
        const y = p.y * cx - p.z * sx;
        const z = p.y * sx + p.z * cx;
        const x = p.x * cy + z * sy;
        return { x: x * cz - y * sz, y: x * sz + y * cz, z: -p.x * sy + z * cy };
      }
      const projected = rings.map((ring) => ring.map(rotate));
      ctx.setTransform(element.width / SIZE, 0, 0, element.height / SIZE, element.width / 2, element.height / 2);
      ctx.clearRect(-SIZE / 2, -SIZE / 2, SIZE, SIZE);
      function polygon(vertices: Point[], fill: string | CanvasGradient, seam = false) {
        if (!ctx) return;
        ctx.beginPath();
        ctx.moveTo(vertices[0].x, vertices[0].y);
        for (const p of vertices.slice(1)) ctx.lineTo(p.x, p.y);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        if (seam) { ctx.strokeStyle = fill; ctx.lineWidth = 1.4; ctx.stroke(); }
      }
      polygon(projected[0], "#171719");
      const walls = [];
      for (let j = 0; j < projected.length - 1; j++) {
        for (let i = 0; i < count; i++) {
          const k = (i + 1) % count;
          const [a, b, c, d] = [projected[j][i], projected[j][k], projected[j + 1][k], projected[j + 1][i]];
          const [ux, uy, uz] = [b.x - a.x, b.y - a.y, b.z - a.z];
          const [vx, vy, vz] = [d.x - a.x, d.y - a.y, d.z - a.z];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          if (nz <= 0) continue;
          const light = Math.max(0, (-0.45 * nx - 0.65 * ny + 0.38 * nz) / (Math.hypot(nx, ny, nz) || 1));
          walls.push({ points: [a,b,c,d], light: shade((j === 1 ? 21 : 31) + 49 * light), depth: (a.z+b.z+c.z+d.z)/4 });
        }
      }
      walls.sort((a,b) => a.depth - b.depth);
      for (const wall of walls) polygon(wall.points, wall.light, true);
      const face = ctx.createLinearGradient(-210, -290, 240, 280);
      face.addColorStop(0, "#28282b");
      face.addColorStop(0.47, "#18181a");
      face.addColorStop(1, "#0c0c0e");
      polygon(projected[3], face);
    }

    function tick(now: number) {
      if (!started) started = now;
      draw(now - started);
      frame = now - started < duration ? requestAnimationFrame(tick) : 0;
    }
    function play() {
      if (frame || motion.matches || !visible || document.hidden) return;
      started = 0;
      frame = requestAnimationFrame(tick);
    }
    function resize() {
      if (!element || !stage) return;
      const size = Math.min(440, Math.max(96, Math.round(stage.clientWidth * Math.min(2, window.devicePixelRatio))));
      element.width = size;
      element.height = size;
      draw(duration);
      stage.dataset.rendered = "true";
    }
    function stop() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      draw(duration);
    }
    function sync() { if (motion.matches || document.hidden) stop(); }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) stop();
    });
    const sizing = new ResizeObserver(resize);
    observer.observe(stage);
    sizing.observe(stage);
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    stage.addEventListener("pointerenter", play);
    resize();
    play();
    return () => {
      cancelAnimationFrame(frame);
      sizing.disconnect();
      observer.disconnect();
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
      stage.removeEventListener("pointerenter", play);
      delete stage.dataset.rendered;
    };
  }, []);

  return (
    <span ref={root} className={className} data-nullysh-mark aria-hidden="true">
      <svg viewBox="325 278 760 760" focusable="false" data-mark-fallback>
        <path ref={contour} fill="#171719" d={OUTLINE} />
      </svg>
      <canvas ref={canvas} width={1} height={1} data-mark-canvas />
    </span>
  );
}
