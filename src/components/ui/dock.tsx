"use client";

import { motion, useMotionValue, useMotionValueEvent, useSpring, useTransform, type MotionValue } from "motion/react";
import { cloneElement, createContext, useContext, useEffect, useRef, type ComponentPropsWithoutRef, type PointerEvent, type ReactElement, type ReactNode, type RefObject } from "react";
import styles from "./dock.module.css";

// The Ibelick dock's triangular 40 → 80 → 40 response and spring, adapted
// to move the row with transforms rather than forcing layout every frame.
const SPRING = { mass: 0.1, stiffness: 150, damping: 12 };
const DISTANCE = 150;
const GROWTH = 40;
type Slot = { element: HTMLElement; center: number; width: number; divider: boolean };
type Geometry = { slots: Slot[]; left: number; panelWidth: number; room: number };
type Pose = { x: number; widthScale: number; artScale: number; lift: number };
type Wave = { slots: Map<HTMLElement, Pose>; stretch: number };
const REST: Pose = { x: 0, widthScale: 1, artScale: 1, lift: 0 };
const EMPTY: Wave = { slots: new Map(), stretch: 1 };
const DockWave = createContext<MotionValue<Wave> | null>(null);

function expansion(geometry: Geometry, center: number, strength: number) {
  const extra = geometry.slots.map((slot) => slot.divider ? 0 :
    GROWTH * strength * Math.max(0, 1 - Math.abs(center - slot.center) / DISTANCE));
  const sum = extra.reduce((a, b) => a + b, 0);
  const total = Math.min(sum, geometry.room);
  return { extra: extra.map((n) => sum > 0 ? n * total / sum : 0), total };
}

function layout(geometry: Geometry, pointer: number, strength: number): Wave {
  if (strength <= 0.001 || !geometry.slots.length || geometry.room <= 0) return EMPTY;

  // Find the resting coordinate whose *expanded* coordinate matches the
  // cursor. This prevents growth from pushing the selected tile away.
  let low = pointer - GROWTH * 2;
  let high = pointer + GROWTH * 2;
  function shownAt(center: number) {
    const { extra, total } = expansion(geometry, center, strength);
    const left = geometry.slots.reduce((offset, slot, i) => {
      if (slot.divider) return offset;
      const portion = Math.max(0, Math.min(1, (center - slot.center) / slot.width + 0.5));
      return offset + extra[i] * portion;
    }, 0);
    return center + left - total / 2;
  }
  for (let i = 0; i < 12; i++) {
    const mid = (low + high) / 2;
    if (shownAt(mid) < pointer) low = mid;
    else high = mid;
  }

  const { extra, total } = expansion(geometry, (low + high) / 2, strength);
  let position = -total / 2;
  const slots = new Map<HTMLElement, Pose>();
  geometry.slots.forEach((slot, i) => {
    const growth = extra[i];
    slots.set(slot.element, {
      x: position + growth / 2,
      widthScale: 1 + growth / slot.width,
      artScale: 1 + growth * 0.019,
      lift: -growth * 0.32,
    });
    position += growth;
  });
  return { slots, stretch: 1 + total / geometry.panelWidth };
}

export function Dock({ children, stretch, reduced, suspendMagnification = false, ...props }: ComponentPropsWithoutRef<"nav"> & { stretch: MotionValue<number>; reduced: boolean; suspendMagnification?: boolean }) {
  const nav = useRef<HTMLElement>(null);
  const geometry = useMotionValue<Geometry>({ slots: [], left: 0, panelWidth: 1, room: 0 });
  const pointer = useSpring(0, SPRING);
  const strength = useSpring(0, SPRING);
  const wave = useTransform(() => {
    const g = geometry.get();
    return layout(g, pointer.get(), strength.get());
  });
  useMotionValueEvent(wave, "change", (value) => stretch.set(value.stretch));

  useEffect(() => {
    return () => stretch.set(1);
  }, [stretch]);

  useEffect(() => {
    if (!reduced && !suspendMagnification) return;
    if (nav.current) delete nav.current.dataset.dockTracking;
    if (reduced) strength.jump(0);
    else strength.set(0);
  }, [reduced, suspendMagnification, strength]);

  function move(event: PointerEvent<HTMLElement>) {
    if (reduced || suspendMagnification || event.pointerType !== "mouse") return;
    if (!event.currentTarget.dataset.dockTracking) {
      const row = event.currentTarget;
      const bounds = row.getBoundingClientRect();
      const panel = row.closest<HTMLElement>("[data-dock-panel]");
      const panelWidth = panel?.offsetWidth || bounds.width;
      const slots = Array.from(row.querySelectorAll<HTMLElement>("[data-dock-slot],[data-dock-divider]"), (element) => {
        const box = element.getBoundingClientRect();
        return { element, center: box.left + box.width / 2 - bounds.left, width: box.width || 1, divider: element.hasAttribute("data-dock-divider") };
      });
      geometry.set({ slots, left: bounds.left, panelWidth, room: Math.max(0, document.documentElement.clientWidth - panelWidth - 16) });
      // Snap only after the previous wave has fully receded.
      if (strength.get() < 0.015) pointer.jump(event.clientX - bounds.left);
      row.dataset.dockTracking = "true";
      strength.set(1);
    }
    pointer.set(event.clientX - geometry.get().left);
  }
  function reset() {
    if (nav.current) delete nav.current.dataset.dockTracking;
    strength.set(0);
  }

  useEffect(() => {
    function stop() {
      if (nav.current) delete nav.current.dataset.dockTracking;
      strength.jump(0);
    }
    function leaveIfOutside(event: globalThis.PointerEvent) {
      const row = nav.current;
      if (row?.dataset.dockTracking && event.target instanceof Node && !row.contains(event.target)) {
        delete row.dataset.dockTracking;
        strength.set(0);
      }
    }
    window.addEventListener("pointermove", leaveIfOutside, { passive: true });
    window.addEventListener("resize", stop);
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("pointermove", leaveIfOutside);
      window.removeEventListener("resize", stop);
      window.removeEventListener("blur", stop);
    };
  }, [strength]);

  return (
    <nav {...props} ref={nav} className={styles.row} onPointerEnter={move} onPointerMove={move}
      onPointerLeave={reset} onPointerCancel={reset}>
      <DockWave.Provider value={wave}>{children}</DockWave.Provider>
    </nav>
  );
}

function usePose(ref: RefObject<HTMLElement | null>) {
  const source = useContext(DockWave);
  if (!source) throw new Error("O item precisa estar dentro de Dock.");
  return useTransform(source, (wave) => ref.current ? wave.slots.get(ref.current) ?? REST : REST);
}

export function DockDivider({ className }: { className: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const pose = usePose(ref);
  const x = useTransform(pose, (value) => value.x);
  return <span ref={ref} data-dock-divider className={className} aria-hidden><motion.span style={{ x }} /></span>;
}

export function DockItem({ children, label, active, suppressLabel }: {
  children: ReactElement<{ children?: ReactNode }>;
  label: string;
  active?: boolean;
  suppressLabel?: boolean;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const pose = usePose(slot);
  const x = useTransform(pose, (v) => v.x);
  const scaleX = useTransform(pose, (v) => v.widthScale);
  const artX = useTransform(pose, (v) => v.artScale / v.widthScale);
  const artY = useTransform(pose, (v) => v.artScale);
  const y = useTransform(pose, (v) => v.lift);
  const labelY = useTransform(pose, (v) => v.lift * 3.44);

  return (
    <div ref={slot} className={styles.slot} data-dock-slot data-active={active || undefined}
      data-tooltip-disabled={suppressLabel || undefined}>
      <motion.div className={styles.hitbox} style={{ x, scaleX }}>
        {cloneElement(children, {
          children: (
            <motion.span className={styles.visual} data-dock-visual aria-hidden
              style={{ scaleX: artX, scaleY: artY, y }}>
              <span data-dock-face className={styles.face}>{children.props.children}</span>
            </motion.span>
          ),
        })}
      </motion.div>
      {active && <motion.span aria-hidden className={styles.activeDot} style={{ x }} />}
      <motion.span data-dock-label aria-hidden className={styles.tooltip} style={{ x, y: labelY }}>
        <span>{label}</span>
      </motion.span>
    </div>
  );
}
