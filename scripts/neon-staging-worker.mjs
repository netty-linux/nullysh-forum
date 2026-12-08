import worker from "../.open-next/worker.js";

const pages = new Set(["/", "/login", "/register", "/app", "/app/saved", "/app/profile", "/app/populares", "/api/videos/config"]);

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const asset = /^\/(?:_next\/|images\/|favicon[.\-]|apple-icon[.]|icon[.])/.test(path);
    const api = path.startsWith("/api/auth/") || path.startsWith("/api/neon-preview/");
    const accountPage = /^\/app\/(?:settings(?:\/|$)|u\/[a-zA-Z0-9_-]+$)/.test(path);
    if (!pages.has(path) && !asset && !api && !accountPage) return new Response(null, { status: 404 });
    if (env.NEON_STAGING_ORIGIN && url.origin !== env.NEON_STAGING_ORIGIN) {
      return new Response(null, { status: 404 });
    }
    return worker.fetch(request, env, ctx);
  },
};
