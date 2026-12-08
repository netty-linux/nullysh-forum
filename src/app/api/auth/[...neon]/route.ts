import { isNeonStaging } from "@/lib/neon-preview";
import { withNeonStaging } from "@/lib/server/neon/staging";

async function handle(request: Request) {
  const path = new URL(request.url).pathname;
  if (!isNeonStaging() || ![
    "POST /api/auth/sign-in/social",
    "GET /api/auth/callback/google",
    "POST /api/auth/sign-out",
  ].includes(request.method + " " + path)) return new Response(null, { status: 404 });

  return withNeonStaging(({ auth, origin }) => {
    if (request.method === "POST" && request.headers.get("origin") !== origin) {
      return Promise.resolve(new Response(null, { status: 403 }));
    }
    return auth.handler(request);
  });
}

export { handle as GET, handle as POST };
