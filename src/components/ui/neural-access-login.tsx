"use client";

import { Pause, Play } from "@phosphor-icons/react";
import Image from "next/image";
import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import styles from "./neural-access-login.module.css";

export function NeuralAccessStage() {
  const id = useId();
  const art = useRef<SVGSVGElement>(null);
  const raf = useRef(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  function resetPosition() {
    cancelAnimationFrame(raf.current);
    art.current?.style.removeProperty("--glob-x");
    art.current?.style.removeProperty("--glob-y");
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (paused || event.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width - .5) * 28;
    const y = ((event.clientY - bounds.top) / bounds.height - .5) * 22;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      art.current?.style.setProperty("--glob-x", x + "px");
      art.current?.style.setProperty("--glob-y", y + "px");
    });
  }

  return (
    <div className={styles.stage} data-access-stage data-paused={paused} onPointerMove={move} onPointerLeave={resetPosition}>
      <div className={styles.wordmark}>
        <Image src="/images/brusha/nullysh-access-brand.jpg" alt="Nullysh" width={1792} height={1008} unoptimized />
      </div>
      <svg ref={art} className={styles.art} viewBox="0 0 480 394" aria-hidden="true" focusable="false">
        <defs>
          <filter id={id + "-join"} x="-20%" y="-25%" width="140%" height="150%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation="10" />
            <feColorMatrix mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 23 -10" />
          </filter>
          <mask id={id + "-shape"} maskUnits="userSpaceOnUse" x="0" y="0" width="480" height="394" style={{ maskType: "alpha" }}>
            <g fill="white" filter={`url("#${id}-join")`}>
              <g className={styles.clusters}>
                <ellipse className={styles.globA} data-access-glob cx="245" cy="112" rx="64" ry="67" />
                <ellipse className={styles.globB} data-access-glob cx="177" cy="218" rx="70" ry="72" />
                <ellipse className={styles.globC} data-access-glob cx="288" cy="231" rx="63" ry="62" />
                <ellipse className={styles.globD} data-access-glob cx="347" cy="155" rx="16" ry="18" />
                <ellipse className={styles.globE} data-access-glob cx="111" cy="157" rx="15" ry="15" />
              </g>
            </g>
          </mask>
          <linearGradient id={id + "-material"} x1="14%" x2="87%" y1="5%" y2="100%">
            <stop stopColor="#d2e3eb" />
            <stop offset=".27" stopColor="#839eaf" />
            <stop offset=".54" stopColor="#384854" />
            <stop offset=".74" stopColor="#171a1d" />
            <stop offset=".88" stopColor="#3c4750" />
            <stop offset="1" stopColor="#859aab" />
          </linearGradient>
          <radialGradient id={id + "-shine"}>
            <stop stopColor="#e8f1f3" stopOpacity=".86" />
            <stop offset="1" stopColor="#e8f1f3" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={id + "-shadow"}>
            <stop stopColor="#151b21" stopOpacity=".8" />
            <stop offset="1" stopColor="#151b21" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="239" cy="337" rx="149" ry="32" fill={`url("#${id}-shadow")`} />
        <g mask={`url("#${id}-shape")`}>
          <rect width="480" height="394" fill={`url("#${id}-material")`} />
          <ellipse cx="221" cy="84" rx="91" ry="43" fill={`url("#${id}-shine")`} transform="rotate(-27 221 84)" />
          <ellipse cx="174" cy="175" rx="82" ry="43" fill={`url("#${id}-shine")`} transform="rotate(-32 174 175)" opacity=".48" />
          <ellipse cx="306" cy="240" rx="84" ry="56" fill={`url("#${id}-shadow")`} opacity=".52" />
          <ellipse cx="304" cy="268" rx="95" ry="38" fill={`url("#${id}-shine")`} opacity=".37" />
        </g>
      </svg>
      <p className={styles.caption}>Um lugar para o que vale guardar.</p>
      <button className={styles.motionControl} type="button" aria-label={paused ? "Retomar animação" : "Pausar animação"}
        onClick={() => { resetPosition(); setPaused(!paused); }}>
        {paused ? <Play size={17} weight="fill" aria-hidden /> : <Pause size={17} weight="fill" aria-hidden />}
      </button>
    </div>
  );
}

export function NeuralMercuryDrop() {
  const id = useId();
  return (
    <svg className={styles.buttonGoo} viewBox="0 0 320 76" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <filter id={id} x="-20%" y="-50%" width="140%" height="200%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="4" />
          <feColorMatrix mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -8" />
        </filter>
      </defs>
      <g filter={`url("#${id}")`} fill="currentColor">
        <rect x="1" y="14" width="318" height="48" rx="24" />
        <ellipse className={styles.drop} data-mercury-drop cx="254" cy="48" rx="21" ry="20" />
      </g>
    </svg>
  );
}
