import type { Post } from "./types";

export const DISCOVERY_BATCH = 20;

export function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

export function searchTerms(query: string) {
  return normalizeSearch(query).replace(/^@/, "").split(/\s+/).filter(Boolean);
}

export function includesTerms(value: string, terms: readonly string[]) {
  if (!terms.length) return true;
  const text = normalizeSearch(value);
  return terms.every((term) => text.includes(term));
}

type IndexRow = {
  id: string;
  href: string;
  host: string;
  postId: string;
  authorName: string;
  context: string;
};

const linkPattern = /\bhttps?:\/\/[^\s<>"']+/giu;

function trimEndOfLink(url: string) {
  const cleaned = url.replace(/[.,!?;:]+$/, "");
  const counts = [...cleaned].reduce(
    (pair, char) => {
      if (char === "(") pair[0]++;
      else if (char === ")") pair[1]++;
      return pair;
    },
    [0, 0],
  );
  return counts[1] > counts[0] ? cleaned.replace(/\)+$/, (tail) => tail.slice(0, -Math.min(tail.length, counts[1] - counts[0]))) : cleaned;
}

/** Read user-shared URLs only. No previews, requests, inference, or hidden post data. */
export function indexSharedLinks(visiblePosts: readonly Post[]) {
  const links = new Map<string, IndexRow>();
  for (const post of visiblePosts) {
    const matches = post.content.match(linkPattern);
    if (!matches) continue;
    const context =
      post.title?.trim() ||
      post.content.replace(linkPattern, "").replace(/\s+/g, " ").trim();
    for (const match of matches) {
      try {
        const parsed = new URL(trimEndOfLink(match));
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") continue;
        if (parsed.username || parsed.password) continue;
        const href = parsed.href;
        parsed.hash = "";
        if (links.has(parsed.href)) continue;
        links.set(parsed.href, {
          id: parsed.href,
          href,
          host: parsed.hostname.replace(/^www\./, ""),
          postId: post.id,
          authorName: post.authorName,
          context: context.slice(0, 220),
        });
      } catch {
        // A malformed URL remains plain text in the original post.
      }
    }
  }
  return [...links.values()];
}
