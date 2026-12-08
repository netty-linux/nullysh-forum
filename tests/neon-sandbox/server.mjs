import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { EventEmitter, once } from "node:events";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { clearNotificationHistory, interactWithPost, markNotificationsRead, openSandbox, publishPost, readFeed, readNotificationDestination, readNotifications } from "./sandbox.mjs";

const port = 3102;
const origin = `http://localhost:${port}`;
const {
  NEON_SANDBOX_DATABASE_URL,
  NEON_SANDBOX_AUTH_SECRET,
  NEON_SANDBOX_GOOGLE_ID,
  NEON_SANDBOX_GOOGLE_SECRET,
} = process.env;

if (!NEON_SANDBOX_DATABASE_URL || !NEON_SANDBOX_AUTH_SECRET || !NEON_SANDBOX_GOOGLE_ID || !NEON_SANDBOX_GOOGLE_SECRET) {
  throw new Error("Configure o Neon e o Google no arquivo local da prévia.");
}

const previewToken = randomBytes(32).toString("hex");
Object.assign(process.env, {
  NODE_ENV: "development",
  NULLYSH_NEON_PREVIEW_TOKEN: previewToken,
  NEXT_PUBLIC_NULLYSH_ENABLE_SUPABASE_DEV: "false",
  NEXT_PUBLIC_SUPABASE_URL: "",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
});

const { auth, pool, close } = await openSandbox({
  origin,
  databaseUrl: NEON_SANDBOX_DATABASE_URL,
  maxConnections: 6,
  secret: NEON_SANDBOX_AUTH_SECRET,
  google: { clientId: NEON_SANDBOX_GOOGLE_ID, clientSecret: NEON_SANDBOX_GOOGLE_SECRET },
});

const authHandler = toNodeHandler(auth);
const pages = new Set(["/", "/login", "/register", "/app", "/app/saved"]);
const authRoutes = new Set([
  "POST /api/auth/sign-in/social",
  "GET /api/auth/callback/google",
  "POST /api/auth/sign-out",
]);

function send(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  }).end(JSON.stringify(body));
}

async function getViewer(request) {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
  if (!session) return null;
  await pool.query(
    "INSERT INTO sandbox_feed.profiles (id, role) VALUES ($1, 'member') ON CONFLICT (id) DO NOTHING",
    [session.user.id],
  );
  return session.user;
}

async function readPostBody(request) {
  const limit = 16 * 1024;
  const parts = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > limit) return null;
    parts.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(parts).toString("utf8"));
    return body && !Array.isArray(body) && typeof body === "object" ? body : null;
  } catch {
    return null;
  }
}

const previewChanges = new EventEmitter().setMaxListeners(0);
const previewStreams = new Set();
const feedChannel = "nullysh_sandbox_feed";
const postAccessChannel = "nullysh_sandbox_post_access";
const notificationChannel = "nullysh_sandbox_notifications";
let listener;
let reconnect;
let stopping = false;

async function listenForPreviewChanges() {
  if (stopping) return;
  const client = new pg.Client({ connectionString: NEON_SANDBOX_DATABASE_URL, connectionTimeoutMillis: 5_000 });
  listener = client;
  function retry() {
    if (listener !== client) return;
    listener = undefined;
    void client.end().catch(() => {});
    if (!stopping) reconnect = setTimeout(() => void listenForPreviewChanges(), 3_000);
  }
  client.on("error", retry);
  client.on("end", retry);
  client.on("notification", ({ channel, payload }) => {
    if (channel === notificationChannel || channel === feedChannel) previewChanges.emit(channel);
    if (channel === postAccessChannel && payload) {
      try {
        previewChanges.emit(postAccessChannel, JSON.parse(payload));
      } catch {
        // A periodic recheck handles signals the listener cannot interpret.
      }
    }
  });
  try {
    await client.connect();
    await client.query("LISTEN " + notificationChannel);
    await client.query("LISTEN " + feedChannel);
    await client.query("LISTEN " + postAccessChannel);
    previewChanges.emit(notificationChannel);
    previewChanges.emit(feedChannel);
  } catch {
    retry();
  }
}

function streamPreview(request, response, viewerId, channel, readSnapshot, { recheckInterval = 15_000, maskPostAccess = false } = {}) {
  const sessionHeaders = fromNodeHeaders(request.headers);
  response.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "private, no-store, no-transform",
  });
  response.flushHeaders();
  previewStreams.add(response);

  let previous;
  let visiblePostIds = new Set();
  let accessVersion = 0;
  let reading = false;
  let pending = false;
  async function refresh() {
    if (reading || response.writableNeedDrain) {
      pending = true;
      return;
    }
    if (response.destroyed || response.writableEnded) return;
    reading = true;
    pending = false;
    const version = accessVersion;
    try {
      const session = await auth.api.getSession({ headers: sessionHeaders, query: { disableCookieCache: true } });
      if (session?.user.id !== viewerId) {
        response.end("event: session-ended\ndata: {}\n\n");
        return;
      }
      const data = await readSnapshot();
      if (version !== accessVersion) return;
      const snapshot = JSON.stringify(data);
      if (!response.destroyed && !response.writableEnded) {
        if (snapshot !== previous) {
          response.write("data: " + snapshot + "\n\n");
          previous = snapshot;
          if (maskPostAccess) visiblePostIds = new Set(data.posts.map((post) => post.id));
        } else {
          response.write(": heartbeat\n\n");
        }
      }
    } catch {
      response.destroy();
    } finally {
      reading = false;
      if (pending && !response.writableNeedDrain && !response.destroyed && !response.writableEnded) void refresh();
    }
  }

  function maskPost({ postId, viewerId: changedViewer }) {
    if (response.destroyed || response.writableEnded || (!postId && changedViewer !== viewerId)) return;
    accessVersion++;
    const wasVisible = postId ? visiblePostIds.delete(postId) : visiblePostIds.size > 0;
    if (wasVisible) {
      if (!postId) visiblePostIds.clear();
      response.write("event: post-access-changed\ndata: " + JSON.stringify(postId ?? null) + "\n\n");
      previous = undefined;
    }
    void refresh();
  }

  if (maskPostAccess) previewChanges.on(postAccessChannel, maskPost);
  previewChanges.on(channel, refresh);
  response.on("drain", refresh);
  const heartbeat = setInterval(refresh, recheckInterval);
  response.once("close", () => {
    clearInterval(heartbeat);
    previewChanges.off(channel, refresh);
    if (maskPostAccess) previewChanges.off(postAccessChannel, maskPost);
    previewStreams.delete(response);
  });
  void refresh();
}

const notificationId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

async function readPreviewPosts(viewerId, searchParams) {
  const noticeId = searchParams.get("notification");
  let destination;
  if (noticeId !== null) {
    if (!notificationId.test(noticeId)) return null;
    destination = await readNotificationDestination(pool, viewerId, noticeId);
    if (!destination) return null;
  }
  const view = searchParams.get("view");
  const posts = await readFeed(pool, viewerId, view === "saved", view === "following", destination);
  if (destination?.postId && !posts.length) return null;
  return { posts, profileName: destination?.profileName };
}

async function handle(request, response) {
  const { pathname, searchParams } = new URL(request.url, origin);
  if (pathname === "/__neon-preview/feed" && request.method === "GET") {
    if (request.headers["x-nullysh-preview-token"] !== previewToken) return send(response, 404, {});
    const viewer = await getViewer(request);
    if (!viewer) return send(response, 401, {});
    const feed = await readPreviewPosts(viewer.id, searchParams);
    if (!feed) return send(response, 404, {});
    const { rows: [{ limit }] } = await pool.query("SELECT sandbox_feed.post_limit($1) AS limit", [viewer.id]);
    return send(response, 200, {
      firstName: viewer.name.trim().split(/\s+/)[0] || "membro",
      postLimit: limit ?? 0,
      ...await readNotifications(pool, viewer.id),
      ...feed,
    });
  }

  if (request.headers.host !== `localhost:${port}`) return send(response, 400, {});
  if (request.method === "GET" && pathname === "/api/neon-preview/feed/live") {
    const viewer = await getViewer(request);
    if (!viewer) return send(response, 401, {});
    return streamPreview(request, response, viewer.id, feedChannel, async () => {
      const feed = await readPreviewPosts(viewer.id, searchParams);
      return { posts: feed?.posts ?? [] };
    }, {
      recheckInterval: searchParams.get("view") === "saved" ? 3_000 : undefined,
      maskPostAccess: true,
    });
  }
  const liveNotifications = pathname === "/api/neon-preview/notifications/live";
  if (request.method === "GET" && (pathname === "/api/neon-preview/notifications" || liveNotifications)) {
    const viewer = await getViewer(request);
    if (!viewer) return send(response, 401, { error: "Entre novamente para ver as notificações." });
    const filter = searchParams.get("filter") ?? "all";
    if (!["all", "follow", "like", "comment", "unread"].includes(filter)) {
      return send(response, 400, { error: "Filtro inválido." });
    }
    if (liveNotifications) return streamPreview(request, response, viewer.id, notificationChannel, () => readNotifications(pool, viewer.id, filter, true));
    return send(response, 200, await readNotifications(pool, viewer.id, filter));
  }
  const readAll = pathname === "/api/neon-preview/notifications/read-all";
  const clearHistory = pathname === "/api/neon-preview/notifications/clear";
  const singleRead = /^\/api\/neon-preview\/notifications\/([^/]+)\/read$/.exec(pathname);
  if (request.method === "POST" && (readAll || clearHistory || singleRead)) {
    if (request.headers.origin !== origin) return send(response, 403, { error: "Origem inválida." });
    const viewer = await getViewer(request);
    if (!viewer) return send(response, 401, { error: "Entre novamente para alterar as notificações." });
    if (singleRead) {
      const id = singleRead[1];
      if (!notificationId.test(id) || !await readNotificationDestination(pool, viewer.id, id)) {
        return send(response, 404, { error: "Destino indisponível." });
      }
      await markNotificationsRead(pool, viewer.id, id);
    } else if (clearHistory) await clearNotificationHistory(pool, viewer.id);
    else await markNotificationsRead(pool, viewer.id);
    return send(response, 200, {});
  }
  const interaction = /^\/api\/neon-preview\/posts\/([a-z0-9-]{1,80})\/(like|comment|repost|save|follow)$/.exec(pathname);
  if (request.method === "POST" && (pathname === "/api/neon-preview/posts" || interaction)) {
    if (request.headers.origin !== origin) return send(response, 403, { error: "Origem inválida." });
    if (request.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
      return send(response, 415, { error: "Formato de publicação inválido." });
    }
    const viewer = await getViewer(request);
    if (!viewer) return send(response, 401, { error: "Entre novamente para publicar." });
    const body = await readPostBody(request);
    if (!body) return send(response, 400, { error: "Publicação inválida." });
    const { status, ...result } = interaction
      ? await interactWithPost(pool, viewer, interaction[1], interaction[2], body)
      : await publishPost(pool, viewer, body);
    return send(response, status, result);
  }
  if (authRoutes.has(`${request.method} ${pathname}`)) return authHandler(request, response);
  if (pages.has(pathname) || pathname.startsWith("/_next/") ||
      (request.method === "GET" && /^\/(?:images\/|favicon|apple-icon|icon\.png)/.test(pathname))) {
    return nextHandler(request, response);
  }
  return send(response, 404, {});
}

const server = createServer((request, response) => {
  void handle(request, response).catch(() => {
    if (response.headersSent) response.end();
    else send(response, 500, { error: "Falha no ambiente de teste." });
  });
});

const previewTsconfig = new URL("./tsconfig.preview.local.json", import.meta.url);
await writeFile(previewTsconfig, JSON.stringify({
  extends: "../../tsconfig.json",
  include: ["../../next-env.d.ts", "../../src/**/*.ts", "../../src/**/*.tsx"],
}));

const { default: next } = await import("next");
const app = next({ dev: true, dir: fileURLToPath(new URL("../..", import.meta.url)), hostname: "localhost", port, httpServer: server });
const nextHandler = app.getRequestHandler();

try {
  await app.prepare();
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  void listenForPreviewChanges();
  console.log(`Fórum Next.js · ${origin}/login · Neon de teste`);
} catch (error) {
  await close();
  throw error;
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    stopping = true;
    clearTimeout(reconnect);
    const connection = listener;
    listener = undefined;
    void connection?.end().catch(() => {});
    for (const response of previewStreams) response.end();
    server.close(() => { void close(); });
  });
}
