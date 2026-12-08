export type ForumTheme = "dark" | "light";
export type ForumThemePreference = ForumTheme | "system";
export const FORUM_THEME_KEY = "nullysh-forum-theme";
export const FORUM_COLOR_SCHEME = "(prefers-color-scheme: dark)";

export function isForumPath(path: string | null) {
  return path === "/app" || Boolean(path?.startsWith("/app/"));
}

export function parseForumTheme(value: unknown, fallback: ForumThemePreference = "dark"): ForumThemePreference {
  return value === "light" || value === "dark" || value === "system" ? value : fallback;
}

export function resolveForumTheme(preference: ForumThemePreference, systemDark: boolean): ForumTheme {
  return preference === "system" ? systemDark ? "dark" : "light" : preference;
}

// Fixed, local script runs before the app paints, so a saved preference never flashes dark.
export const FORUM_THEME_BOOTSTRAP = '(()=>{const p=location.pathname;if(p!=="/app"&&!p.startsWith("/app/"))return;let t="dark";try{const v=localStorage.getItem(' + JSON.stringify(FORUM_THEME_KEY) + ');if(v==="light"||(v==="system"&&!matchMedia(' + JSON.stringify(FORUM_COLOR_SCHEME) + ').matches))t="light"}catch{}const h=document.documentElement;h.classList.toggle("dark",t==="dark");h.dataset.theme=t;h.dataset.forumTheme=t})()';
