import { NextRequest, NextResponse } from "next/server";
import { readHostedMediaSettings } from "@/lib/server/hosted-media-settings";

export const runtime = "nodejs";

type GifItem = {
  id: string;
  title: string;
  /** Miniatura do picker (bem leve) */
  previewUrl: string;
  /** URL salva no post / feed (leve, nunca original) */
  url: string;
  /** MP4 opcional p/ feed ainda mais barato */
  mp4Url?: string | null;
  width: number;
  height: number;
};

type GiphyImage = {
  url?: string;
  webp?: string;
  mp4?: string;
  width?: string;
  height?: string;
};

type GiphyGif = {
  id: string;
  title?: string;
  rating?: string;
  images?: {
    fixed_width?: GiphyImage;
    fixed_width_small?: GiphyImage;
    fixed_width_downsampled?: GiphyImage;
    preview_gif?: GiphyImage;
    preview_webp?: GiphyImage;
    downsized?: GiphyImage;
    downsized_small?: GiphyImage;
    downsized_medium?: GiphyImage;
    original?: GiphyImage;
  };
};

/**
 * Mapeia Giphy → sempre variantes leves.
 * Nunca devolve original/giphy.gif no `url` (evita 5–15 MB no feed).
 */
function trustedGifMedia(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      /^(?:media\d*|i)\.giphy\.com$/i.test(url.hostname);
  } catch {
    return false;
  }
}

function mapGiphy(g: GiphyGif): GifItem | null {
  if (g.rating?.toLowerCase() !== "g" || !/^[a-zA-Z0-9]{1,80}$/.test(g.id)) return null;
  const img = g.images || {};

  // Picker: o menor possível
  const previewUrl =
    img.fixed_width_small?.webp ||
    img.fixed_width_small?.url ||
    img.preview_webp?.url ||
    img.preview_gif?.url ||
    img.fixed_width_downsampled?.url ||
    img.fixed_width?.webp ||
    img.fixed_width?.url;

  // Feed: ~200px webp/gif — fluido no mobile
  const displayUrl =
    img.fixed_width?.webp ||
    img.fixed_width?.url ||
    img.downsized?.url ||
    img.fixed_width_downsampled?.url ||
    previewUrl;

  const mp4Url =
    img.fixed_width?.mp4 ||
    img.downsized_small?.mp4 ||
    img.original?.mp4 ||
    null;

  if (!trustedGifMedia(previewUrl) || !trustedGifMedia(displayUrl)) return null;

  return {
    id: `giphy-${g.id}`,
    title: g.title || "GIF",
    previewUrl,
    url: displayUrl,
    mp4Url: trustedGifMedia(mp4Url) ? mp4Url : null,
    width: Number(
      img.fixed_width?.width ||
        img.fixed_width_small?.width ||
        img.original?.width ||
        200
    ),
    height: Number(
      img.fixed_width?.height ||
        img.fixed_width_small?.height ||
        img.original?.height ||
        200
    ),
  };
}

/** Only the official, rated catalog. No unfiltered proxy fallback. */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  const n = Number(req.nextUrl.searchParams.get("limit") || 24);
  const limit = Number.isFinite(n) ? Math.min(32, Math.max(1, Math.trunc(n))) : 24;
  const settings = await readHostedMediaSettings();
  const enabled = process.env.NODE_ENV === "development" || settings.NULLYSH_ENABLE_GIF_CATALOG === "true";
  const key = enabled ? settings.GIPHY_API_KEY?.trim() : "";
  if (q.length > 80) {
    return NextResponse.json({ ok: false, gifs: [], error: "Use até 80 caracteres na busca." }, { status: 400 });
  }
  const unavailable = () => NextResponse.json({
    ok: false, gifs: [], source: "none", error: "Catálogo de GIFs indisponível.",
  }, { status: 503 });
  if (!key) return unavailable();
  const endpoint = new URL(q ? "https://api.giphy.com/v1/gifs/search" : "https://api.giphy.com/v1/gifs/trending");
  endpoint.searchParams.set("api_key", key);
  endpoint.searchParams.set("limit", String(limit));
  endpoint.searchParams.set("rating", "g");
  if (q) {
    endpoint.searchParams.set("q", q);
    endpoint.searchParams.set("lang", "pt");
  }
  try {
    const response = await fetch(endpoint.href, { cache: "no-store", signal: AbortSignal.timeout(4_000), redirect: "manual" });
    if (!response.ok) return unavailable();
    const data = await response.json() as { data?: GiphyGif[] };
    const gifs = (Array.isArray(data.data) ? data.data : []).slice(0, limit).map(mapGiphy)
      .filter((item): item is GifItem => !!item);
    return NextResponse.json({ ok: true, source: "giphy-api", gifs });
  } catch {
    return unavailable();
  }
}
