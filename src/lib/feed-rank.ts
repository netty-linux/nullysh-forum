/**
 * Ranqueamento do feed:
 * - Volume: log de engajamento
 * - Freshness: meia-vida suave
 * - Launch window: posts novos sobem ao topo por um curto período
 *   (mesmo neutros) para terem chance de engajamento
 */

import type { Post } from "./types";

/** Minutos em que posts novos têm prioridade alta no topo */
export const LAUNCH_WINDOW_MINUTES = 25;
/** Primeiros minutos com boost máximo (quase garantido no topo) */
const LAUNCH_PEAK_MINUTES = 8;
/**
 * Boost aditivo no pico — supera posts com bom engajamento antigo
 * (ex.: 1000L/300D ≈ score ~3–4 sem launch).
 */
const LAUNCH_BOOST_MAX = 14;

function likesOf(p: Pick<Post, "likes">): number {
  return Math.max(0, p.likes ?? 0);
}

function ageMinutes(createdAt: string, now: number): number {
  const t = new Date(createdAt).getTime();
  if (!Number.isFinite(t)) return Number.POSITIVE_INFINITY;
  return Math.max(0, (now - t) / 60_000);
}

/** Volume de curtidas e comentários, com retornos decrescentes. */
export function postVolumeScore(likes: number, comments: number): number {
  return Math.log10(Math.max(0, likes) + Math.max(0, comments) + 1) + 1;
}

/**
 * Freshness suave (meia-vida ~10h) — mantém posts recentes competitivos
 * depois da janela de lançamento.
 */
export function postFreshnessScore(createdAt: string, now = Date.now()): number {
  const ageH = ageMinutes(createdAt, now) / 60;
  if (!Number.isFinite(ageH)) return 1;
  return 1 + 1.4 * Math.exp(-ageH / 10);
}

/**
 * Boost de lançamento (aditivo):
 * - 0–8 min: boost máximo → sobe ao topo mesmo neutro
 * - 8–25 min: decai linearmente até 0
 * - depois: só volume × freshness
 *
 * o launch dá a “vitrine” inicial para engajar.
 */
export function postLaunchBoost(createdAt: string, now = Date.now()): number {
  const ageMin = ageMinutes(createdAt, now);
  if (ageMin >= LAUNCH_WINDOW_MINUTES) return 0;

  // 0–8 min: boost máximo → chance clara no topo
  if (ageMin <= LAUNCH_PEAK_MINUTES) {
    return LAUNCH_BOOST_MAX;
  }

  // 8–25 min: decai linearmente até 0
  const t =
    (ageMin - LAUNCH_PEAK_MINUTES) /
    (LAUNCH_WINDOW_MINUTES - LAUNCH_PEAK_MINUTES);
  return Math.max(0, LAUNCH_BOOST_MAX * (1 - t));
}

/**
 * Score final (maior = mais no topo).
 * base = qualidade × volume × freshness
 * total = base + launchBoost
 */
export function postRankScore(post: Pick<Post, "likes" | "comments" | "createdAt">, now = Date.now()): number {
  const volume = postVolumeScore(likesOf(post), post.comments ?? 0);
  const fresh = postFreshnessScore(post.createdAt, now);
  const launch = postLaunchBoost(post.createdAt, now);
  return 0.5 * volume * fresh + launch;
}

/**
 * true se o post ainda está na janela de “vitrine” no topo.
 * (útil para UI / debug)
 */
export function isInLaunchWindow(createdAt: string, now = Date.now()): boolean {
  return ageMinutes(createdAt, now) < LAUNCH_WINDOW_MINUTES;
}

/** Ordena posts do feed (melhor score primeiro; empate → mais recente). */
export function rankFeedPosts(posts: Post[], now = Date.now()): Post[] {
  return [...posts].sort((a, b) => {
    const sa = postRankScore(a, now);
    const sb = postRankScore(b, now);
    if (sb !== sa) return sb - sa;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export function repostRankScore(createdAt: string, now: number): number {
  return 0.5 * postFreshnessScore(createdAt, now) + postLaunchBoost(createdAt, now);
}

export function compareFeedRanks(
  a: { score: number; timestamp: number; key: string },
  b: { score: number; timestamp: number; key: string },
): number {
  return b.score - a.score || b.timestamp - a.timestamp || a.key.localeCompare(b.key);
}