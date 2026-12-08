"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function NeonFeedLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return pathname === "/app" || pathname === "/app/saved" ? children : null;
}
