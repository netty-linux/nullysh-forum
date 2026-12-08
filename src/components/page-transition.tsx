"use client";

import { useForumTheme } from "@/components/theme-provider";
import { motion, useReducedMotion } from "motion/react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";

function PageTransitionInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const systemReduced = useReducedMotion();
  const { reduceMotion } = useForumTheme();
  const reduce = systemReduced || reduceMotion;
  // A moving ancestor distorts the feed anchor while Next restores navigation.
  const stableFeed = pathname === "/app";
  // Inclui query (?post=, ?id=) para reanimar deep-links da mesma rota
  const routeKey = `${pathname}?${searchParams.toString()}`;

  return (
    <motion.div
      key={routeKey}
      initial={reduce ? false : stableFeed ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.992 }}
      animate={stableFeed ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
      transition={
        reduce
          ? { duration: 0 }
          : { duration: stableFeed ? 0.16 : 0.22, ease: "easeOut" }
      }
      className="min-h-0 flex-1"
    >
      {children}
    </motion.div>
  );
}

export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-0 flex-1" aria-busy="true" />}>
      <PageTransitionInner>{children}</PageTransitionInner>
    </Suspense>
  );
}
