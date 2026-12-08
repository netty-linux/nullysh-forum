import { getCloudflareContext } from "@opennextjs/cloudflare";
import { betterAuth } from "better-auth";
import { Pool } from "pg";
import { isHostedNeon, isNeonProduction } from "@/lib/neon-preview";
import { readFeed, readNotifications, readNotificationDestination } from "./feed.mjs";

type HostedNeonEnv = {
  NEON_PRODUCTION_DB?: { connectionString: string };
  NEON_PRODUCTION_AUTH_SECRET?: string;
  NEON_PRODUCTION_GOOGLE_ID?: string;
  NEON_PRODUCTION_GOOGLE_SECRET?: string;
  NEON_STAGING_DB?: { connectionString: string };
  NEON_STAGING_ORIGIN?: string;
  NEON_STAGING_AUTH_SECRET?: string;
  NEON_STAGING_GOOGLE_ID?: string;
  NEON_STAGING_GOOGLE_SECRET?: string;
};

export const noticeId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function withHostedNeon<T>(action: (runtime: ReturnType<typeof createRuntime>) => Promise<T>) {
  if (!isHostedNeon()) throw new Error("Hosted Neon is disabled");
  const { env } = await getCloudflareContext({ async: true });
  const settings: HostedNeonEnv & typeof env = env;
  const production = isNeonProduction();
  const database = production ? settings.NEON_PRODUCTION_DB : settings.NEON_STAGING_DB;
  const origin = production ? "https://nullysh.com" : settings.NEON_STAGING_ORIGIN;
  const secret = production ? settings.NEON_PRODUCTION_AUTH_SECRET : settings.NEON_STAGING_AUTH_SECRET;
  const clientId = production ? settings.NEON_PRODUCTION_GOOGLE_ID : settings.NEON_STAGING_GOOGLE_ID;
  const clientSecret = production ? settings.NEON_PRODUCTION_GOOGLE_SECRET : settings.NEON_STAGING_GOOGLE_SECRET;
  if (!database || !origin || !secret || !clientId || !clientSecret) {
    throw new Error("Hosted Neon configuration is incomplete");
  }
  const canonicalOrigin = new URL(origin).origin;
  if (!canonicalOrigin.startsWith("https://")) throw new Error("Hosted Neon requires HTTPS");
  const pool = new Pool({ connectionString: database.connectionString, max: 1, connectionTimeoutMillis: 5000 });
  try {
    return await action(createRuntime(pool, canonicalOrigin, secret, clientId, clientSecret, production));
  } finally {
    await pool.end();
  }
}

function createRuntime(pool: Pool, origin: string, secret: string, clientId: string, clientSecret: string, production: boolean) {
  const auth = betterAuth({
    database: pool,
    baseURL: origin,
    secret,
    advanced: { cookiePrefix: production ? "nullysh-forum" : "nullysh-staging", useSecureCookies: true },
    account: { accountLinking: { enabled: false } },
    socialProviders: { google: { clientId, clientSecret } },
  });
  async function viewer(headers: Headers) {
    const session = await auth.api.getSession({ headers });
    if (!session) return null;
    await pool.query("INSERT INTO sandbox_feed.profiles (id, role) VALUES ($1, 'member') ON CONFLICT (id) DO NOTHING", [session.user.id]);
    return session.user;
  }
  return { pool, auth, origin, viewer };
}

export async function readHostedNeonFeed(headers: Headers, params: URLSearchParams) {
  return withHostedNeon(async ({ pool, viewer }) => {
    const user = await viewer(headers);
    if (!user) return { status: 401 } as const;
    const id = params.get("notification");
    const destination = id && noticeId.test(id) ? await readNotificationDestination(pool, user.id, id) : undefined;
    if (id !== null && !destination) return { status: 404 } as const;
    const posts = await readFeed(pool, user.id, params.get("view") === "saved", params.get("view") === "following", destination ?? undefined);
    if (destination?.postId && !posts.length) return { status: 404 } as const;
    const { rows: [{ limit }] } = await pool.query("SELECT sandbox_feed.post_limit($1) AS limit", [user.id]);
    return {
      status: 200,
      feed: { posts, firstName: user.name.trim().split(/\s+/)[0] || "membro", postLimit: limit ?? 0, profileName: destination?.profileName, ...await readNotifications(pool, user.id) },
    } as const;
  });
}
