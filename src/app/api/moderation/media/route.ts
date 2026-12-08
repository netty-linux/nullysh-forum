import type { NextRequest } from "next/server";
import { isHostedNeon } from "@/lib/neon-preview";
import { approveHostedImage } from "@/lib/server/neon/post-media";
import { approvePostImage, mediaUnavailable, screenStillImage } from "@/lib/server/media-moderation";
import { authenticateMediaRequest, getMediaStorageAdmin, getModerationSettings } from "@/lib/server/media-moderation-adapters";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (isHostedNeon()) return approveHostedImage(request);
  const settings = getModerationSettings();
  const admin = getMediaStorageAdmin();
  // No external classification unless the approved workflow has been opted into.
  if (!settings || !admin) return mediaUnavailable();
  return approvePostImage(request, {
    authenticate: async () => (await authenticateMediaRequest(request, false))?.principal ?? null,
    consumeAllowance: async (ownerId) => {
      const { data, error } = await admin.rpc("consume_post_media_moderation", { p_owner_id: ownerId });
      if (error || typeof data !== "boolean") throw new Error("Moderation rate limit unavailable");
      return data;
    },
    screen: (bytes, kind) => screenStillImage(bytes, kind, settings),
    upload: async (record, bytes) => {
      // ArrayBuffer explicitly satisfies both Supabase Storage and web runtime types.
      const { error } = await admin.storage.from("posts").upload(record.objectPath, Uint8Array.from(bytes).buffer, {
        contentType: record.mimeType, upsert: false, cacheControl: "0",
      });
      if (error) throw new Error("Approved image storage unavailable");
    },
    register: async (record) => {
      const { error } = await admin.from("approved_post_media").insert({
        owner_id: record.ownerId,
        object_path: record.objectPath,
        media_url: record.mediaUrl,
        mime_type: record.mimeType,
        sha256: record.sha256,
      });
      if (error) throw new Error("Approved image registry unavailable");
    },
    remove: async (objectPath) => {
      await admin.storage.from("posts").remove([objectPath]);
    },
  });
}
