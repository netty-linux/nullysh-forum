import type { NextRequest } from "next/server";
import { isHostedNeon } from "@/lib/neon-preview";
import { readHostedImage } from "@/lib/server/neon/post-media";
import { mediaResponseHeaders, readApprovedPostImage } from "@/lib/server/media-moderation";
import { authenticateMediaRequest, getMediaStorageAdmin } from "@/lib/server/media-moderation-adapters";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (isHostedNeon()) return readHostedImage(request, (await params).id);
  const admin = getMediaStorageAdmin();
  if (!admin) return new Response(null, { status: 404, headers: mediaResponseHeaders });
  const { id } = await params;
  let identity: Awaited<ReturnType<typeof authenticateMediaRequest>> = null;
  return readApprovedPostImage(request, id, {
    authenticate: async () => {
      identity = await authenticateMediaRequest(request, true);
      return identity?.principal ?? null;
    },
    getApproval: async (url) => {
      const { data, error } = await admin.from("approved_post_media")
        .select("owner_id, object_path, media_url, mime_type, sha256").eq("media_url", url).maybeSingle();
      if (error || !data) return null;
      return {
        ownerId: data.owner_id, objectPath: data.object_path, mediaUrl: data.media_url,
        mimeType: data.mime_type, sha256: data.sha256,
      };
    },
    canReadPost: async (url) => {
      if (!identity) return false;
      // Use the verified caller's credentials, not the storage service role.
      const { data, error } = await identity.client.from("posts").select("id").eq("image_url", url).limit(1).maybeSingle();
      return !error && Boolean(data);
    },
    download: async (path) => {
      const { data, error } = await admin.storage.from("posts").download(path);
      if (error || !data) throw new Error("Approved image unavailable");
      return data;
    },
  });
}
