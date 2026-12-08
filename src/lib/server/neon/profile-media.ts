import type { Pool } from "pg";
import { classifyStillImage } from "@/lib/server/media-moderation";

const uploadLimit = 512 * 1024;
export const mediaKind = /^(avatar|banner)$/;

export function hostedMediaUrl(id: string, kind: "avatar" | "banner") {
  return "/api/neon-preview/media/" + encodeURIComponent(id) + "/" + kind;
}

export async function readProfileMedia(pool: Pool, viewerId: string, targetId: string, kind: string) {
  const { rows: [media] } = await pool.query<{ mime: string; bytes: Buffer }>(
    `SELECT m.mime, m.bytes FROM sandbox_feed.profile_media m
       JOIN sandbox_feed.profiles p ON p.id = m.profile_id
      WHERE m.profile_id = $1 AND m.kind = $2 AND p.active
        AND NOT sandbox_feed.is_blocked_between($3, m.profile_id)`,
    [targetId, kind, viewerId],
  );
  if (!media) return new Response(null, { status: 404 });
  return new Response(Uint8Array.from(media.bytes), {
    headers: { "Content-Type": media.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export async function writeProfileMedia(pool: Pool, id: string, kind: string, request: Request) {
  // Workers can expose an empty stream even when fetch sends no body.
  if (request.headers.get("X-Nullysh-Media-Action") === "remove") {
    await pool.query("DELETE FROM sandbox_feed.profile_media WHERE profile_id = $1 AND kind = $2", [id, kind]);
    return 204;
  }
  const mime = request.headers.get("content-type") ?? "";
  if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) return 415;
  if (!request.body) return 415;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > uploadLimit) {
        await reader.cancel();
        return 413;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const input = Buffer.concat(chunks, size);
  if (!classifyStillImage(input, mime)) return 415;
  const result = await pool.query(
    `INSERT INTO sandbox_feed.profile_media (profile_id, kind, mime, bytes)
       SELECT id, $2, $3, $4 FROM sandbox_feed.profiles WHERE id = $1 AND active
       ON CONFLICT (profile_id, kind) DO UPDATE SET mime = excluded.mime, bytes = excluded.bytes`,
    [id, kind, mime, input],
  );
  return result.rowCount ? 204 : 403;
}
