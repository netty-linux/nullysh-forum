"use client";

import dynamic from "next/dynamic";
import { FeedTimeline } from "@/components/feed-timeline";
import { useAuth } from "@/hooks/use-auth";
import { useSyncExternalStore } from "react";

const DesktopComposer = dynamic(() => import("@/components/feed-post-composer").then((m) => m.FeedPostComposer), { ssr: false });
const desktopQuery = "(min-width: 768px)";
function subscribeDesktop(update: () => void) {
  const query = window.matchMedia(desktopQuery);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}
const desktopSnapshot = () => window.matchMedia(desktopQuery).matches;
const serverSnapshot = () => false;

export default function FeedPage() {
  const { user } = useAuth();
  const desktop = useSyncExternalStore(subscribeDesktop, desktopSnapshot, serverSnapshot);
  return (
    <div className="app-page mx-auto max-w-2xl px-4 pb-8 pt-4 sm:px-6 md:py-10">
      <div className="mb-4">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-black dark:text-zinc-50 md:text-3xl">
          Sua Liberdade
        </h1>
        <p className="mt-1.5 hidden text-sm text-neutral-500 md:block">
          Olá,{" "}
          <span className="font-semibold text-neutral-800 dark:text-zinc-200">
            {user?.name?.split(" ")[0]}
          </span>
          . O que está rolando?
        </p>
      </div>
      {desktop && <DesktopComposer user={user} />}
      <FeedTimeline />
    </div>
  );
}
