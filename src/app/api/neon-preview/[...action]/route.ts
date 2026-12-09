import { isHostedNeon } from "@/lib/neon-preview";
import { noticeId, readHostedNeonFeed, withHostedNeon } from "@/lib/server/neon/runtime";
import { clearNotificationHistory, interactWithPost, markNotificationsRead, publishPost, readNotifications } from "@/lib/server/neon/feed.mjs";

import { updateOwnPreferences, updateOwnProfile } from "@/lib/server/neon/profile";

import { mediaKind, readProfileMedia, writeProfileMedia } from "@/lib/server/neon/profile-media";
import { readPrivacy, updatePrivacy } from "@/lib/server/neon/profile-privacy";
import { approveHostedGif } from "@/lib/server/neon/post-media";

type Context = { params: Promise<{ action: string[] }> };

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 16 * 1024) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    const result = JSON.parse(text + decoder.decode());
    return result && typeof result === "object" && !Array.isArray(result) ? result : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function GET(request: Request, { params }: Context) {
  if (!isHostedNeon()) return json({}, 404);
  const route = (await params).action.join("/");
  const media = /^media\/([a-zA-Z0-9_-]{1,128})\/(avatar|banner)$/.exec(route);
  if (media) return withHostedNeon(async ({ pool, viewer }) => {
    const account = await viewer(request.headers);
    return account ? readProfileMedia(pool, account.id, media[1], media[2]) : json({}, 401);
  });
  const query = new URL(request.url).searchParams;
  if (route === "feed") {
    const result = await readHostedNeonFeed(request.headers, query);
    return result.status === 200 ? json({ posts: result.feed.posts }) : json({}, result.status);
  }
  if (route !== "notifications") return json({}, 404);
  const filter = query.get("filter") ?? "all";
  if (!["all", "follow", "like", "comment", "unread"].includes(filter)) return json({}, 400);
  return withHostedNeon(async ({ pool, viewer }) => {
    const user = await viewer(request.headers);
    return user ? json(await readNotifications(pool, user.id, filter, true)) : json({}, 401);
  });
}

export async function POST(request: Request, { params }: Context) {
  if (!isHostedNeon()) return json({}, 404);
  const route = (await params).action.join("/");
  const kind = route.startsWith("account/media/") ? route.slice("account/media/".length) : "";
  if (mediaKind.test(kind)) return withHostedNeon(async ({ pool, origin, viewer }) => {
    if (request.headers.get("origin") !== origin) return json({}, 403);
    const account = await viewer(request.headers);
    if (!account) return json({}, 401);
    return new Response(null, { status: await writeProfileMedia(pool, account.id, kind, request) });
  });
  if (route === "account/privacy") return withHostedNeon(async ({ pool, origin, viewer }) => {
    if (request.headers.get("origin") !== origin) return json({}, 403);
    const account = await viewer(request.headers);
    if (!account) return json({}, 401);
    const input = await readBody(request);
    if (!input) return json({}, 400);
    const status = await updatePrivacy(pool, account.id, input);
    return status === 200 ? json(await readPrivacy(pool, account.id)) : json({}, status);
  });
  if (route === "account/profile" || route === "account/preferences") {
    return withHostedNeon(async ({ pool, origin, viewer }) => {
      if (request.headers.get("origin") !== origin) return json({}, 403);
      const account = await viewer(request.headers);
      if (!account) return json({}, 401);
      const input = await readBody(request);
      if (!input) return json({ error: "Perfil inválido." }, 400);
      if (route === "account/preferences") {
        const settings = await updateOwnPreferences(pool, account.id, input);
        return settings ? json({ settings }) : json({}, 403);
      }
      const result = await updateOwnProfile(pool, account, input);
      return json(result, result.status);
    });
  }
  const interaction = /^posts\/([a-z0-9-]{1,80})\/(like|comment|repost|save|follow)$/.exec(route);
  const notification = /^notifications\/([^/]+)\/read$/.exec(route);
  return withHostedNeon(async ({ pool, origin, viewer }) => {
    if (request.headers.get("origin") !== origin) return json({}, 403);
    const user = await viewer(request.headers);
    if (!user) return json({}, 401);
    if (route === "notifications/clear") return json({ cleared: await clearNotificationHistory(pool, user.id) });
    if (route === "notifications/read-all") return json({ updated: await markNotificationsRead(pool, user.id) });
    if (notification && noticeId.test(notification[1])) {
      const updated = await markNotificationsRead(pool, user.id, notification[1]);
      return json({}, updated ? 200 : 404);
    }
    if (route !== "posts" && route !== "post-gifs" && !interaction) return json({}, 404);
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return json({}, 415);
    const body = await readBody(request);
    if (!body) return json({ error: "Publicação inválida." }, 400);
    if (route === "post-gifs") return approveHostedGif(pool, user.id, body);
    const { status, ...result } = interaction
      ? await interactWithPost(pool, user, interaction[1], interaction[2], body)
      : await publishPost(pool, user, body);
    return json(result, status);
  });
}
