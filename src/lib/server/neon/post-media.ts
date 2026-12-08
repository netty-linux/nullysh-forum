import "server-only";
import type { Pool } from "pg";
import { approvePostImage, classifyStillImage, mediaResponseHeaders, mediaUnavailable, screenStillImage, type ApprovedMedia } from "@/lib/server/media-moderation";
import { readHostedMediaSettings, readHostedModerationSettings } from "@/lib/server/hosted-media-settings";
import { withHostedNeon } from "./runtime";
import { withViewer } from "./feed.mjs";

const accountId = /^[a-zA-Z0-9_-]{1,128}$/;
const mediaId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const unavailable = () => Response.json({ error: "Não foi possível preparar o anexo. Tente novamente." }, { status: 503, headers: mediaResponseHeaders });

export async function consumeMediaAllowance(pool: Pool, ownerId: string) {
  const { rows: [result] } = await pool.query("SELECT sandbox_feed.consume_media_allowance($1) AS allowed", [ownerId]);
  return result?.allowed === true;
}

/** Serialize per-account storage reservations; never remove published attachments. */
async function storeMedia(pool: Pool, ownerId: string, record: { id: string; mime: string; bytes?: Uint8Array; sha256?: string; gifUrl?: string }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('sandbox_feed.viewer', $1, true)", [ownerId]);
    const active = await client.query("SELECT id FROM sandbox_feed.profiles WHERE id = $1 AND active FOR UPDATE", [ownerId]);
    if (!active.rowCount) throw new Error("Inactive account");
    await client.query(`DELETE FROM sandbox_feed.post_media m WHERE m.owner_id = $1
      AND m.created_at < now() - interval '24 hours'
      AND NOT EXISTS (SELECT FROM sandbox_feed.posts p WHERE p.attachment_id = m.id)`, [ownerId]);
    const { rows: [usage] } = await client.query(`SELECT count(*)::int AS count,
      coalesce(sum(octet_length(bytes)),0)::int AS bytes FROM sandbox_feed.post_media WHERE owner_id = $1`, [ownerId]);
    if (usage.count >= 200 || usage.bytes + (record.bytes?.byteLength ?? 0) > 32 * 1024 * 1024) throw new Error("Account media quota");
    await client.query("INSERT INTO sandbox_feed.post_media (id, owner_id, mime, bytes, sha256, gif_url) VALUES ($1,$2,$3,$4,$5,$6)",
      [record.id, ownerId, record.mime, record.bytes ? Buffer.from(record.bytes) : null, record.sha256 ?? null, record.gifUrl ?? null]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

export async function approveHostedImage(request: Request) {
  return withHostedNeon(async ({ pool, origin, viewer }) => {
    if (request.headers.get("origin") !== origin) return new Response(null, { status: 403 });
    const user = await viewer(request.headers);
    if (!user) return new Response(null, { status: 401 });
    const settings = await readHostedModerationSettings();
    if (!settings) return mediaUnavailable();
    let approvedBytes: Uint8Array | undefined;
    return approvePostImage(request, {
      validPrincipalId: (id) => accountId.test(id),
      authenticate: async () => ({ id: user.id, isActive: true }),
      consumeAllowance: (id) => consumeMediaAllowance(pool, id),
      screen: (bytes, kind) => screenStillImage(bytes, kind, settings),
      upload: async (_record, bytes) => { approvedBytes = bytes; },
      register: async (record: ApprovedMedia) => {
        if (!approvedBytes) throw new Error("Approved bytes missing");
        await storeMedia(pool, user.id, { id: record.mediaUrl.split("/").at(-1)!, mime: record.mimeType, bytes: approvedBytes, sha256: record.sha256 });
      },
      // An ambiguous commit may leave an unreferenced approval, reclaimed after 24h.
      remove: async () => { approvedBytes = undefined; },
    });
  });
}

export async function readHostedImage(request: Request, id: string) {
  const hidden = () => new Response(null, { status: 404, headers: mediaResponseHeaders });
  if (!mediaId.test(id)) return hidden();
  return withHostedNeon(async ({ pool, viewer }) => {
    const user = await viewer(request.headers);
    if (!user) return hidden();
    const rows = await withViewer(pool, user.id, "SET LOCAL ROLE nullysh_sandbox_reader", async (client: import("pg").PoolClient) =>
      (await client.query<{ mime: string; bytes: Buffer; sha256: string }>("SELECT mime, bytes, sha256 FROM sandbox_feed.post_media WHERE id = $1 AND mime <> 'catalog/giphy'", [id])).rows);
    const media = rows[0];
    if (!media || !classifyStillImage(media.bytes, media.mime)) return hidden();
    const bytes = Uint8Array.from(media.bytes);
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    if (Buffer.from(hash).toString("hex") !== media.sha256) return hidden();
    return new Response(bytes, { headers: { ...mediaResponseHeaders, "Content-Type": media.mime,
      "Content-Length": String(bytes.byteLength), "Cross-Origin-Resource-Policy": "same-origin" } });
  });
}

/** Only IDs are accepted. Provider URLs and ratings are resolved again on the server. */
export async function approveHostedGif(pool: Pool, userId: string, input: Record<string, unknown>) {
  const id = typeof input.gifId === "string" ? input.gifId.replace(/^giphy-/, "") : "";
  if (!/^[a-zA-Z0-9]{1,80}$/.test(id)) return Response.json({ error: "Escolha um GIF do catálogo." }, { status: 400, headers: mediaResponseHeaders });
  const settings = await readHostedMediaSettings();
  const key = settings.GIPHY_API_KEY?.trim();
  if (settings.NULLYSH_ENABLE_GIF_CATALOG !== "true" || !key) return unavailable();
  try {
    if (!await consumeMediaAllowance(pool, userId)) return Response.json({ error: "Aguarde um minuto antes de adicionar outro anexo." }, { status: 429, headers: mediaResponseHeaders });
    const endpoint = new URL("https://api.giphy.com/v1/gifs/" + id);
    endpoint.searchParams.set("api_key", key);
    const result = await fetch(endpoint.href, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(4000) });
    if (!result.ok) return unavailable();
    const { data } = await result.json() as { data?: { id?: string; rating?: string; images?: { fixed_width?: { webp?: string; url?: string } } } };
    const value = data?.images?.fixed_width?.webp || data?.images?.fixed_width?.url;
    if (data?.id !== id || data.rating?.toLowerCase() !== "g" || !value) return unavailable();
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || !/^(media\d*|i)\.giphy\.com$/.test(url.hostname) || !url.pathname.startsWith("/media/")) return unavailable();
    const attachmentId = crypto.randomUUID();
    await storeMedia(pool, userId, { id: attachmentId, mime: "catalog/giphy", gifUrl: url.href });
    return Response.json({ attachmentId, gifUrl: url.href }, { headers: mediaResponseHeaders });
  } catch { return unavailable(); }
}
