import { isHostedNeon } from "@/lib/neon-preview";
import { withHostedNeon } from "@/lib/server/neon/runtime";

async function handle(request: Request) {
  const url = new URL(request.url);
  if (!isHostedNeon() || ![
    "POST /api/auth/sign-in/social",
    "GET /api/auth/callback/google",
    "POST /api/auth/sign-out",
  ].includes(request.method + " " + url.pathname)) return new Response(null, { status: 404 });

  return withHostedNeon(({ auth, origin }) => {
    if (url.origin !== origin || (request.method === "POST" && request.headers.get("origin") !== origin)) {
      return Promise.resolve(new Response(null, { status: 403 }));
    }
    return auth.handler(request);
  });
}

export { handle as GET, handle as POST };
