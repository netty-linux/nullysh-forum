"use client";

import { usePathname } from "next/navigation";
import { MotionConfig } from "motion/react";
import { createContext, type ReactNode, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuthStore } from "@/lib/auth-store";
import { forumSettingsFor, useForumSettings } from "@/lib/forum-settings";
import type { ForumSettings } from "@/lib/forum-settings-model";
import {
  FORUM_COLOR_SCHEME, FORUM_THEME_KEY, isForumPath, parseForumTheme, resolveForumTheme,
  type ForumTheme, type ForumThemePreference,
} from "@/lib/forum-theme";
import "./forum-motion.css";

const ThemeContext = createContext<{
  theme: ForumTheme;
  preference: ForumThemePreference;
  setPreference: (next: ForumThemePreference) => void;
  toggle: () => void;
  reduceMotion: boolean;
  autoplayGifs: boolean;
} | null>(null);

function storedTheme(fallback: ForumThemePreference): ForumThemePreference {
  try {
    return parseForumTheme(localStorage.getItem(FORUM_THEME_KEY), fallback);
  } catch {
    return fallback;
  }
}

function applyTheme(theme: ForumTheme, forum: boolean) {
  const html = document.documentElement;
  const active = forum ? theme : "dark";
  html.classList.toggle("dark", active === "dark");
  html.dataset.theme = active;
  if (forum) html.dataset.forumTheme = active;
  else delete html.dataset.forumTheme;
}

function subscribeReducedMotion(update: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}
const reducedMotionSnapshot = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function ThemeProvider({ children, hostedSettings }: { children: ReactNode; hostedSettings?: ForumSettings }) {
  const pathname = usePathname();
  const forum = isForumPath(pathname);
  const userId = useAuthStore((s) => s.currentUserId);
  const localSettings = useForumSettings((s) => forumSettingsFor(s.byAccount, userId));
  const settings = hostedSettings ?? localSettings;
  const systemReducedMotion = useSyncExternalStore(subscribeReducedMotion, reducedMotionSnapshot, () => false);
  const reduceMotion = forum && (settings.reducedMotion || systemReducedMotion);
  const autoplayGifs = !forum || settings.autoplayGifs;
  const choiceRef = useRef<ForumThemePreference>("dark");
  const [preference, setChoice] = useState<ForumThemePreference>("dark");
  const [theme, setTheme] = useState<ForumTheme>("dark");

  useLayoutEffect(() => {
    const media = window.matchMedia(FORUM_COLOR_SCHEME);
    function apply(next: ForumThemePreference) {
      choiceRef.current = next;
      setChoice(next);
      const resolved = resolveForumTheme(next, media.matches);
      setTheme(resolved);
      applyTheme(resolved, forum);
    }
    function sync() { apply(storedTheme(choiceRef.current)); }
    function onStorage(event: StorageEvent) {
      if (event.key === FORUM_THEME_KEY || event.key === null) apply(storedTheme("dark"));
    }
    function onSystem() {
      if (choiceRef.current === "system") apply("system");
    }
    sync();
    window.addEventListener("storage", onStorage);
    media.addEventListener("change", onSystem);
    return () => {
      window.removeEventListener("storage", onStorage);
      media.removeEventListener("change", onSystem);
    };
  }, [forum]);

  useLayoutEffect(() => {
    if (!hostedSettings && document.querySelector("[data-hosted-forum]")) return;
    document.documentElement.toggleAttribute("data-forum-reduced-motion", reduceMotion);
    return () => document.documentElement.removeAttribute("data-forum-reduced-motion");
  }, [reduceMotion, hostedSettings]);

  function setPreference(next: ForumThemePreference) {
    choiceRef.current = next;
    try { localStorage.setItem(FORUM_THEME_KEY, next); } catch { /* Keep the choice for this session. */ }
    const resolved = resolveForumTheme(next, window.matchMedia(FORUM_COLOR_SCHEME).matches);
    applyTheme(resolved, forum);
    setTheme(resolved);
    setChoice(next);
  }

  function toggle() { setPreference(theme === "light" ? "dark" : "light"); }

  return <ThemeContext.Provider value={{ theme, preference, setPreference, toggle, reduceMotion, autoplayGifs }}>
    <MotionConfig reducedMotion={reduceMotion ? "always" : "user"}>{children}</MotionConfig>
  </ThemeContext.Provider>;
}

export function useForumTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useForumTheme requires ThemeProvider");
  return context;
}
