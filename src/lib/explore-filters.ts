import type { Post } from "./types";

export const exploreOptions = {
  media: { all: "Qualquer formato", photo: "Fotos", gif: "GIFs", text: "Só texto" },
  language: { all: "Todos os idiomas", mine: "Meus idiomas", pt: "Português", en: "Inglês", es: "Espanhol", unknown: "Não identificado" },
  period: { all: "Qualquer período", day: "Últimas 24 horas", week: "Últimos 7 dias", month: "Últimos 30 dias" },
  order: { relevant: "Relevância", recent: "Mais recentes" },
} as const;

export type ExploreFilters = { [K in keyof typeof exploreOptions]: keyof typeof exploreOptions[K] };
export const defaultExploreFilters: ExploreFilters = { media: "all", language: "all", period: "all", order: "relevant" };

export function normalizeExploreFilters(value: unknown): ExploreFilters {
  const result = { ...defaultExploreFilters };
  if (!value || typeof value !== "object") return result;
  for (const key of Object.keys(result) as (keyof ExploreFilters)[]) {
    const item = (value as Record<string, unknown>)[key];
    if (typeof item === "string" && Object.hasOwn(exploreOptions[key], item)) Object.assign(result, { [key]: item });
  }
  return result;
}

type Language = "pt" | "en" | "es";
const dictionaries: Record<Language, Set<string>> = {
  pt: new Set("não você vocês uma umas que para pelo pela estou hoje muito também trabalho novidades com sobre isso então agora onde fiz esse essa aqui gostei meu minhas porque como foi tem mais código publicação português".split(" ")),
  en: new Set("the and with this that about these those into from what how when here because are was were your have just today very working made should can will you english post build".split(" ")),
  es: new Set("una unas qué cómo dónde cuándo pero para porque estoy hoy también mucho trabajo sobre esto entonces ahora aquí hice este esta me gusta mis más español publicación con muy hay".split(" ")),
};

export function browserExploreLanguages(languages: readonly string[]): Language[] {
  const selected = new Set<Language>();
  for (const code of languages) {
    const base = code.toLowerCase().split("-")[0];
    if (Object.hasOwn(dictionaries, base)) selected.add(base as Language);
  }
  return selected.size ? [...selected] : ["pt"];
}

/** Approximation for MVP search, not a profile attribute or location signal. */
export function estimateExploreLanguage(value: string): Language | "unknown" {
  const tokens = new Set(value.slice(0, 2200).toLowerCase().normalize("NFC")
    .replace(/https?:\/\/\S+|[@#][\p{L}\p{N}_]+/gu, " ").match(/\p{L}+/gu) ?? []);
  const ranks = (Object.keys(dictionaries) as Language[]).map((lang) => ({
    lang, score: [...tokens].filter((token) => dictionaries[lang].has(token)).length,
  })).sort((a, b) => b.score - a.score);
  return ranks[0].score >= 2 && ranks[0].score - ranks[1].score >= 2 ? ranks[0].lang : "unknown";
}

export function exploreMedia(post: Pick<Post, "imageUrl" | "gifUrl">): "photo" | "gif" | "text" {
  return post.gifUrl ? "gif" : post.imageUrl ? "photo" : "text";
}

/** Do not send network requests to arbitrary post URLs from discovery. */
export function exploreThumbnail(value?: string | null) {
  if (!value) return null;
  if (/^data:image\/(?:png|jpe?g|webp|avif);base64,[a-z\d+/=]+$/i.test(value)) return value;
  if (/^\/api\/moderation\/media\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)) return value;
  return null;
}

export function matchesExploreFilters(post: Post, current: ExploreFilters, languages: readonly Language[], now: number) {
  if (current.media !== "all" && exploreMedia(post) !== current.media) return false;
  const days = current.period === "day" ? 1 : current.period === "week" ? 7 : current.period === "month" ? 30 : null;
  if (days !== null) {
    const date = Date.parse(post.createdAt);
    if (!Number.isFinite(date) || date < now - 86_400_000 * days || date > now) return false;
  }
  if (current.language === "all") return true;
  const lang = estimateExploreLanguage([post.title, post.content].filter(Boolean).join(" "));
  return current.language === "mine" ? lang !== "unknown" && languages.includes(lang) : current.language === lang;
}

