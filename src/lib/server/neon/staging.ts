import { getCloudflareContext } from "@opennextjs/cloudflare";
import { betterAuth } from "better-auth";
import { Pool } from "pg";
import { isNeonStaging } from "@/lib/neon-preview";
import { readFeed, readNotifications, readNotificationDestination } from "./feed.mjs";

type StagingEnv = {
  NEON_STAGING_DB?: { connectionString: string };
  NEON_STAGING_ORIGIN?: string;
  NEON_STAGING_AUTH_SECRET?: string;
  NEON_STAGING_GOOGLE_ID?: string;
  NEON_STAGING_GOOGLE_SECRET?: string;
};

export const noticeId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function withNeonStaging<T>(action: (runtime: ReturnType<typeof createRuntime>) => Promise<T>) {
  if (!isNeonStaging()) throw new Error("Neon staging is disabled");
  const { env } = await getCloudflareContext({ async: true });
  const settings: StagingEnv & typeof env = env;
  const { NEON_STAGING_DB, NEON_STAGING_ORIGIN, NEON_STAGING_AUTH_SECRET, NEON_STAGING_GOOGLE_ID, NEON_STAGING_GOOGLE_SECRET } = settings;
  if (!NEON_STAGING_DB || !NEON_STAGING_ORIGIN || !NEON_STAGING_AUTH_SECRET || !NEON_STAGING_GOOGLE_ID || !NEON_STAGING_GOOGLE_SECRET) {
    throw new Error("Neon staging configuration is incomplete");
  }
  const origin = new URL(NEON_STAGING_ORIGIN).origin;
  if (!origin.startsWith("https://")) throw new Error("Neon staging requires HTTPS");
  const pool = new Pool({ connectionString: NEON_STAGING_DB.connectionString, max: 1, connectionTimeoutMillis: 5000 });
  try {
    return await action(createRuntime(pool, origin, NEON_STAGING_AUTH_SECRET, NEON_STAGING_GOOGLE_ID, NEON_STAGING_GOOGLE_SECRET));
  } finally {
    await pool.end();
  }
}

function createRuntime(pool: Pool, origin: string, secret: string, clientId: string, clientSecret: string) {
  const auth = betterAuth({
    database: pool,
    baseURL: origin,
    secret,
    advanced: { cookiePrefix: "nullysh-staging", useSecureCookies: true },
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

export async function readStagingFeed(headers: Headers, params: URLSearchParams) {
  return withNeonStaging(async ({ pool, viewer }) => {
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
